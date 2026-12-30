"""Normalized policies, posterior-reach-weighted TV, exact utility and BR differences."""
from native17 import *
from layout import Layout
from weighted_score import audit
def expand(base,step):
    # The DCFR export has the same serialization as the CFR+ export.
    meta=json.loads((base/'meta.json').read_text())
    with np.load(base/'map.npz',allow_pickle=False) as z: maps=dict(z)
    with (base/f'ts{step}.bin').open('rb') as f:
        for k,(s,d,z,actions,hist) in zip(meta['keys'],meta['public']):
            c,n,m=meta['classes'][d],meta['shape'][s],len(actions)
            a=np.fromfile(f,dtype='<f8',count=c*n*m).reshape(c,m,n).transpose(0,2,1)
            ids=maps['id'+str(d)]
            perm=maps['perm'+str(d)]
            yield k,a[np.maximum(0,ids)[:,None],maps['hand'+str(s)][perm]]
        assert not f.read(1)
def normalized(g,raw):
    result={}
    for k,x in raw:
        s,d,*_=g.menu[k]
        ok=g.active[d][s]
        x=x.astype(float)
        x[~ok]=0
        sm=x.sum(2)
        assert np.abs(sm[ok]-1).max()<1.e-6 and x.min()>=0
        x/=np.where(ok,sm,1.)[...,None]
        result[k]=x
    return result
def compare(base,g,step):
    ref,a=audit(g,normalized(g,native(base,step,g)))
    run,b=audit(g,normalized(g,expand(base,step)))
    rows=[]
    for d in range(3):
        count=0;maxAbs=0.;nabove=0;nreached=0;top=None;maxReachable=0.;weighted=weight=0.
        for k,(s,j,z,A,hist) in g.menu.items():
            if d!=j:continue
            good=g.active[d][s]
            count+=int(good.sum())*len(A)
            delta=abs(a[k].p-b[k].p)
            common=np.minimum(a[k].reach,b[k].reach)
            tv=.5*delta.sum(-1)
            weight+=common.sum();weighted+=(common*tv).sum()
            nabove+=int((delta>1e-5).sum())
            nreached+=int(((delta>1e-5)&(common[...,None]>=1e-5)).sum())
            maxReachable=max(maxReachable,float(delta[common>=1.e-5].max(initial=0.)))
            if delta.max()>maxAbs:
                maxAbs=float(delta.max())
                u,v,w=map(int,np.unravel_index(delta.argmax(),delta.shape))
                top=dict(key=k,history=hist,board=g.board(u,d),hand=g.H[s][v],seat=['IP','OOP'][s],action=A[w],
                         native=a[k].p[u,v,w],replay=b[k].p[u,v,w],reach=common[u,v])
        rows.append(dict(count=count,maxAbs=maxAbs,over1e5=nabove,over1e5OnReach=nreached,
                         maxAbsOnReach=maxReachable,tv=weighted/weight,common=weight,top=top))
    return dict(n=step,native=ref,replay=run,absIp=abs(ref['ip']-run['ip']),absNash=abs(ref['nash']-run['nash']),streets=rows,
                tsBinary=digest(base/f'ts{step}.bin'),nativeBinary=digest(base/f'native{step}.bin'))
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('data',type=Path);a=p.parse_args()
    for d in (100,200):
        base=a.data/f'small{d}'
        c=json.loads((base/'case.json').read_text());g=Layout(c);result=[]
        for i in STEPS:
            row=compare(base,g,i)
            print(d,i,row['absIp'],row['absNash'],[(x['maxAbs'],x['tv']) for x in row['streets']],flush=True)
            result.append(row)
        (base/'comparison.json').write_text(json.dumps(result,indent=2)+'\n')
