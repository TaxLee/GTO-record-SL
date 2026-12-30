"""Construct the full unabstracted EFG and an optional exact symmetry reduction."""
import numpy as np
from itertools import product
from functools import lru_cache
from treys import Card, Evaluator
from math import floor
from collections import Counter, defaultdict
import time, json, sys
import pyspiel

DECK=[r+s for r in 'AKQJT98765432' for s in 'shcd']
B=('Qh','8s','6s')
H=(('AsQs','JsTs'),('KdQd','8d8c'))
P=120; S=150
D=list(product(range(2),repeat=2))
ev=Evaluator()
@lru_cache(None)
def rank(h,t,r):
    return ev.evaluate([Card.new(h[:2]),Card.new(h[2:])],[Card.new(c) for c in (*B,DECK[t],DECK[r])])
def outcome(d,t,r):
    ip,oop=[H[s][d[s]] for s in (0,1)]
    if (DECK[t] in ip+oop or DECK[r] in ip+oop or DECK[t] in B or DECK[r] in B or t==r): return 9
    a,b=rank(ip,min(t,r),max(t,r)),rank(oop,min(t,r),max(t,r))
    return (a<b)-(a>b)

def decks():
    m=np.full((52,52,4),9,dtype=np.int8)
    for t in range(52):
        for r in range(52):
            if t!=r: m[t,r]=[outcome(d,t,r) for d in D]
    assert ((m!=9).sum(axis=(0,1))==1980).all()
    return m
def tree():
    out={}
    def rec(k,s,d,z,b):
        mx=max(z); due=mx-z[s]
        menu=['c'] if due else ['x']
        if b<4:
            for p in ([40,80] if due else [33.333333,75]):
                n=min(S-z[s],due+floor((P+2*mx)*float(np.float32(p))/100+0.5))
                a=('r' if due else 'b')+str(n)
                if n>due and a not in menu:menu.append(a)
        if due:menu+=['f']
        out[k]=(s,d,z,menu)
        for i,a in enumerate(menu):
            if a=='f':continue
            if a=='c' or (a=='x' and s==0):
                if d<2 and mx<S:rec(k+str(i),1,d+1,(mx,mx),0)
            else:
                w=list(z)
                if a!='x': w[s]+=int(a[1:])
                rec(k+str(i),1-s,d,tuple(w),b+int(a!='x'))
    rec('t',1,0,(0,0),0)
    return out
TREE=tree()
def classify(m,merge):
    # The classes depend only on PUBLIC cards and the entire 2x2 payoff/legality tensor.
    full={():[]}; ids=[np.full(52**i,-1,np.int32) for i in range(3)]
    ids[0][0]=0
    leaves={}; turns={}; validturn=[]; riverIds={}
    for t in range(52):
        if DECK[t] in B: continue
        rk=[tuple(map(int,k)) for k in m[t]]
        sig=tuple(sorted(Counter(rk).items())) if merge else t
        tid=turns.setdefault(sig,len(turns))
        ids[1][t]=tid; validturn.append(t)
        for r,a in enumerate(rk):
            if a==(9,9,9,9):continue
            rid=leaves.setdefault((tid,a if merge else r),len(leaves))
            ids[2][t*52+r]=rid
    child={}
    for di in range(4):
        tc=Counter()
        for t in validturn:
            ok=np.where(m[t,:,di]!=9)[0]
            if not len(ok):continue
            assert len(ok)==44
            tid=int(ids[1][t]); tc[tid]+=1
            rc=Counter((int(ids[2][t*52+r]),int(m[t,r,di])) for r in ok)
            p=tuple(sorted((r,n,w) for (r,w),n in rc.items()))
            assert child.setdefault((di,tid),p)==p
        assert sum(tc.values())==45
        child[di]=tuple(sorted(tc.items()))
    return ids,child

def make(merge=False):
    m=decks()
    ids,children=classify(m,merge)
    maps={k:np.zeros((int(ids[d].max())+1,2),dtype=np.int32) for k,(_,d,_,_) in TREE.items()}
    count=[0,0]
    events=['EFG 2 R "Pocket" { "IP" "OOP" }']
    pc=Counter(); cc=Counter(); pay=Counter()
    head={n:' { '+' '.join('"a%d"'%i for i in range(n))+' } 0' for n in [2,3,4]}
    @lru_cache(None)
    def chanceStr(seq,width):
        return ' { '+' '.join(f'"c{i}" {n/width:.17g}' for i,n in enumerate(seq))+' } 0'
    def chance(seq,width):
        events.append('c "" '+str(len(events))+chanceStr(tuple(seq),width))
        cc[width]+=1
    def term(v):
        pay[v]+=1
        events.append('t "" %d { %d %d }'%(len(events),v,-v))
    def deal(k,d,mx,idx):
        if not d:
            opts=children[di];chance([n for t,n in opts],45)
            for t,n in opts:
                if mx==S: deal(k,1,mx,t)
                else: play(k,t,None)
        else:
            opts=children[di,idx]; chance([n for r,n,w in opts],44)
            for r,n,w in opts:
                if mx==S:term(w*(60+mx))
                else: play(k,r,w)
    def play(k,idx,winning):
        s,d,z,menu=TREE[k]; h=pair[s]
        i=maps[k][idx,h]
        if not i:
            count[s]+=1;i=count[s];maps[k][idx,h]=i
        pc[d]+=1
        events.append('p "" %d %d'%(s+1,i)+head[len(menu)])
        for j,a in enumerate(menu):
            nxt=k+str(j)
            if a=='f':term((2*s-1)*(60+z[s]))
            elif a=='c' or (a=='x' and s==0):
                if d==2:term(winning*(60+max(z)))
                else:deal(nxt,d,max(z),idx)
            else:play(nxt,idx,winning)
    chance([1]*4,4)
    for di,pair in enumerate(D): play('t',0,None)
    report=dict(infosets=count,nodes=len(events)-1,chance=dict(cc),decisions=dict(pc),terminals=sum(pay.values()),infoStreet=[sum(np.count_nonzero(maps[k]) for k,(_,d,_,_) in TREE.items() if d==st) for st in range(3)])
    print(report,flush=True)
    text='\n'.join(events)+'\n';del events
    game=pyspiel.load_efg_game(text)
    st=game.new_initial_state().child(0)
    assert st.information_state_string()=='1-1-1-' and st.legal_actions()==[0,1,2],(st.information_state_string(),st.legal_actions())
    return game,maps,ids,report

def extract(tab,maps,ids,expand=True):
    v={}
    for k,(s,d,z,menu) in TREE.items():
        a=maps[k];arr=np.zeros(a.shape+(len(menu),))
        for ix,h in zip(*np.nonzero(a)):
            l=tab.get_state_policy(f'{s}-{s}-{a[ix,h]}-')
            assert len(l)==len(menu)
            for i,p in l: arr[ix,h,i]=p
        if expand:
            arr=arr[ids[d]];arr[ids[d]<0]=0
        v[k]=arr
    return v
if __name__=='__main__':
    merge=bool(int(sys.argv[1]))
    prefix='group' if merge else 'full'
    checks=list(map(int,sys.argv[2:]))
    now=time.monotonic()
    game,maps,ids,rep=make(merge)
    json.dump(rep,open(prefix+'_shape.json','w'),default=int)
    print('created',time.monotonic()-now,flush=True)
    solver=pyspiel.CFRPlusSolver(game)
    print('init',time.monotonic()-now,flush=True)
    for it in range(1,max(checks)+1):
        solver.evaluate_and_update_policy()
        if it<5 or it%10==0: print('iter',it,time.monotonic()-now,flush=True)
        if it in checks:
            tab=solver.tabular_average_policy()
            v=extract(tab,maps,ids)
            np.savez_compressed(f'{prefix}_{it}.npz',**v)
            print('saved',it,v['t'].tolist(),time.monotonic()-now,flush=True)
            del v,tab
