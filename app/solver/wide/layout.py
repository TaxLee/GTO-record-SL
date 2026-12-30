"""Deterministic public action menu, card-removal-aware payoffs and exact public classes."""
import json
import math
import itertools
from pathlib import Path
from collections import Counter
from functools import lru_cache
import numpy as np
from treys import Card, Evaluator

DECK=[r+s for r in 'AKQJT98765432' for s in 'shcd']
SCENARIOS={m['id']:m for m in json.loads(Path(__file__).with_name('scenarios.json').read_text(encoding='utf8'))}
def cards(hand):
    assert len(hand)==4
    return frozenset((hand[:2],hand[2:]))

class Layout:
    def __init__(self,scenario):
        self.cfg=scenario
        self.H=(scenario['ip'],scenario['oop'])
        self.n=tuple(map(len,self.H))
        self.P,self.S=scenario['pot'],scenario['stack']
        self.B=scenario['board'];self.L=5-len(self.B)
        assert 0<=self.L<=2 and self.P%2==0 and self.S>0
        assert set(self.B)<=set(DECK) and len(set(self.B))==len(self.B)
        assert len(scenario['sizes'])==len(scenario['raise'])==self.L+1
        for hands in self.H:
            assert len(set(map(cards,hands)))==len(hands)
            for h in hands:assert len(cards(h))==2 and not cards(h)&set(self.B) and cards(h)<=set(DECK)
        self.pairs=[(i,j) for i,a in enumerate(self.H[0]) for j,b in enumerate(self.H[1]) if not cards(a)&cards(b)]
        assert all(len(set(p[s] for p in self.pairs))==self.n[s] for s in [0,1])
        self.menu={}
        def rec(k,s,d,z,raises,hist):
            mx=max(z); due=mx-z[s]
            menu=['c'] if due else ['x']
            if raises<4:
                for pct in ([scenario['raise'][d]] if due else scenario['sizes'][d]):
                    n=min(self.S-z[s],due+math.floor((self.P+2*mx)*float(np.float32(pct))/100+0.5))
                    a=('r' if due else 'b')+str(n)
                    if n>due and a not in menu:menu.append(a)
            if due:menu.append('f')
            self.menu[k]=(s,d,z,menu,hist)
            for i,a in enumerate(menu):
                if a=='f':continue
                if a=='c' or (a=='x' and s==0):
                    if d<self.L and mx<self.S:rec(k+str(i),1,d+1,(mx,mx),0,hist+[a])
                else:
                    w=list(z)
                    if a!='x':w[s]+=int(a[1:])
                    rec(k+str(i),1-s,d,tuple(w),raises+int(a!='x'),hist+[a])
        rec('t',1,0,(0,0),0,[])
        self.ways=[math.perm(48-len(self.B),d) for d in range(self.L+1)]
        self.w,self.ok=self.pay()
        self.public=[a.any(axis=(1,2)) for a in self.ok]
        self.active=[[a.any(axis=2-s) for s in range(2)] for a in self.ok]
    def pay(self):
        ev=Evaluator()
        @lru_cache(maxsize=None)
        def rank(h,extra):
            return ev.evaluate([Card.new(c) for c in cards(h)],[Card.new(c) for c in self.B+list(extra)])
        raw=np.full((52**self.L,*self.n),9,np.int8)
        for i,extra in enumerate(itertools.product(DECK,repeat=self.L)):
            if len(set(extra))<self.L or set(extra)&set(self.B):continue
            values=[np.array([rank(h,tuple(sorted(extra))) if not set(extra)&cards(h) else -1 for h in hands]) for hands in self.H]
            for a,b in self.pairs:
                if min(values[0][a],values[1][b])>=0:raw[i,a,b]=np.sign(values[1][b]-values[0][a])
        w=[None]*self.L+[np.where(raw==9,0,raw).astype(float)]
        ok=[None]*self.L+[raw!=9]
        for d in reversed(range(self.L)):
            n=48-len(self.B)-d
            count=ok[d+1].reshape(52**d,52,*self.n).sum(axis=1)
            assert np.all((count==0)|(count==n))
            ok[d]=count>0
            w[d]=w[d+1].reshape(52**d,52,*self.n).sum(1)/n
        assert all(ok[d].sum()==len(self.pairs)*self.ways[d] for d in range(self.L+1))
        return w,ok
    def board(self,i,d):
        return self.B+[DECK[i//52**j%52] for j in reversed(range(d))]
    def infos(self):
        return int(sum(self.active[d][s].sum() for s,d,_,_,_ in self.menu.values()))
    def classes(self,merge=False):
        # A public signal can be grouped only when all private deals, not
        # just a single player's hand, have identical outcome and legality.
        ids=[np.full(size,-1,np.int32) for size in [52**i for i in range(self.L+1)]]
        ids[0][0]=0
        if self.L==2:
            code=[np.where(ok,w,9).astype(np.int8).tobytes() for ok,w in zip(self.ok[2],self.w[2])]
            turn={}
            for i in np.flatnonzero(self.public[1]):
                sig=tuple(sorted(Counter(code[i*52:(i+1)*52]).items())) if merge else i
                ids[1][i]=turn.setdefault(sig,len(turn))
        if self.L:
            river={}
            for i in np.flatnonzero(self.public[-1]):
                code=np.where(self.ok[-1][i],self.w[-1][i],9).astype(np.int8).tobytes()
                sig=(ids[-2][i//52],code) if merge else i
                ids[-1][i]=river.setdefault(sig,len(river))
        children={}
        for d in range(self.L):
            for i in np.flatnonzero(self.public[d]):
                for a,b in self.pairs:
                    if not self.ok[d][i,a,b]:continue
                    ctr=Counter(int(ids[d+1][i*52+j]) for j in np.flatnonzero(self.ok[d+1][i*52:(i+1)*52,a,b]))
                    seq=tuple(sorted(ctr.items()))
                    assert sum(ctr.values())==48-len(self.B)-d
                    assert children.setdefault((d,ids[d][i],a,b),seq)==seq
        representative=[]
        for ix in ids:
            grp={}
            for i,g in enumerate(ix):
                if g>=0:grp.setdefault(g,i)
            representative.append(grp)
        return ids,children,representative
    def config(self,steps):
        lines=['set_pot '+str(self.P),'set_effective_stack '+str(self.S),'set_board '+','.join(self.B)]
        lines+=['set_range_'+s+' '+','.join(self.H[i]) for i,s in enumerate(['ip','oop'])]
        for d,street in enumerate(['flop','turn','river'][2-self.L:]):
            for pos in ['ip','oop']:
                lines.append('set_bet_sizes '+pos+','+street+',bet,'+','.join(map(str,self.cfg['sizes'][d])))
                lines.append('set_bet_sizes '+pos+','+street+',raise,'+str(self.cfg['raise'][d]))
                if d and pos=='oop':lines.append('set_bet_sizes oop,'+street+',donk,'+','.join(map(str,self.cfg['sizes'][d])))
        return '\n'.join(lines+['set_allin_threshold 1000','build_tree','set_thread_num 2','set_accuracy -1','set_max_iteration '+str(steps),'set_print_interval '+str(steps-1),'set_use_isomorphism 0','start_solve','set_dump_rounds '+str(self.L+1),'dump_result result.json'])+'\n'
if __name__=='__main__':
    for key,c in SCENARIOS.items():
        g=Layout(c);ids,ch,reps=g.classes(g.L==2)
        print(key,len(g.pairs),g.infos(),[len(x) for x in reps],len(g.menu),[int(sum(g.ok[d][list(reps[d].values())].sum() for _,x,_,_,_ in g.menu.values() if d==x)) for d in range(g.L+1)])
