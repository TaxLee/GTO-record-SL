"""Independent deep-stack wager tree, showdown and continuation payoffs. Usage in README.md."""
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

FOLDER=Path(os.environ['POCKET_CASE'])
CFG=json.loads((FOLDER/'case.json').read_text())
H=(CFG['ip'],CFG['oop']);N=tuple(map(len,H));B=tuple(CFG['board'])
D=[r+s for r in 'AKQJT98765432' for s in 'shcd']
neutral=CFG['pot']//2
S=CFG['stack']
assert B==('Qs','8s','6s') and S in (116,356,756) and neutral==45
def hole(h):return (h[:2],h[2:])
for side in H:
    assert len(side)==len(set(map(lambda h:tuple(sorted(hole(h))),side)))
    assert all(len(set(B+hole(h)))==5 and set(hole(h))<=set(D) for h in side)
LEGAL=np.array([[len(set(hole(a)+hole(b)))==4 for b in H[1]] for a in H[0]])
MASS=LEGAL*np.outer(CFG['wip'],CFG['woop'])
W=MASS/MASS.sum()
assert np.all(MASS.sum(0)>0) and np.all(MASS.sum(1)>0)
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
assert CUT and FLOP and ALLIN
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

