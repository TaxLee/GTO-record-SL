"""Prepare a replay tape for the single six-by-six fixed tree, using the old layout and independent Treys ranks."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'wide'))
from layout import *
import struct
from functools import lru_cache
def prep():
    g=Layout(SCENARIOS['flopQ'])
    deck=[r+s for r in '23456789TJQKA' for s in 'cdhs']
    keys=list(g.menu)
    ev=Evaluator()
    @lru_cache(None)
    def strength(i):
        extra=([] if i==0 else [DECK[i-1]] if i<=52 else [DECK[(i-53)//52],DECK[(i-53)%52]])
        board=g.B+extra
        dead=len(set(board))<len(board)
        def rank(h):
            if dead or set(board)&cards(h):return -1
            if len(board)<5:return 1
            return ev.evaluate([Card.new(c) for c in cards(h)],[Card.new(c) for c in board])
        return [[rank(h) for h in hs] for hs in g.H]
    base=[0,1,53]
    with open('cache/ts.bin','wb') as f:
        def wr(*v):f.write(struct.pack('<'+'i'*len(v),*v))
        wr(len(keys))
        save=[]
        for k in keys:
            s,d,z,a,hist=g.menu[k]
            ch=[]
            for j,act in enumerate(a):
                if k+str(j) in keys:ch.append(keys.index(k+str(j)))
                elif act=='f':ch.append(-1)
                else:ch.append(-2)
            wr(s,d,len(a),60+max(z),60+z[s],*ch,*([0]*(3-len(a))))
            save.append(dict(k=k,role=s,d=d,n=len(a)))
        for h in g.H:
            for hand in h:wr(*[deck.index(c) for c in [hand[:2],hand[2:]]])
        wr(*[DECK.index(c) for c in deck])
        for i in range(2757):wr(*strength(i)[0],*strength(i)[1])
    Path('cache/menu.json').write_text(json.dumps(save,indent=2))
    print(len(keys),'public paths',flush=True)
if __name__=='__main__':prep()
