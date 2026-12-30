"""Check all compact OpenSpiel EFG checkpoint probabilities and evaluate on the ungrouped tree."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'wide'))
from score import Layout,SCENARIOS,check,audit,load
from solve_os import Native
import numpy as np
import argparse, json, time
import layout

def expand(g,maps,path):
    orders=np.array(maps['count'])
    sizes=np.zeros(sum(orders),np.int32)
    for k,(s,d,_,actions,_) in g.menu.items():
        ii=maps[k]
        sizes[ii[ii>0]-1+sum(orders[:s])]=len(actions)
    assert sizes.min()>=2
    offsets=np.cumsum(sizes)-sizes
    vals=np.fromfile(path,dtype='<f8')
    assert len(vals)==sizes.sum()
    v={}
    for k,(s,d,_,actions,_) in g.menu.items():
        ii=maps[k]
        table=np.zeros(ii.shape+(len(actions),))
        active=ii>0
        ind=ii[active]-1+sum(orders[:s])
        table[active]=vals[offsets[ind][:,None]+np.arange(len(actions))]
        ids=maps['class'+str(d)]
        v[k]=table[ids]
        v[k][ids<0]=0
    check(g,v)
    return v

def run(folder,out,steps,native,wait):
    start=time.monotonic()
    g=Layout(SCENARIOS['flopQ'])
    print('layout',time.monotonic()-start,flush=True)
    out.mkdir(parents=True,exist_ok=True)
    result={}
    maps=dict(np.load(folder/'maps.npz'))
    ref=Path(layout.__file__).resolve().parent/'out/flopQ'
    for t in steps:
        path=folder/f'os{t}.bin'
        if wait:
            entries=json.loads((folder/'extract.json').read_text())['entries']
            while not path.exists() or path.stat().st_size!=entries*8:time.sleep(0.8)
        x=expand(g,maps,path)
        cur,det=audit(g,x,True)
        cur['rootCheck']=x['t'][0,:,0].tolist()
        if t in [40,120,400]:
            a=load(g,ref/f'os{t}.npz')
            mx=max(np.max(abs(x[k]-a[k])) for k in x)
            cur['maxNativeDelta']=float(mx)
            cur['totalCompared']=sum(int(g.active[d][s].sum())*len(acts) for _,(s,d,_,acts,_) in g.menu.items())
            cur['maxRootDelta']=float(np.max(abs(x['t']-a['t'])))
            print('compare',t,mx,cur['maxRootDelta'],flush=True)
            assert mx<1e-10
        else:
            dst=out/f'os{t}.npz'
            tmp=out/f'_os{t}.npz'
            np.savez_compressed(tmp,**x)
            tmp.replace(dst)
        if native and t==steps[-1]:
            engine=Native(g,merge=True)
            checkn=engine.native_value(x)
            cur['native']=checkn
            cur['nativeError']=float(max(abs(cur[k]-checkn[k]) for k in ['ip','nash']))
            print('native',t,checkn,cur['nativeError'],flush=True)
            assert cur['nativeError']<1.e-8
        result[str(t)]=cur
        (out/'os-checks.json').write_text(json.dumps(result,indent=2))
        print(t,cur['ip'],cur['pct'],round(time.monotonic()-start,1),flush=True)

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--cache',type=Path,default=Path('cache'))
    p.add_argument('--out',type=Path,default=Path('out'))
    p.add_argument('--steps',type=int,nargs='+',default=[40,120,400,800,1600,2400,2800,3200])
    p.add_argument('--no-native',action='store_true')
    p.add_argument('--wait',action='store_true')
    a=p.parse_args()
    run(a.cache,a.out,a.steps,not a.no_native,a.wait)
