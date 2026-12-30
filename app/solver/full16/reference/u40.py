"""Independent U40 wager tree, showdown and continuation payoffs. Usage in README.md."""
import os
for var in ('OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','OMP_NUM_THREADS'):
    os.environ[var]='1'
import sys,json,math,time,resource
from pathlib import Path
from functools import lru_cache
import numpy as np
import eval7
start=time.monotonic()
def report(*args):
    print(round(time.monotonic()-start,2),int(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss/1024),'MiB',*args,flush=True)

CFG=json.loads(Path(__file__).with_name('case.json').read_text())
H=(CFG['ip'],CFG['oop']);N=tuple(map(len,H));B=tuple(CFG['board'])
D=[r+s for r in 'AKQJT98765432' for s in 'shcd']
neutral=CFG['pot']//2
S=CFG['stack']
assert B==('Qs','8s','6s') and N==(138,272) and S==116 and neutral==45
def hole(h):return (h[:2],h[2:])
for side in H:
    assert len(side)==len(set(map(lambda h:tuple(sorted(hole(h))),side)))
    assert all(len(set(B+hole(h)))==5 and set(hole(h))<=set(D) for h in side)
LEGAL=np.array([[len(set(hole(a)+hole(b)))==4 for b in H[1]] for a in H[0]])
MASS=LEGAL*np.outer(CFG['wip'],CFG['woop'])
W=MASS/MASS.sum()
assert LEGAL.sum()==32452 and abs(MASS.sum()-4129.721272)<1e-8
BLOCKS=[np.array([[card in hole(h) for h in hands] for card in D]) for hands in H]
LIVE=[i for i,c in enumerate(D) if c not in B]
TREE={}; COST={}; ENDS={}; FOLDS={}
def tree(k='t',d=0,seat=1,paid=0,high=0,nraise=0,hist=()):
    # On entry, actor paid 'paid', opponent 'high', including earlier streets.
    due=high-paid
    sizes=[CFG['raise'][d]] if due else CFG['sizes'][d]
    moves=['c'] if due else ['x']
    for pct in sizes if nraise<4 else []:
        put=min(S-paid,due+math.floor((2*neutral+2*high)*float(np.float32(pct))*.01+.5))
        action=('r' if due else 'b')+str(put)
        if put>due and action not in moves:moves.append(action)
    if due:moves.append('f')
    TREE[k]=(d,seat,moves,hist)
    COST[k]=(paid,high)
    for a,move in enumerate(moves):
        child=k+str(a)
        path=hist+(move,)
        if move=='f':
            FOLDS[child]=(2*seat-1)*(neutral+paid)
        elif move=='c' or (move=='x' and seat==0):
            if d==2 or high==S:
                ENDS[child]=neutral+high
            else:
                tree(child,d+1,1,high,high,0,path)
        elif move=='x':
            tree(child,d,0,high,high,nraise,path)
        else:
            tree(child,d,1-seat,high,paid+int(move[1:]),nraise+1,path)
tree()
FLOP={k:v for k,v in TREE.items() if v[0]==0}
CUT=[k for k,v in TREE.items() if v[0]==1 and k[:-1] in FLOP]
ALLIN=[k for k in ENDS if k[:-1] in FLOP]
assert len(CUT)==5 and len(FLOP)==10 and len(ALLIN)==4
if __name__=='__main__':
    print('action nodes by street',[sum(d==i for d,*_ in TREE.values()) for i in range(3)])
    print('flop',FLOP,'cut',CUT,'allin',ALLIN)
    print('policy sizes MiB',sum(52**d*N[s]*len(a) for d,s,a,h in TREE.values())*8/1024**2)

@lru_cache(None)
def active(d,s):
    n=N[s]
    if d==0:return np.ones((1,n),bool)
    if d==1:return (~BLOCKS[s])&np.array([c not in B for c in D])[:,None]
    a=active(1,s)
    return ((a[:,None,:]&a[None,:,:])&~np.eye(52,dtype=bool)[:,:,None]).reshape(52*52,n)

def load(path,diagnostic=False):
    x={}
    maxdev=0.
    with np.load(path,allow_pickle=False) as z:
        if not diagnostic:assert set(TREE)<=set(z.files)
        for k,(d,s,moves,hist) in (FLOP if diagnostic else TREE).items():
            p=z[k].astype(np.float64,copy=False)
            assert p.shape==(52**d,N[s],len(moves)),(k,p.shape)
            mask=active(d,s)
            p[~mask]=0
            assert np.isfinite(p).all() and p.min()>=0
            total=p.sum(2)
            err=abs(total[mask]-1).max()
            maxdev=max(maxdev,err)
            assert err<1.e-5,(k,err)
            p/=np.where(mask,total,1.)[:,:,None]
            x[k]=p
    report('loaded',path,'normalization error',float(maxdev))
    return x

def showdown():
    cache=Path('work')
    cache.mkdir(exist_ok=True)
    path=cache/'ranks.npy'
    if path.exists():
        a=np.load(path)
        assert a.shape==(52,52,sum(N))
        return a
    cards={c:eval7.Card(c) for c in D}
    base=[[cards[u] for u in B+hole(h)] for side in H for h in side]
    ok=np.concatenate([active(1,s) for s in (0,1)],axis=1)
    rank=np.full((52,52,sum(N)),-1,np.int32)
    for t in LIVE:
        for r in LIVE:
            if t>=r:continue
            ext=[cards[D[t]],cards[D[r]]]
            rank[t,r]=rank[r,t]=[eval7.evaluate(b+ext) if yes else -1 for b,yes in zip(base,ok[t]&ok[r])]
    np.save(path,rank)
    return rank

def cut_values(x):
    rank=showdown()
    # Every turn/river value is a matrix with joint private hands as its last two axes.
    # Fold, call or check-back before the last street is broadcast to later legal runouts.
    value={k:np.zeros(N,float) for k in CUT}
    signsum=np.zeros(N,np.int16)
    count=np.zeros(N,np.int16)
    for t in LIVE:
        rr=np.array([r for r in LIVE if r!=t],np.int32)
        left=rank[t,rr,:N[0],None]
        right=rank[t,rr,None,N[0]:]
        ok=(left>=0)&(right>=0)&LEGAL[None,:,:]
        signs=np.sign(left-right).astype(np.int8)
        signsum+=(signs*ok).sum(0,dtype=np.int16)
        count+=ok.sum(0,dtype=np.int16)
        def ev(k):
            if k in FOLDS:return FOLDS[k]
            if k in ENDS:return signs*float(ENDS[k])
            d,s,moves,_=TREE[k]
            probs=x[k][t:t+1] if d==1 else x[k][t*52+rr]
            result=0.
            for j in range(len(moves)):
                weight=probs[:,None,:,j] if s else probs[:,:,None,j]
                result=result+ev(k+str(j))*weight
            return result
        for k in CUT:value[k]+=(ok*ev(k)).sum(0)
        if (t+1)%10==0:report('finished turn',D[t])
    assert np.all(count==1980*LEGAL)
    for k in CUT:
        value[k]/=1980.
        assert (abs(value[k])<=S+neutral+1.e-8).all()
    for k in ALLIN:value[k]=signsum.astype(float)*(ENDS[k]/1980.)
    return value

def check_values(x,value,stride=1031):
    # Alternate direction and independent hand evaluator. Integrate chance last by
    # summing the probability of every terminal history on all 45 x 44 boards.
    from treys import Card,Evaluator
    evaluator=Evaluator()
    board=[Card.new(c) for c in B]
    cards=[Card.new(c) for c in D]
    mx={k:0.0 for k in value}
    rows=np.argwhere(LEGAL)[::stride]
    cache=showdown()
    for pair in rows:
        hs=[hole(H[s][h]) for s,h in enumerate(pair)]
        live=[r for r in LIVE if D[r] not in hs[0]+hs[1]]
        turn,river=np.where(~np.eye(45,dtype=bool))
        words=np.array(live)
        t,r=words[turn],words[river]
        assert len(t)==1980
        deals=[[cards[t],cards[r]]+board for t,r in zip(t,r)]
        ranks=[]
        for hand in hs:
            q=[Card.new(h) for h in hand]
            ranks.append(np.array([evaluator.evaluate(f,q) for f in deals]))
        outcome=np.sign(ranks[1]-ranks[0])
        assert np.array_equal(outcome,np.sign(cache[t,r,pair[0]]-cache[t,r,pair[1]+N[0]]))
        for k in value:
            payoff=np.zeros(1980)
            mass=np.zeros(1980)
            stack=[(k,np.ones(1980))]
            while stack:
                node,p=stack.pop()
                if node in FOLDS or node in ENDS:
                    mass+=p
                    payoff+=p*(FOLDS[node] if node in FOLDS else ENDS[node]*outcome)
                else:
                    d,s,moves,_=TREE[node]
                    a=x[node][t if d==1 else 52*t+r,pair[s]]
                    stack.extend((node+str(j),p*a[:,j]) for j in range(len(moves)))
            assert abs(mass-1).max()<1.e-10
            mx[k]=max(mx[k],float(abs(value[k][tuple(pair)]-payoff.mean())))
    assert max(mx.values())<1.e-9,mx
    return dict(checkedPairs=len(rows),orderedRunoutsPerPair=1980,maxDiff=mx)

def fused_values(x):
    # Optional: fuse each turn's NumPy panel into one CPU loop, independently checked by check_values.
    import ctypes as ct
    routine=ct.CDLL(str(Path(__file__).with_name('evaluate.so').resolve())).panel
    routine.argtypes=[ct.c_int]+[ct.c_void_p]*6; routine.restype=None
    keys=[k for k in reversed(TREE) if k not in FLOP]
    assert len(keys)==52
    desc=np.zeros((52,12),np.int32)
    policy=[]
    for i,k in enumerate(keys):
        d,s,moves,_=TREE[k]
        assert len(moves)<=3
        policy.append(np.ascontiguousarray(x[k].transpose(0,2,1),dtype=np.float64))
        desc[i,:3]=(s,d,len(moves))
        for j in range(len(moves)):
            kid=k+str(j)
            if kid in FOLDS:desc[i,6+j]=1;desc[i,9+j]=FOLDS[kid]
            elif kid in ENDS:desc[i,6+j]=2;desc[i,9+j]=ENDS[kid]
            else:desc[i,3+j]=keys.index(kid);assert keys.index(kid)<i
    ptrs=np.array([p.ctypes.data for p in policy],dtype=np.uintp)
    cuts=np.array([keys.index(k) for k in CUT],np.int32)
    rank=showdown();values=np.zeros((5,*N))
    signsum=np.zeros(N,np.int16);count=np.zeros(N,np.int16)
    for t in LIVE:
        rr=np.array([r for r in LIVE if r!=t],np.int32)
        left=rank[t,rr,:N[0],None];right=rank[t,rr,None,N[0]:]
        ok=(left>=0)&(right>=0)&LEGAL[None,:,:]
        signs=np.sign(left-right).astype(np.int8)
        signsum+=(signs*ok).sum(0,dtype=np.int16)
        count+=ok.sum(0,dtype=np.int16)
        score=np.ascontiguousarray(np.where(ok,signs,9),dtype=np.float64)
        routine(t,*(v.ctypes.data for v in [rr,score,ptrs,desc,cuts,values]))
    assert np.all(count==1980*LEGAL)
    result={k:m/1980. for k,m in zip(CUT,values)}
    for k in ALLIN:result[k]=signsum.astype(float)*(ENDS[k]/1980.)
    return result
