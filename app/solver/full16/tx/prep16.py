"""Generate replay input with independently ranked legal board/hand pairs."""
from setup16 import *
import eval7,struct

def prep():
    native=[r+s for r in '23456789TJQKA' for s in 'cdhs']
    keys=list(g.menu)
    ids={h:i for i,h in enumerate(DECK)}
    allc={c: eval7.Card(c) for c in DECK}
    hands=g.H[0]+g.H[1]
    known=[cards(h) for h in hands]
    combos=[[allc[x] for x in hold] for hold in known]
    data=[]
    Path('cache').mkdir(exist_ok=True)
    with open('cache/input.bin','wb')as f:
        def wr(*v):f.write(struct.pack('<'+'i'*len(v),*v))
        wr(len(keys))
        for k in keys:
            s,d,z,a,hist=g.menu[k]
            children=[keys.index(k+str(i)) if k+str(i) in keys else -1 if act=='f' else -2 for i,act in enumerate(a)]
            wr(s,d,len(a),g.P//2+max(z),g.P//2+z[s],*children,*([0]*(3-len(a))))
            data.append(dict(k=k,s=s,d=d,n=len(a),a=a))
        for h in hands:wr(ids[h[:2]],ids[h[2:]])
        wr(*[ids[c] for c in native])
        for tag in ['wip','woop']:f.write(np.asarray(c[tag],dtype='<f4').tobytes())
        ranks=np.zeros((2757,len(hands)),dtype=np.int32)
        ranks[0]=1
        for a in range(52):
            if DECK[a] in g.B:continue
            ranks[a+1]=[int(DECK[a] not in h) for h in known]
            for b in range(a):
                if DECK[b] in g.B:continue
                board=[allc[u] for u in g.B+[DECK[a],DECK[b]]]
                ranks[53+a*52+b]=ranks[53+b*52+a]=[0 if DECK[a] in h or DECK[b] in h else 10**9-eval7.evaluate(board+co) for h,co in zip(known,combos)]
        f.write(ranks.tobytes())
        np.save('cache/active.npy',ranks>0)
    Path('cache/menu.json').write_text(json.dumps(data))
    print('Prepared',len(data),'action paths',sum(int((ranks[[0,1,53][d]:[1,53,2757][d],[0,138][s]:[138,410][s]]>0).sum())*len(a) for s,d,z,a,h in g.menu.values()))
if __name__=='__main__':prep()
