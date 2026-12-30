"""Exact public history and private hand space for Pocket U40. No card abstraction."""
import sys,json,itertools,os
from pathlib import Path
os.environ['OPENBLAS_NUM_THREADS']='1'
import numpy as np, eval7
HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parent/'wide'))
from layout import Layout, DECK, cards
def config():
    z=next(x for x in json.loads((HERE.parent/'position15/cases.json').read_text()) if x['id']=='U40')
    z.update(id='F40',sizes=[[33.333333,66.666667],[66.666667],[100]],steps=[50,100,200,400,800,1600])
    z['raise']=[60,100,100]
    return z
class Game(Layout):
    def pay(self):return [],[]
    def __init__(self):
        super().__init__(config())
        self.w0=[np.asarray(self.cfg[x])[None,:] for x in ('wip','woop')]
        self.ok0=np.array([[not cards(h)&cards(k) for k in self.H[1]] for h in self.H[0]],float)
        self.mass=float(np.sum(self.ok0*self.w0[0].T*self.w0[1]))
        assert len(self.pairs)==32452 and len(self.menu)==62
        turn=np.array([c not in self.B for c in DECK])
        self.active=[[np.ones((1,n),bool) for n in self.n],[],[]]
        for s,H in enumerate(self.H):
            good=np.array([[c not in cards(h) for h in H] for c in DECK])&turn[:,None]
            self.active[1].append(good)
            self.active[2].append((good[:,None,:]&good[None,:,:]&~np.eye(52,dtype=bool)[:,:,None]).reshape(-1,len(H)))
        self.counts=[int(sum(self.active[d][s].sum() for s,d,*_ in self.menu.values() if d==j)) for j in range(3)]
        self.R=[np.array([[DECK.index(h[:2]),DECK.index(h[2:])] for h in H],np.int32) for H in self.H]
    def prepare(self):
        cd={c:eval7.Card(c) for c in DECK}
        known=[cd[c] for c in self.B]
        hands=[[cd[h[:2]],cd[h[2:]]] for H in self.H for h in H]
        rank=np.zeros((2704,len(hands)),np.int32)
        mask=np.column_stack(self.active[2])
        turn=np.zeros((52,*self.n),np.int16)
        for a,b in itertools.combinations(range(52),2):
            if DECK[a] in self.B or DECK[b] in self.B:continue
            B=known+[cd[DECK[a]],cd[DECK[b]]]
            k=a*52+b
            r=rank[k]
            for j in np.flatnonzero(mask[k]):r[j]=eval7.evaluate(B+hands[j])+1
            rank[b*52+a]=r
            u,v=r[:self.n[0],None],r[None,self.n[0]:]
            z=np.where((u>0)&(v>0)&(self.ok0>0),np.sign(u-v),0)
            turn[a]+=z;turn[b]+=z
        self.payoff=[turn.sum(0,keepdims=True)/1980,turn/44]
        base=np.load(HERE.parent/'position15/out/U40/equity.npy')
        assert np.allclose(self.payoff[0][0],np.where(base<0,0.,2*base-1),rtol=0,atol=1.e-14)
        self.ranks=np.ascontiguousarray(rank)
        self.order=np.ascontiguousarray(np.argsort(rank,axis=1).astype(np.int32))
    def load(self,path):
        with np.load(path) as x:
            assert set(x)==set(self.menu)
            v={}
            for k,(s,d,_,a,_) in self.menu.items():
                p=x[k]
                assert p.shape==(52**d,self.n[s],len(a)) and np.isfinite(p).all() and p.min()>=0
                p=p.astype(float)
                sm=p.sum(2)
                active=self.active[d][s]
                assert abs(sm[active]-1).max()<1e-5,(k,sm[active].min(),sm[active].max())
                p[~active]=0.
                p/=np.where(active,sm,1)[:,:,None]
                v[k]=p
        return v
if __name__=='__main__':
    g=Game();g.prepare()
    print(g.mass,g.n,g.infos(),g.counts)
