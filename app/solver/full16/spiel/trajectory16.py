"""Exact reach-weighted strategy differences without writing expanded EV tensors."""
from paths16 import *
os.environ['OPENBLAS_NUM_THREADS']='1'
from prepare16 import cfg,Game,cards
import numpy as np,json
def compare(step):
    g=Game(cfg())
    folders=['legacy','guarded']
    with np.load('legacy/map.npz') as m:maps=dict(m)
    meta=json.loads(Path('legacy/meta.json').read_text())
    assert list(g.menu)==meta['keys']
    with np.load('guarded/map.npz') as m:
        assert all(np.array_equal(m[k],v) for k,v in maps.items())
    assert json.loads(Path('guarded/meta.json').read_text())==meta
    width=meta['classes']
    init=[np.array(g.cfg[k],float)[None,:] for k in ['wip','woop']]
    ok=np.zeros(g.n,float)
    for i,j in g.pairs:ok[i,j]=1.
    mass=float((init[0]@ok@init[1].T)[0,0])
    axes=[ok.T,ok]
    count=[];parent=[];index=[]
    for d in range(3):
        ids=maps['id'+str(d)]
        arr=np.flatnonzero(ids>=0)
        u,first,num=np.unique(ids[arr],return_index=True,return_counts=True)
        raw=arr[first]
        assert np.array_equal(u,np.arange(width[d]))
        assert (maps['perm'+str(d)][raw]==0).all()
        parent.append(maps['id'+str(d-1)][raw//52] if d else None)
        count.append(num[:,None])
        index.append(raw)
    files=[np.memmap(Path(folder,f'os{step}.bin'),dtype='<f8',mode='r') for folder in folders]
    offset=0
    totals=[dict(mass=0.,tv=0.,massAbove5pp=0.,max=0.,maxAt=None) for _ in range(3)]
    flop=[]
    def visit(k,reach):
        nonlocal offset
        s,d,z,a,hist=g.menu[k];n=g.n[s];m=len(a)
        c=width[d];end=offset+c*n*m
        policy=[u[offset:end].reshape(c,m,n).transpose(0,2,1) for u in files]
        offset=end
        # All concrete boards in one orbit have the same sum over private hands.
        # Each individual hand still has its own reach. Blocked private pairs are excluded.
        w=[r[s]*(r[1-s]@axes[s])/(mass*g.ways[d]) for r in reach]
        weights=np.minimum(*w)*count[d]
        val=.5*abs(policy[0]-policy[1]).sum(2)
        legal=maps[f'valid{s}{d}']
        val[~legal]=0.
        i,j=np.unravel_index(val.argmax(),val.shape)
        total=totals[d]
        total['mass']+=float(weights.sum())
        total['tv']+=float((weights*val).sum())
        total['massAbove5pp']+=float(weights[val>.05].sum())
        if val[i,j]>total['max']:
            total['max']=float(val[i,j])
            total['maxAt']=dict(k=k,board=g.board(int(index[d][i]),d),hand=g.H[s][j],reach=[float(u[i,j]) for u in w])
        if d==0:
            flop.append(dict(k=k,max=float(val.max()),above1pp=int((val>.01).sum()),above5pp=int((val>.05).sum())))
        for q in range(m):
            child=k+str(q)
            if child not in g.menu:continue
            nd=g.menu[child][1]
            new=[]
            for p,r in zip(policy,reach):
                v=list(r);v[s]=r[s]*p[:,:,q]
                if nd>d:
                    v=[v[u][parent[nd]]*maps[f'valid{u}{nd}'] for u in [0,1]]
                new.append(v)
            visit(child,new)
    visit('t',[init,init])
    for r in totals:
        r['tv']/=r['mass']
        r['massAbove5pp']/=r['mass']
    assert all(offset==len(u) for u in files)
    if step==50:
        proof=(HERE/'evidence/roundoff50.json')
        if proof.exists():
            target=json.loads(proof.read_text())['minReachWeighted']['tv']
            assert max(abs(r['tv']-t) for r,t in zip(totals,target))<1.e-12
    return dict(step=step,streets=totals,flop=flop)
if __name__=='__main__':
    results=[compare(int(n)) for n in (sys.argv[1:] or [50,100,200,400])]
    for row in results:print(row['step'],row['streets'],flush=True)
    Path('evidence').mkdir(exist_ok=True)
    Path('evidence/trajectory16.json').write_text(json.dumps(results,indent=2,allow_nan=False))
