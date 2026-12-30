"""Public-board, private-deal recursion on the full (unmerged) training trees."""
from layout import *
from dataclasses import dataclass
import argparse

def check(g,v):
    assert set(v)==set(g.menu)
    for k,(s,d,z,a,hist) in g.menu.items():
        p=v[k];active=g.active[d][s]
        assert p.shape==(52**d,g.n[s],len(a))
        assert (p>=0).all() and np.isfinite(p).all()
        assert abs(p.sum(2)[active]-1).max()<2e-10,(k,'probability mass')
        assert not np.any(p[~active])

def decode(g,path):
    v={k:np.zeros((52**d,g.n[s],len(a))) for k,(s,d,z,a,_) in g.menu.items()}
    def action(x):
        name,*r=x.split()
        if r:assert float(r[0])==int(float(r[0]))
        return {'CHECK':'x','CALL':'c','FOLD':'f','BET':'b','RAISE':'r'}[name]+('' if not r else str(int(float(r[0]))))
    def visit(k,i,node):
        s,d,z,menu,hist=g.menu[k]
        policy={cards(x):y for x,y in node['strategy']['strategy'].items()}
        actions=node['actions']
        assert [action(a) for a in actions]==menu and node['player']==s,(k,actions,menu)
        assert node['strategy']['actions']==actions
        for h,hold in enumerate(g.H[s]):
            if not g.active[d][s][i,h]:continue
            p=policy[cards(hold)]
            assert abs(sum(p)-1)<1e-5,(k,hold,p)
            v[k][i,h]=np.array(p)/sum(p)
        for j,a in enumerate(actions):
            child=k+str(j)
            if child not in g.menu:continue
            nxt=node['childrens'][a]
            if g.menu[child][1]==d:visit(child,i,nxt)
            else:
                assert nxt['node_type']=='chance_node'
                for r,c in enumerate(DECK):
                    if g.public[d+1][i*52+r]:visit(child,i*52+r,nxt['dealcards'][c])
    visit('t',0,json.loads(path.read_text()))
    check(g,v)
    return v

def load(g,path):
    with np.load(path) as a:v=dict(a)
    check(g,v)
    return v

@dataclass
class Node:
    p:np.ndarray
    reach:np.ndarray
    q:np.ndarray
    gain:np.ndarray
    post:np.ndarray

def audit(g,v,detail=True):
    check(g,v)
    w,ok=g.w,g.ok
    data={};contrib=np.zeros((2,g.L+1))
    def rec(k,r):
        s,d,z,menu,hist=g.menu[k]
        p=v[k]; sign=1-2*s; opp=1-s
        pr=np.expand_dims(p,2-s)
        children=[]
        for j,a in enumerate(menu):
            nxt=k+str(j)
            if nxt not in g.menu:
                if a=='f': val=-sign*(g.P/2+z[s])*ok[d]
                else:
                    assert (a=='c' or (a=='x' and s==0)) and (d==g.L or max(z)==g.S)
                    val=w[d]*(g.P/2+max(z))
                child=np.stack([val,val,val],axis=-1)
            else:
                childr=r.copy()
                childr[s]=r[s]*p[:,:,j]
                if g.menu[nxt][1]>d:
                    temp=rec(nxt,[np.repeat(b,52,axis=0) for b in childr])
                    child=temp.reshape(52**d,52,*g.n,3).sum(1)/(48-len(g.B)-d)
                else:child=rec(nxt,childr)
            children.append(child)
        vals=np.stack(children,axis=-1)
        me=vals.swapaxes(1,2) if s else vals
        posterior=(ok[d].swapaxes(1,2) if s else ok[d])*r[opp][:,None,:]
        mass=posterior.sum(2)
        reach=mass*r[s]/(len(g.pairs)*g.ways[d])
        post=np.divide(posterior,mass[...,None],out=np.zeros_like(posterior,dtype=float),where=mass[...,None]>0)
        brq=(sign*me[...,1+s,:]*post[...,None]).sum(2)
        best=brq.argmax(2)
        gain=(brq.max(2)-(brq*p).sum(2))*reach
        contrib[s,d]+=gain.sum()
        if detail:
            byopp=me[...,0,:]*sign+(g.P/2+z[s])
            q=(byopp*post[...,None]).sum(2)
            if 'f' in menu:assert abs(q[:,:,menu.index('f')]).max()<1e-9
            data[k]=Node(p,reach,q,gain,post)
        out=(vals*pr[...,None,:]).sum(-1)
        out[...,1+s]=np.take_along_axis(vals[...,1+s,:],np.expand_dims(best,2-s)[...,None],axis=-1)[...,0]
        return out
    val=rec('t',[np.ones((1,n)) for n in g.n])[0].sum((0,1))/len(g.pairs)
    gains=np.array([val[1]-val[0],val[0]-val[2]])
    assert np.max(abs(contrib.sum(1)-gains))<1e-8 and gains.min()>-1e-8,(contrib,gains)
    result=dict(ip=g.P/2+val[0],oop=g.P/2-val[0],lower=g.P/2+val[2],upper=g.P/2+val[1],ipGain=gains[0],oopGain=gains[1],nash=gains.sum(),pct=100*gains.sum()/g.P,attribution=contrib.tolist())
    if detail:
        n=data['t']
        assert abs(n.reach.sum()-1)<1e-8
        assert abs((n.p*n.q*n.reach[...,None]).sum()-result['oop'])<1e-8
    return result,data

def checkpoint(g,engine,it):
    path=Path('out')/g.cfg['id']/(engine+('_' if engine=='dcfr' else '')+str(it))
    if engine=='ts':
        folder=path/'cmd.txt'
        if folder.exists():assert g.config(it)==folder.read_text(),(it,folder)
        raw=path/'result.json'
        cached=path.with_suffix('.npz')
        if raw.exists() and (not cached.exists() or cached.stat().st_mtime_ns<raw.stat().st_mtime_ns):
            profile=decode(g,raw)
            np.savez_compressed(cached,**profile)
        else:profile=load(g,cached)
    else:profile=load(g,path.with_suffix('.npz'))
    return profile

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('case',choices=SCENARIOS)
    parser.add_argument('engine',choices=['ts','os'])
    parser.add_argument('iters',nargs='+',type=int)
    args=parser.parse_args()
    g=Layout(SCENARIOS[args.case])
    for it in args.iters:
        p=checkpoint(g,args.engine,it)
        print(args.case,args.engine,it,audit(g,p)[0])
