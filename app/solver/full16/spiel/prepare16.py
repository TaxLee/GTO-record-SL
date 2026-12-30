"""Build a deterministic public-tree tape for two-player U40 CFR+.
Only integer card permutations preserving board, both complete ranges and weights are quotient operations.
"""
from paths16 import *
from layout import *
import eval7,struct,argparse

def cfg(small=False):
    x=next(x for x in json.loads((PRIOR/'cases.json').read_text()) if x['id']=='U40')
    x['sizes']=[[33.333333,66.666667],[66.666667],[100]]
    x['raise']=[60,100,100];x['steps']=[50,100,200,400,800,1600]
    if small:
        for side,hh in [('ip',['AsKs','JsTs','Ks9s']),('oop',['AsTs','As5s','9s7s','Ks4s'])]:
            r=dict(zip(x[side],x['w'+side]))
            x[side]=hh;x['w'+side]=[r[h] for h in hh]
    return x
class Game(Layout):
    def pay(self):return None,[]
def prep(folder,small=False):
    folder=Path(folder);folder.mkdir(exist_ok=True,parents=True)
    g=Game(cfg(small)); K=list(g.menu)
    ids=np.arange(52);B=set(map(DECK.index,g.B));n0,n1=g.n
    H=[np.array([[DECK.index(h[:2]),DECK.index(h[2:])] for h in side],np.int32) for side in g.H]
    weights=[np.array(g.cfg[k],'<f8') for k in ['wip','woop']]
    perms=np.array([[4*(i//4)+(0,*p)[i%4] for i in range(52)] for p in itertools.permutations((1,2,3))],np.int32)
    hp=[]
    for s in (0,1):
        z={tuple(sorted(h)):i for i,h in enumerate(H[s])}
        h=np.array([[z[tuple(sorted(p[x]))] for x in H[s]] for p in perms],np.int32)
        assert np.all(weights[s][h]==weights[s]) and np.all(h[0]==np.arange(g.n[s]))
        hp.append(h)
    boards=[(),*[(i,) for i in range(52) if i not in B and i%4<2]]
    nb=len(boards)
    for i, in list(boards[1:]):
        boards.extend((i,j) for j in range(52) if j not in B and j!=i and j%4<=1+(i%4))
    dct={b:i for i,b in enumerate(boards)}
    def rep(b):
        return next((dct[y],idx) for idx,p in enumerate(perms) if (y:=tuple(p[u] for u in b)) in dct)
    children=[]
    for b in boards[:nb]:
        z={}
        for j in ids:
            if j in B or j in b:continue
            node,m=rep(b+(j,))
            assert boards[node][:-1]==b
            z.setdefault(node,[]).append(m)
        children.append(z)
    print('boards',len(boards),nb,len(K),g.n,len(g.pairs),flush=True)
    roots=[0,1,nb];widths=[1,nb-1,len(boards)-nb]
    maps={}
    for d in range(3):
        terms=[(-1,0) if len(set(x))<len(x) or set(x)&B else rep(x) for x in itertools.product(ids,repeat=d)]
        i,p=np.array(terms,dtype=np.int32).T
        maps['id'+str(d)]=np.where(i>=0,i-roots[d],-1)
        maps['perm'+str(d)]=p
    ev=[eval7.Card(c) for c in DECK]
    ranks=[];valid=[]
    pair_ok=np.zeros((n0,n1),bool)
    for i,j in g.pairs:pair_ok[i,j]=True
    for b in boards:
        base=[ev[c] for c in [*sorted(B),*b]]
        h=[np.array([0 if i in b or j in b else (eval7.evaluate(base+[ev[i],ev[j]]) if len(b)==2 else 1) for i,j in x],np.int32) for x in H]
        ranks.append(h)
        legal=pair_ok & (h[0][:,None]>0) & (h[1][None,:]>0)
        valid.append((legal.any(1),legal.any(0)))
    # A coalesced terminal runout integrates exactly 44 or 45x44 legal observations per fixed private pair.
    integrals=[np.zeros((n0,n1),np.int32) for _ in range(nb)]
    totals=[z.copy() for z in integrals]
    for i in reversed(range(nb)):
        for j,group in children[i].items():
            if i:
                l,r=ranks[j]
                m=pair_ok & (l[:,None]>0) & (r[None,:]>0)
                a=np.sign(l[:,None]-r[None,:])*m
            else:
                m=totals[j];a=integrals[j]
            for p in group:
                ix=np.ix_(hp[0][p],hp[1][p])
                integrals[i]+=a[ix];totals[i]+=m[ix]
        assert np.array_equal(totals[i],(44 if i else 1980)*(pair_ok & (ranks[i][0][:,None]>0)&(ranks[i][1][None,:]>0)))
    for s in (0,1):
        maps['hand'+str(s)]=hp[s]
        for d,start in enumerate(roots):
            maps[f'valid{s}{d}']=np.stack([v[s] for v in valid[start:start+widths[d]]])
    np.savez(folder/'map.npz',**maps)
    with (folder/'public.bin').open('wb') as f:
        def ints(*args): f.write(np.array(args,dtype='<i4').tobytes())
        ints(n0,n1,nb,len(boards),len(K))
        for s in [0,1]:
            f.write(H[s].tobytes());f.write(weights[s].tobytes());f.write(hp[s].tobytes())
        for k in K:
            s,d,z,menu,hist=g.menu[k]
            ch=[K.index(k+str(i)) if k+str(i) in K else (-1 if a=='f' else -2) for i,a in enumerate(menu)]
            assert len(ch)<=3
            ints(s,d,len(menu),g.P//2+max(z),g.P//2+z[s],*ch,*([0]*(3-len(menu))))
        for i,b in enumerate(boards):
            for s in (0,1):f.write(ranks[i][s].tobytes())
            stab=[j for j,p in enumerate(perms) if all(p[c]==c for c in b)]
            ints(len(stab),*stab)
            if i<nb:
                ints(len(children[i]))
                for j,v in children[i].items():ints(j,len(v),*v)
                f.write((integrals[i]/(44 if i else 1980)).astype('<f8').tobytes())
    report=dict(shape=g.n,classes=widths,pairs=len(g.pairs),keys=K,steps=g.cfg['steps'],public=list(g.menu.values()))
    (folder/'meta.json').write_text(json.dumps(report,indent=2))
    print(widths,len(K),g.n,flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--small',action='store_true')
    a=p.parse_args();prep('check' if a.small else 'cache',a.small)
