"""Native TexasSolver on the exact Qs8s6s9h conditional turn (one fixed posterior).
Usage from solver/full17:
  python turn/native_turn.py TURN/ts BINARY_CONSOLE OUTPUT --steps 2 500 --port TURN_BIN/ts
Run again for TURN/os and each depth, using different output directories.
BINARY_CONSOLE must have the full17/native range and full16/tx binary patches.
The --port argument is the conditional turn binary, not the full-tree one.
The default builds one in OUTPUT if a requested DCFR checkpoint is missing.
"""
from pathlib import Path
from types import SimpleNamespace
import argparse, os, sys, subprocess, shutil

os.environ.update(OPENBLAS_NUM_THREADS='1', OMP_NUM_THREADS='1', MKL_NUM_THREADS='1')
BASE=Path(os.environ.get('POCKET_FULL17',Path(__file__).resolve().parents[1]))
os.environ.setdefault('POCKET_SOLVER',str(BASE.parent))
sys.path[:0]=[str(BASE/'turn'),str(BASE/'native')]
from turn import TurnCase, View, DECK, binaries, cards, save
from turn_cross import Matrix
import native17 as ts
import numpy as np

def run_console(c, output, console, steps, reuse):
    ts.STEPS=steps
    cmd=ts.command(c.c)
    if reuse:
        assert cmd==(output/'cmd.txt').read_text(), 'Saved native input differs'
    else:
        (output/'cmd.txt').write_text(cmd)
        env=dict(os.environ,POCKET_SNAPSHOTS=' '.join(map(str,steps)),POCKET_AUDIT_RANGES='1')
        for key in ['POCKET_RUNOUT','POCKET_AUDIT_ONLY','POCKET_DEPTH']:env.pop(key,None)
        with (output/'native.log').open('wb') as log:
            subprocess.run([str(console),'-i','cmd.txt','-r',str(console.parent/'resources')],
                           cwd=output,env=env,stdout=log,stderr=subprocess.STDOUT,check=True)
    rows=[x.split() for x in (output/'ranges.txt').read_text().splitlines()]
    assert len(rows)==sum(c.g.n)
    for s in (0,1):
        given=[(h,w) for who,h,w in rows if int(who)==s]
        assert len(given)==c.g.n[s]
        for (hand,w),expected,weight in zip(given,c.H[s],c.weights[s]):
            assert cards(hand)==cards(expected)
            assert np.float32(w)==np.float32(weight)>0,(hand,w,weight)

def read_native(c,output,n):
    # Native arrays include all 52 card slots. The physical tree has 48 possible
    # public rivers, with a further four removed for every legal private pair.
    table={}
    normerr=0.
    for k,p in ts.native(output,n,c.g):
        s,d,z,a,h=c.menu[k]
        ids=[0] if d==1 else [DECK.index(r) for r in c.rivers]
        v=p[ids].astype(float)
        legal=c.maps[f'valid{s}{d}']
        assert v.shape==(len(ids),c.g.n[s],len(a))
        assert np.isfinite(v[legal]).all() and v[legal].min()>=0 and v[legal].max()<=1
        v[~legal]=1/len(a)
        total=v.sum(2,keepdims=True)
        normerr=max(normerr,float(abs(total-1).max()))
        assert normerr<1e-6
        table[k]=v/total
    assert len(table)==len(c.menu)
    return SimpleNamespace(p=table),normerr

def compare(c,ref,other):
    result=[]
    for d in (1,2):
        sums=np.zeros(4)
        size=highsize=0
        peak=peak_high=0.
        top=None
        for k,(s,j,z,a,h) in c.menu.items():
            if d!=j:continue
            legal=c.maps[f'valid{s}{d}']
            (p,q),(u,v)=[np.split(data[k][:,:,1:],2,axis=2) for data in (ref,other)]
            w=np.minimum(ref[k][:,:,0],other[k][:,:,0])
            assert np.all(w[~legal]==0)
            high=w>=1.e-5
            size+=int(legal.sum())*len(a)
            highsize+=int(high.sum())*len(a)
            diff=abs(p-u)
            diff[~legal]=0.
            if float(diff.max())>peak:
                peak=float(diff.max())
                b,i,t=map(int,np.unravel_index(diff.argmax(),diff.shape))
                top=dict(path=k,hand=c.H[s][i],board=c.board(d,b),action=a[t],reach=w[b,i],
                         native=p[b,i,t],reference=u[b,i,t],nativeQ=q[b,i,t],referenceQ=v[b,i,t])
            peak_high=max(peak_high,float(diff[high].max(initial=0.)))
            sums+=np.array([w.sum(),(.5*w*diff.sum(2)).sum(),
                (.5*w*((p+u)*abs(q-v)).sum(2)).sum(),
                (w*abs((p*q).sum(2)-(u*v).sum(2))).sum()])
        mass,tv,absQ,absV=sums
        assert mass>0
        result.append(dict(street=['turn','river'][d-1],actions=size,actionsOnReach=highsize,commonMass=mass,
            tv=tv/mass,absQ=absQ/mass,absV=absV/mass,maxAbs=peak,maxAbsOnReach=peak_high,top=top))
    return result

def run(source,console,output,steps,port=None,reuse=False):
    assert steps==sorted(set(steps)) and min(steps)>0 and max(steps)>=2
    c=TurnCase(source)
    assert c.c['board']==['Qs','8s','6s','9h'] and c.c['originHistory']==['x','b30','r120','c']
    assert c.g.P==330 and c.g.S in (236,636)
    output.mkdir(parents=True,exist_ok=reuse)
    run_console(c,output,console,steps,reuse)
    # Keep immutable input checkpoints untouched. Only regenerate missing steps.
    for name in ['case.json','public.bin']:shutil.copyfile(source/name,output/name)
    missing=[n for n in steps if not (source/f'ts{n}.bin').exists()]
    if missing:
        if port is None:
            binaries(output/'build')
            port=output/'build'/'ts'
        subprocess.run([str(port.resolve()),str(output),*map(str,missing)],check=True)
    replay=TurnCase(output)
    check=Matrix(c) # Independently enumerates rivers and checks 44 per valid pair.
    for b,ok in enumerate(check.legal[:48]):
        for s in (0,1):assert np.array_equal(ok.any(axis=1-s),c.maps[f'valid{s}2'][b])
    report=dict(id=c.c['id'],source=c.c['source'],parentReach=c.c['parentReach'],hands=c.g.n,pairs=len(c.g.pairs),
        board=c.g.B,pot=c.g.P,stack=c.g.S,menu=len(c.menu),physicalRivers=48,riversPerPair=44,
        rangeOrderAndFloat32Weights=True,threshold=1e-5,caseSHA256=ts.digest(source/'case.json'),records=[])
    for n in steps:
        native,norm=read_native(c,output,n)
        score,ref=check.score([native,native],True)
        row=dict(n=n,normalizationError=norm,native=score,nativeSHA256=ts.digest(output/f'native{n}.bin'))
        for label,folder,prefix in [('port',replay if n in missing else c,'ts'),('cfrPlus',c,'os')]:
            name=prefix+str(n)
            path=folder.dir/(name+'.bin')
            if label=='cfrPlus' and not path.exists():continue
            v=View(folder,name,values=False)
            stats,data=check.score([v,v],True)
            row[label]=dict(score=stats,ipAbs=abs(stats['ip']-score['ip']),nashAbs=abs(stats['nash']-score['nash']),
                            streets=compare(c,ref,data),sha256=ts.digest(path))
        report['records'].append(row)
        print(report['id'],report['source'],n,'native IP, NashConv',score['ip'],score['nash'],
              'port abs IP',row['port']['ipAbs'],'TV',*[x['tv'] for x in row['port']['streets']],flush=True)
    save(output/'comparison.json',report)
    return report

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    for name in ('source','console','output'):p.add_argument(name,type=Path)
    p.add_argument('--steps',type=int,nargs='+',default=[2,500])
    p.add_argument('--port',type=Path)
    p.add_argument('--reuse',action='store_true',help='Re-read native snapshots with the identical input and schedule')
    args=p.parse_args()
    run(args.source.resolve(),args.console.resolve(),args.output.resolve(),args.steps,args.port,args.reuse)
