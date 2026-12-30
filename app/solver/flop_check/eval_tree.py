"""Read the original TX solution. Independently measure all 409304 information sets.
EV refers to additional chips won, measured from just before the actor moves.
"""
from game import *
from pathlib import Path
from dataclasses import dataclass
from functools import lru_cache

N=(1,45,1980)
@lru_cache(None)
def constants():
    pay=decks().reshape(52**2,2,2)
    ok={2:(pay!=9)}
    w={2:np.where(ok[2],pay,0).astype(float)}
    for d in (1,0):
        n=45-d
        cnt=ok[d+1].reshape(52**d,52,2,2).sum(1)
        assert ((cnt==0)|(cnt==n)).all()
        ok[d]=cnt>0
        w[d]=w[d+1].reshape(52**d,52,2,2).sum(1)/n
    assert [x.sum() for x in (ok[0],ok[1],ok[2])]==[4,180,7920]
    return w,ok
def check(v):
    _,ok=constants()
    assert set(v)==set(TREE)
    n=0
    for k,(s,d,z,a) in TREE.items():
        p=v[k];active=ok[d].any(axis=2-s);n+=active.sum()
        assert p.shape==(52**d,2,len(a))
        assert (p>=0).all() and np.isfinite(p).all()
        assert abs(p.sum(2)[active]-1).max()<2e-10,(k,'bad sum')
    assert n==409304
def decode(path):
    _,ok=constants()
    v={k:np.zeros((52**d,2,len(a))) for k,(s,d,z,a) in TREE.items()}
    def visit(k,i,node):
        s,d,z,menu=TREE[k]; policy=node['strategy']['strategy']
        actions=node['actions']
        def action(x):
            name,*r=x.split()
            return {'CHECK':'x','CALL':'c','FOLD':'f','BET':'b','RAISE':'r'}[name]+('' if not r else str(int(float(r[0]))))
        assert [action(a) for a in actions]==menu and node['player']==s
        assert node['strategy']['actions']==actions
        for h,hold in enumerate(H[s]):
            if not np.take(ok[d][i],h,axis=s).any():continue
            p=policy[hold]
            assert abs(sum(p)-1)<1e-5
            v[k][i,h]=np.array(p)/sum(p)
        for j,a in enumerate(actions):
            child=k+str(j)
            if child not in TREE:continue
            nxt=node['childrens'][a]
            if TREE[child][1]==d:visit(child,i,nxt)
            else:
                assert nxt['node_type']=='chance_node'
                for r,c in enumerate(DECK):
                    if ok[d+1][i*52+r].any():visit(child,i*52+r,nxt['dealcards'][c])
    visit('t',0,json.load(open(path)))
    check(v)
    return v

def load(p):
    with np.load(str(p)+'.npz') as a:v=dict(a)
    check(v);return v

@dataclass
class Node:
    s:int
    d:int
    menu:list
    paid:tuple
    p:np.ndarray
    reach:np.ndarray
    belief:np.ndarray
    byopp:np.ndarray
    q:np.ndarray
    v:np.ndarray
    brq:np.ndarray
    contrib:np.ndarray

def divide(a,b):
    return np.divide(a,b,out=np.zeros_like(a,dtype=float),where=b>0)
def audit(v,detail=True):
    # Use axes: card index, IP hand, OOP hand. Track both players' own reach
    # separately; a player's best action is chosen after weighting hidden cards.
    w,ok=constants()
    data={};contrib=np.zeros((2,3))
    def rec(k,r):
        s,d,z,menu=TREE[k]
        p=v[k]; sign=1-2*s; opp=1-s
        pr=np.expand_dims(p,2-s)
        children=[]
        for j,a in enumerate(menu):
            nxt=k+str(j)
            if nxt not in TREE:
                if a=='f': val=-sign*(60+z[s])*ok[d]
                else:
                    assert (a=='c' or (a=='x' and s==0)) and (d==2 or max(z)==S)
                    val=w[d]*(60+max(z))
                child=np.stack([val,val,val],axis=-1)
            else:
                childr=r.copy()
                childr[s]=r[s]*p[:,:,j]
                if TREE[nxt][1]>d:
                    temp=rec(nxt,[np.repeat(b,52,axis=0) for b in childr])
                    child=temp.reshape(52**d,52,2,2,3).sum(1)/(45-d)
                else:child=rec(nxt,childr)
            children.append(child)
        # [C,IP,OOP,3,actions]. Index 0=self-play, 1=IP BR, 2=OOP BR. IP units.
        vals=np.stack(children,axis=-1)
        me=vals.swapaxes(1,2) if s else vals
        posterior=(ok[d].swapaxes(1,2) if s else ok[d])*r[opp][:,None,:]
        mass=posterior.sum(2)
        reach=mass*r[s]/(4*N[d])
        post=divide(posterior,mass[...,None])
        brq=(sign*me[...,1+s,:]*post[...,None]).sum(2)
        best=brq.argmax(2)
        gain=(brq.max(2)-(brq*p).sum(2))*reach
        contrib[s,d]+=gain.sum()
        if detail:
            byopp=me[...,0,:]*sign+(60+z[s])
            q=(byopp*post[...,None]).sum(2)
            data[k]=Node(s,d,menu,z,p,reach,post,byopp,q,(q*p).sum(2),brq+60+z[s],gain)
        # Select by information set, then retain deal-level utilities for ancestors.
        out=(vals*pr[...,None,:]).sum(-1)
        out[...,1+s]=np.take_along_axis(vals[...,1+s,:],np.expand_dims(best,2-s)[...,None],axis=-1)[...,0]
        return out
    val=rec('t',[np.ones((1,2)) for _ in range(2)])[0].mean((0,1))
    gains=np.array([val[1]-val[0],val[0]-val[2]])
    assert np.max(abs(contrib.sum(1)-gains))<1e-9 and gains.min()>-1e-9,(contrib,gains)
    result=dict(ip=60+val[0],oop=60-val[0],lower=60+val[2],upper=60+val[1],ipGain=gains[0],oopGain=gains[1],nash=gains.sum(),pct=100*gains.sum()/120,attribution=contrib.tolist())
    return result,data
def idx(code):
    i=0
    for x in code.split():i=i*52+DECK.index(x)
    return i
def board(i,d):
    return ' '.join(DECK[i//52**a%52] for a in reversed(range(d)))
def hist(k):
    return ' '.join(TREE[k[:i]][3][int(k[i])] for i in range(1,len(k)))
def native(files):
    game,maps,ids,rep=make(False)
    for filename in files:
        v=load(filename)
        table={}
        for k,(s,d,z,menu) in TREE.items():
            info=maps[k][ids[d]]
            for i,h in zip(*np.nonzero((info>0)&(ids[d][:,None]>=0))):
                table[f'{s}-{s}-{info[i,h]}-']=list(enumerate(v[k][i,h].tolist()))
        assert len(table)==sum(rep['infosets'])
        tab=pyspiel.TabularPolicy(table);del table
        value=pyspiel.expected_returns(game.new_initial_state(),tab,-1,True)
        print(filename,'ev centered',value,flush=True)
        nc=pyspiel.nash_conv(game,tab)
        a,_=audit(v,False)
        print(filename,'OpenSpiel NashConv',nc,'difference',nc-a['nash'],flush=True)
        assert abs(value[0]+60-a['ip'])<1e-8 and abs(nc-a['nash'])<1e-8
        json.dump(dict(ip=value[0]+60,nash=nc,pct=100*nc/120),open('native_'+filename+'.json','w'),indent=2)
        del tab,v
if __name__=='__main__':
    if sys.argv[1]=='decode':np.savez_compressed('ts',**decode(sys.argv[2]))
    elif sys.argv[1]=='native':native(sys.argv[2:])
    else:
        for f in sys.argv[1:]:
            a,_=audit(load(f),False)
            print(f,a,flush=True)
