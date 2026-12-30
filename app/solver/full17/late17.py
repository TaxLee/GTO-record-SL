"""Recover a delayed OpenSpiel CFR+ average in realization space, never by subtracting conditional probabilities.
Usage: python late17.py <checkpoint-directory> t0 t1 </output/osLateN.bin>
Inputs are os{t0}.bin and os{t1}.bin from the SAME uninterrupted trajectory.
The original iteration index is retained. --keep scales the positive weight of the first t0 rounds.
"""
import argparse, itertools, json, os, tempfile, time
from pathlib import Path
import numpy as np
D=[r+s for r in 'AKQJT98765432' for s in 'shcd']
def metadata(folder):
    read=lambda name:json.loads((folder/name).read_text())
    m=read('meta.json');c=read('case.json')
    with np.load(folder/'map.npz',allow_pickle=False) as z:w=dict(z)
    assert m['shape']==[len(c[k]) for k in ('ip','oop')]
    # For non-representative public deals the relabelling may change at a street
    # boundary.  The two restrictions to its prefix differ by a stabilizer.
    perms=[np.array([i-i%4+(0,*p)[i%4] for i in range(52)]) for p in itertools.permutations((1,2,3))]
    base=set(D.index(v) for v in c['board'])
    assert len(base)==3 and all(i%4==0 for i in base)
    for s,key in enumerate(['ip','oop']):
        code=[frozenset((D.index(h[:2]),D.index(h[2:]))) for h in c[key]]
        idx={h:i for i,h in enumerate(code)};assert len(idx)==len(code)
        weights=np.array(c['w'+key])
        for j,p in enumerate(perms):
            h=w['hand'+str(s)][j]
            assert np.array_equal(h,[idx[frozenset(p[v] for v in a)] for a in code])
            assert np.array_equal(weights,weights[h])
    reps=[];groups=[];parent=[None];mult=[]
    for d,n in enumerate(m['classes']):
        ids=w[f'id{d}'];moves=w[f'perm{d}'];assert ids.shape==(52**d,)
        labels=list(itertools.product(range(52),repeat=d))
        row=[None]*n
        for i,t in enumerate(labels):
            valid=len(set(t))==d and set(t).isdisjoint(base)
            assert bool(ids[i]>=0)==valid
            if not valid:continue
            u=ids[i]
            lab=tuple(perms[moves[i]][a] for a in t)
            if row[u] is not None:assert row[u]==lab
            row[u]=lab
        assert all(t is not None for t in row) and len(set(row))==n
        reps.append(row)
        if d:
            prev={v:i for i,v in enumerate(reps[d-1])}
            parent.append(np.array([prev[t[:-1]] for t in row]))
        mult.append(np.bincount(ids[ids>=0],minlength=n))
        blocks=[]
        for j,p in enumerate(perms[1:],1):
            ix=np.array([i for i,t in enumerate(row) if all(p[u]==u for u in t)],int)
            if len(ix):blocks.append((j,ix))
        groups.append(blocks)
        for s in (0,1):
            ok=w[f'valid{s}{d}'];assert ok.shape==(n,m['shape'][s])
            if d:assert not (ok&~w[f'valid{s}{d-1}'][parent[d]]).any()
            for j,ix in blocks:assert np.array_equal(ok[ix],ok[ix][:,w[f'hand{s}'][j]])
    return m,w,groups,parent,mult

def run(folder,t0,t1,out,keep=0.):
    assert 0. <= keep < 1.
    assert 0<t0<t1 and out.name.endswith('.bin')
    m,w,groups,parent,mult=metadata(folder)
    pos=dict(zip(m['keys'],m['public']))
    W0=(1.-keep)*(t0*(t0+1)//2);W1=t1*(t1+1)//2
    a0=W0/(W1-W0);a1=W1/(W1-W0)
    seen=[];start=time.monotonic()
    levels=[dict(legal=0,physical=0,zero=0,zeroActions=0,negativeRoundoff=0,maxNegative=0.,maxMixError=0.,
                 maxMassError=0.,minResolvedRatio=1.,maxDiscardedReach=0.) for _ in range(3)]
    def verify(p,s,d):
        assert np.isfinite(p).all() and p.min()>=0. and p.max()<=1.+1e-12
        assert abs(p.sum(1)-1.).max()<1.e-12
        # Equality is exact for stabilizer-related probabilities written by plus17.cpp.
        for j,ix in groups[d]:
            x=p[ix]
            assert np.array_equal(x,x[:,:,w[f'hand{s}'][j]]),'stabilizer symmetry broken'
    with (folder/f'os{t0}.bin').open('rb') as before,(folder/f'os{t1}.bin').open('rb') as after, tempfile.NamedTemporaryFile(dir=out.parent,delete=False) as dest:
        def visit(k,reach):
            s,d,_,actions,_=pos[k];n=len(actions)
            assert m['keys'][len(seen)]==k
            seen.append(k)
            shape=(m['classes'][d],n,m['shape'][s])
            need=int(np.prod(shape))
            p0=np.fromfile(before,'<f8',need).reshape(shape)
            p1=np.fromfile(after,'<f8',need).reshape(shape)
            verify(p0,s,d);verify(p1,s,d)
            valid=w[f'valid{s}{d}'];st=levels[d]
            st['legal']+=int(valid.sum());st['physical']+=int(mult[d]@valid.sum(1))
            # reach[seat] has axes (before,after,new mixture), public board, private hand.
            # On a valid public board the common chance and hole-card factors cancel.
            r0,r1,rt=reach[s]
            prefix=a1*r1-a0*r0
            err=float(abs((prefix-rt)[valid]).max(initial=0.))
            st['maxMassError']=max(st['maxMassError'],err)
            z0=p0*r0[:,None,:];z1=p1*r1[:,None,:]
            raw=a1*z1-a0*z0
            scale=a1*z1+a0*z0
            tol=32.*np.finfo(float).eps*(len(k)+1)
            ambiguous=abs(raw)<=tol*scale
            if (raw < -tol*scale).any():raise ValueError(f'Nonmonotone cumulative realization at {k}; incompatible snapshots?')
            st['negativeRoundoff']+=int(((raw<0)&valid[:,None,:]).sum())
            st['maxNegative']=max(st['maxNegative'],-float(raw.min(initial=0.)))
            delta=np.where(ambiguous,0.,raw)
            den=delta.sum(1)
            live=(den>0.)&(rt>0.)&valid
            zero=valid&~live
            st['zero']+=int(zero.sum());st['zeroActions']+=int((ambiguous&valid[:,None,:]).sum())
            st['maxDiscardedReach']=max(st['maxDiscardedReach'],float(abs(prefix[zero]).max(initial=0.)))
            if live.any():
                ratio=den[live]/(a1*r1[live]+a0*r0[live])
                st['minResolvedRatio']=min(st['minResolvedRatio'],float(ratio.min()))
            # Conditional distribution at an unreachable own history is unspecified.
            # Uniform reproduces the default in plus17.cpp; no invented reach.
            late=np.divide(delta,den[:,None,:],where=live[:,None,:],out=np.full_like(raw,1./n))
            verify(late,s,d)
            late.astype('<f8',copy=False).tofile(dest)
            zt=late*rt[:,None,:]
            mix=(W0/W1)*z0+((W1-W0)/W1)*zt
            err=float(abs(mix-z1).max(where=valid[:,None,:],initial=0.))
            st['maxMixError']=max(st['maxMixError'],err)
            if err>1e-10 or st['maxMassError']>1e-9:raise ArithmeticError((k,st))
            del raw,scale,ambiguous,delta,late,p0,p1,mix
            for j in range(n):
                child=k+str(j)
                if child not in pos:continue
                nxt=reach.copy()
                nxt[s]=np.stack([v[:,j,:] for v in (z0,z1,zt)])
                nd=pos[child][1]
                if nd>d:
                    assert nd==d+1
                    nxt=[v[:,parent[nd],:] for v in nxt]
                visit(child,nxt)
        visit('t',[np.ones((3,1,n),float) for n in m['shape']])
        assert not before.read(1) and not after.read(1) and seen==m['keys']
    Path(dest.name).replace(out)
    result=dict(first=1 if keep else t0+1,cutAt=t0,earlyCoefficient=keep,last=t1,oldWeight=W0,newWeight=W1,windowWeight=W1-W0,
                weights='original iteration index times earlyCoefficient through cutAt, then original iteration index',zeroPolicy='uniform',nodes=len(seen),streets=levels)
    out.with_suffix('.mixture.json').write_text(json.dumps(result,indent=2,allow_nan=False)+'\n')
    print(json.dumps(result,allow_nan=False),round(time.monotonic()-start,3),'seconds',flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('folder',type=Path);p.add_argument('t0',type=int);p.add_argument('t1',type=int);p.add_argument('output',type=Path)
    p.add_argument('--keep',type=float,default=0.,help='Multiplier for iterations 1..t0')
    a=p.parse_args()
    assert a.output.resolve() not in {(a.folder/f'os{t}.bin').resolve() for t in [a.t0,a.t1]}
    run(a.folder,a.t0,a.t1,a.output,a.keep)
