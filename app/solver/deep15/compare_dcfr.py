"""Expand the fixed-tree float replay. Verify against the saved TexasSolver baseline before exporting."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'wide'))
from score import Layout, SCENARIOS, load, check, audit
import numpy as np, json, layout, argparse, time

def load_replay(path,g):
    vals=np.fromfile(path,'<f4').astype(np.float64)
    v={}; pos=0
    for k,(s,d,_,a,_) in g.menu.items():
        n=52**d*g.n[s]*len(a)
        data=vals[pos:pos+n].reshape((52**d,g.n[s],len(a)))
        pos+=n
        data/=data.sum(2)[:,:,None]
        data[~g.active[d][s]]=0.
        v[k]=data
    assert pos==len(vals)
    check(g,v)
    return v

def compare(out,cache,steps,wait):
    g=Layout(SCENARIOS['flopQ'])
    out.mkdir(parents=True,exist_ok=True)
    ref=Path(layout.__file__).resolve().parent/'out/flopQ'
    rows={}
    for n in steps:
        src=cache/f'dcfr{n}.bin'
        if wait:
            size=sum(52**d*g.n[s]*len(a)*4 for s,d,_,a,_ in g.menu.values())
            while not src.exists() or src.stat().st_size!=size:time.sleep(1.)
        v=load_replay(src,g)
        metric=audit(g,v,False)[0]
        if n in (40,120,400):
            x=load(g,ref/f'dcfr_{n}.npz')
            differences={k:float(np.max(abs(v[k]-x[k]))) for k in v}
            metric['maxNativeDelta']=max(differences.values())
            metric['totalCompared']=sum(int(g.active[d][s].sum())*len(acts) for _,(s,d,_,acts,_) in g.menu.items())
            print('compare',n,sorted(differences.items(),key=lambda p:-p[1])[:3],flush=True)
            print('root',n,v['t'][0,:,0],x['t'][0,:,0],flush=True)
            assert metric['maxNativeDelta']<1e-12
        else:
            dst=out/f'dcfr_{n}.npz';tmp=out/f'_dcfr_{n}.npz'
            np.savez_compressed(tmp,**v)
            tmp.replace(dst)
        rows[str(n)]=metric
        (out/'dcfr-checks.json').write_text(json.dumps(rows,indent=2))
        print(n,metric['ip'],metric['pct'],flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--cache',type=Path,default=Path('cache'))
    p.add_argument('--out',type=Path,default=Path('out'))
    p.add_argument('--steps',type=int,nargs='+',default=[40,120,400,800,1600,3200])
    p.add_argument('--wait',action='store_true')
    a=p.parse_args()
    compare(a.out,a.cache,a.steps,a.wait)
