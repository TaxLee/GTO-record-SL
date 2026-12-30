"""Independent full weighted flop game. Only forced checks after the flop."""
import itertools, json, time
from pathlib import Path
from functools import lru_cache
import numpy as np
from make_ranges import SUITS,RANKS
import eval7
ROOT=Path(__file__).resolve().parent
GAMES={g['id']:g for g in json.loads((ROOT/'cases.json').read_text())}
from sample import sample
GAMES['M40C']=dict(sample(),id='M40C',sizes=[[33.333333,75]],**{'raise':[100]})
DECK=[r+s for r in RANKS for s in SUITS]
def split(h):return h[:2],h[2:]
def orbit(h,permutations):
    return min(tuple(sorted(u[0]+p[u[1]] for u in split(h))) for p in permutations)
def find_orbits(hands,board,weights):
    maps=[dict(zip(SUITS,x)) for x in itertools.permutations(SUITS)]
    maps=[p for p in maps if {a[0]+p[a[1]] for a in board}==set(board)]
    lookup={frozenset(split(h)):w for h,w in zip(hands,weights)}
    assert all(lookup[frozenset(u[0]+p[u[1]] for u in split(h))]==w for p in maps for h,w in zip(hands,weights))
    ids={}; arr=[]
    for h in hands:arr.append(ids.setdefault(orbit(h,maps),len(ids)))
    return np.array(arr)
def equity(cfg):
    ip,oop=cfg['ip'],cfg['oop']
    hands=ip+oop
    n=len(ip)
    allc={c:eval7.Card(c) for c in DECK}
    h7=[[allc[c] for c in cfg['board']+list(split(h))] for h in hands]
    allowed=np.array([[c not in split(h) for h in hands] for c in DECK])
    both=np.array([[not set(split(h))&set(split(u)) for u in oop] for h in ip])
    wins=np.zeros((len(ip),len(oop)),np.int16)
    counts=wins.copy()
    for i,j in itertools.combinations([a for a,c in enumerate(DECK) if c not in cfg['board']],2):
        ok=allowed[i]&allowed[j]
        extra=[allc[DECK[i]],allc[DECK[j]]]
        ranks=np.array([eval7.evaluate(h+extra) if valid else 0 for h,valid in zip(h7,ok)],np.int32)
        legal=ok[:n,None]&ok[None,n:]
        counts+=legal
        wins+=np.where(legal,np.sign(ranks[:n,None]-ranks[None,n:]),0).astype(np.int16)
    assert (counts[both]==990).all()
    return np.where(both,(wins.astype(float)+990)/1980,-1)
def actions(cfg):
    P,S=cfg['pot'],cfg['stack']
    nodes={}
    def rec(k,s,z,num,hist):
        due=max(z)-z[s]
        moves=['c'] if due else ['x']
        if num<4:
            for pct in (cfg['raise'] if due else cfg['sizes'][0]):
                val=min(S-z[s],due+int((P+2*max(z))*float(np.float32(pct))/100+.5))
                a=('r' if due else 'b')+str(val)
                if val>due and a not in moves:moves.append(a)
        if due:moves.append('f')
        nodes[k]=(s,z,moves,hist)
        for j,m in enumerate(moves):
            if m in ('f','c') or (m=='x' and s==0):continue
            zz=list(z)
            if m!='x':zz[s]+=int(m[1:])
            rec(k+str(j),1-s,zz,num+int(m!='x'),hist+[m])
    rec('t',1,[0,0],0,[])
    return nodes
class Flop:
    def __init__(self,key):
        c=self.c=GAMES[key]
        where=ROOT/'out'/key
        where.mkdir(exist_ok=True,parents=True)
        self.where=where
        path=where/'equity.npy'
        if not path.exists():np.save(path,equity(c))
        eq=self.eq=np.load(path)
        self.P,self.S=c['pot'],c['stack']
        self.H=(c['ip'],c['oop'])
        self.n=tuple(map(len,self.H))
        self.weights=np.array(c['wip'])[:,None]*np.array(c['woop'])[None,:]*(eq>=0)
        self.W=self.weights/self.weights.sum()
        self.sign=np.where(eq>=0,2*eq-1,0.)
        self.menu=actions(c)
        ia,ib=self.ids=[np.arange(n) for n in self.n] if key=="M40C" else [find_orbits(h,c['board'],c['w'+seat]) for h,seat in zip(self.H,['ip','oop'])]
        self.m=(max(ia).item()+1,max(ib).item()+1)
        ma,mb=self.m
        def lump(x):return np.bincount((ia[:,None]*mb+ib[None,:]).ravel(),x.ravel(),minlength=ma*mb).reshape(ma,mb)
        self.w=lump(self.W)
        self.u=lump(self.W*self.sign)
        # Conditional deal probabilities and payoffs against any orbit-symmetric strategy agree.
        for X in (self.W,self.W*self.sign):
            for s,M in enumerate((X,X.T)):
                opposite=self.ids[1-s]
                for h in range(self.m[s]):
                    ix=np.flatnonzero(self.ids[s]==h)
                    rows=np.array([np.bincount(opposite,r,minlength=self.m[1-s]) for r in M[ix]])
                    assert np.max(abs(rows-rows[0]))<1e-12
    def expand(self,p):
        return {k:p[k][self.ids[s]][None,:,:] for k,(s,z,m,h) in self.menu.items()}
    def summary(self):
        return dict(key=self.c['id'],n=self.n,orbits=self.m,pairs=int((self.W>0).sum()),pairedOrbits=int((self.w>0).sum()),nodes=len(self.menu),infosets=sum(self.n[s] for s,_,_,_ in self.menu.values()),mass=self.weights.sum())
if __name__=='__main__':
    for key in GAMES:
        g=Flop(key)
        print(g.summary(), flush=True)
