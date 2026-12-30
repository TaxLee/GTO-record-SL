from pathlib import Path
import sys
# Place this directory anywhere below solver/, e.g. solver/full16/tx/.
HERE=Path(__file__).resolve().parent
SOLVER=next(p for p in HERE.parents if (p/'wide/layout.py').is_file() and (p/'position15/cases.json').is_file())
sys.path.insert(0,str(SOLVER/'wide'))
from layout import Layout, DECK, cards, json, np
from collections import Counter
c=next(a for a in json.load(open(SOLVER/'position15/cases.json')) if a['id']=='U40')
c['sizes']=[[33.333333,66.666667],[66.666667],[100]]
c['raise']=[60,100,100];c['steps']=[50,100,200,400,800,1600]
class Cheap(Layout):
    def pay(self):
        return [],[]
g=Cheap(c)
if __name__=='__main__':
    Path('ref').mkdir(exist_ok=True)
    assert g.n==(138,272) and len(g.menu)==62 and len(g.pairs)==32452
    assert g.B==['Qs','8s','6s'] and (g.P,g.S)==(90,116)
    print(Counter(row[1] for row in g.menu.values()),len(g.menu))
    print('infos',sum(52**d*g.n[s] for s,d,*_ in g.menu.values()))
    print('actions',sum(52**d*g.n[s]*len(a) for s,d,z,a,h in g.menu.values()))
    cfg=g.config(4).split('set_dump_rounds')[0]
    for tag in ('ip','oop'):
        cfg=cfg.replace(','.join(c[tag]),','.join(h+':'+str(w) for h,w in zip(c[tag],c['w'+tag])))
    Path('ref/cmd.txt').write_text(cfg)

