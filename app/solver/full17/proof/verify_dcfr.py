"""Independent DCFR on the small regression decks. No suit symmetry, no subtraction.
Build and run trace_dcfr first. Then use python verify_dcfr.py /path/to/run17/small100 > dcfr100.json.
The directory contains case.json, meta.json, map.npz and tsN.bin snapshots.
"""
import sys,json,math
from pathlib import Path
import numpy as np
solver=next((p for p in Path(__file__).resolve().parents if (p/'wide/layout.py').is_file()),None)
if solver:sys.path.insert(0,str(solver/'position15'))
from weighted_score import Layout

def profile(folder,n,prefix='ts'):
    meta=json.loads((folder/'meta.json').read_text())
    with np.load(folder/'map.npz') as z:maps=dict(z)
    with (folder/f'{prefix}{n}.bin').open('rb') as f:
        for k,(s,d,_,a,_) in zip(meta['keys'],meta['public']):
            l,m,h=meta['classes'][d],len(a),meta['shape'][s]
            raw=np.fromfile(f,dtype='<f8',count=l*m*h).reshape(l,m,h).transpose(0,2,1)
            raw[~maps[f'valid{s}{d}']]=0
            idx=maps['id'+str(d)]
            val=raw[np.maximum(0,idx)[:,None],maps['hand'+str(s)][maps['perm'+str(d)]]]
            val[idx<0]=0
            yield k,val
        assert not f.read(1)
def verify(folder,steps):
    c=json.loads((folder/'case.json').read_text())
    g=Layout(c)
    p={k:np.full((52**d,g.n[s],len(a)),1/len(a)) for k,(s,d,_,a,_) in g.menu.items()}
    r={k:np.zeros_like(y) for k,y in p.items()}
    avg={k:np.zeros_like(y) for k,y in p.items()}
    def walk(k,op,own):
        s,d,z,actions,hist=g.menu[k]
        vals=[]
        for j,move in enumerate(actions):
            a=p[k][:,:,j]
            oop=op if s==target else op*a
            w=own*a if s==target else own
            nxt=k+str(j)
            if nxt in g.menu:
                if g.menu[nxt][1]==d:
                    q=walk(nxt,oop,w)
                else:
                    q=walk(nxt,oop.repeat(52,axis=0),w.repeat(52,axis=0))
                    q=q.reshape(52**d,52,-1).sum(1)/(45-d)
            else:
                if move=='f':pay=g.ok[d]*(g.P/2+z[s])*(-1 if target==s else 1)
                else:pay=g.w[d]*(g.P/2+max(z))*(1-2*target)
                q=np.einsum(('ijk,ik->ij' if target==0 else 'ijk,ij->ik'),pay,oop)
            vals.append(q)
        q=np.stack(vals,-1)
        if s!=target:return q.sum(2)
        val=(q*p[k]).sum(2)
        avg[k]+=t**2*own[:,:,None]*p[k]
        r[k]+=q-val[:,:,None]
        r[k]*=np.where(r[k]>0,disc,.5)
        pos=np.maximum(0.,r[k])
        total=pos.sum(2,keepdims=True)
        p[k].fill(1/len(actions))
        np.divide(pos,total,out=p[k],where=total>0)
        return val
    result=[]
    cold=[]
    r3=dict(profile(folder,3,'reg'))
    prev=None
    for t in range(1,max(steps)+1):
        disc=(t**1.5)/(t**1.5+1)
        for target in [0,1]:
            walk('t',np.array(c[('woop','wip')[target]])[None,:],np.ones((1,g.n[target])))
        if t in steps:
            raw=dict(profile(folder,t))
            gap=[[],[],[]]
            filtered=[0.,0.,0.]
            for k,x in avg.items():
                s,d,_,actions,_=g.menu[k]
                valid=g.active[d][s]
                m=x[valid]
                assert m.sum(1).min()>0
                v=m/m.sum(1)[:,None]
                err=abs(v-raw[k][valid])
                gap[d].append(err.reshape(-1))
                keep=err.max(1)<=1.e-9
                filtered[d]=max(filtered[d],float(err[keep].max(initial=0.)))
                if not keep.all():
                    assert t==4
                    b,h=np.nonzero(valid)
                    dr=prev[k][valid][~keep]
                    cr=r3[k][valid][~keep]
                    idx=np.flatnonzero(~keep)[err[~keep].max(1).argmax()]
                    i,j=int(b[idx]),int(h[idx])
                    cold.append(dict(path=k,seat=s,street=d,combos=int((~keep).sum()),max=(float(err.max())),
                        maxRegretDense=float(abs(dr).max()),maxRegretReplay=float(abs(cr).max()),
                        board=g.board(i,d),hand=g.H[s][j],history=g.menu[k][4],moves=actions,
                        regretDense=prev[k][i,j].tolist(),regretReplay=r3[k][i,j].tolist(),
                        averageDense=v[idx].tolist(),averageReplay=raw[k][i,j].tolist()))
            gap=[np.concatenate(gp) for gp in gap]
            print(t,[np.max(gg) for gg in gap],file=sys.stderr,flush=True)
            result.append(dict(t=t,n=[len(gg) for gg in gap],maxAbs=[float(gg.max()) for gg in gap],meanAbs=[float(gg.mean()) for gg in gap]))
        if t==3:prev={k:v.copy() for k,v in r.items()}
        result[-1]['maxRemaining']=filtered
    return dict(records=result,above1eMinus9=cold)
if __name__=='__main__':
    print(json.dumps(verify(Path(sys.argv[1]),[1,2,3,4]),indent=2))
