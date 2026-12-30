"""Verify the fixed five-by-five weighted replay before using its later checkpoints."""
from pathlib import Path
import sys, json, time, argparse
sys.path[:0]=[str(Path(__file__).resolve().parent),str(Path(__file__).resolve().parent.parent/'position15'),str(Path(__file__).resolve().parent.parent/'wide')]
from sample import sample
from weighted_score import Layout, load, decode, check, audit
import numpy as np

def read(g,path):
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

def run(cache,out,native,steps,compare,wait=False):
    out.mkdir(exist_ok=True,parents=True)
    g=Layout(sample())
    assert set(compare)<=set(steps)
    size=sum(52**d*g.n[s]*len(a)*4 for s,d,_,a,_ in g.menu.values())
    summary={}
    for n in steps:
        path=cache/f'dcfr{n}.bin'
        if wait:
            while not path.exists() or path.stat().st_size!=size:time.sleep(2.)
        v=read(g,path)
        metric=audit(g,v,False)[0]
        print('replay',n,metric['ip'],metric['pct'],flush=True)
        if n in compare:
            ref=native/f'step{n}.json'
            saved=native/f'dcfr_{n}.npz'
            if wait:
                print('waiting on original',n,flush=True)
                while not ref.exists() and not saved.exists():time.sleep(2.)
            x=decode(g,ref) if ref.exists() else load(g,saved)
            diffs={k:float(np.max(abs(x[k]-v[k]))) for k in g.menu}
            metric['maxNativeDelta']=max(diffs.values())
            metric['totalCompared']=sum(int(g.active[d][s].sum())*len(acts) for _,(s,d,_,acts,_) in g.menu.items())
            print('compared',n,metric['totalCompared'],'max',metric['maxNativeDelta'],flush=True)
            if metric['maxNativeDelta']>1.e-12:
                print('root',x['t'][0],v['t'][0],sorted(diffs.items(),key=lambda p:-p[1])[:8])
                raise ValueError('Reference mismatch')
            v=x
        summary[str(n)]=metric
        tmp=out/f'_dcfr_{n}.npz'
        np.savez_compressed(tmp,**v)
        tmp.replace(out/f'dcfr_{n}.npz')
        (out/'M40-comparison.json').write_text(json.dumps(summary,indent=2))

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--cache',type=Path,default=Path('cache'))
    p.add_argument('--native',type=Path,required=True)
    p.add_argument('--out',type=Path,default=Path('out'))
    p.add_argument('--steps',type=int,nargs='+',default=[200,400,800])
    p.add_argument('--compare',type=int,nargs='+',default=[200,400])
    p.add_argument('--wait',action='store_true')
    a=p.parse_args()
    run(a.cache,a.out,a.native,a.steps,a.compare,a.wait)
