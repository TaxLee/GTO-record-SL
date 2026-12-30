"""Exact, weighted 6-max UTG vs BB 3-bet pot. Two depths, unchanged v1.6 menu."""
from pathlib import Path
import sys, json
ROOT=Path(__file__).resolve().parent
sys.path[:0]=[str(ROOT.parent/'position15'),str(ROOT.parent/'wide'),str(ROOT.parent/'full16/spiel')]
from make_ranges import ranges
import prepare16
from layout import Layout,DECK,cards
class Game(Layout):
 def pay(self):return None,[]
def config(depth,prior=None,small=False):
    board=['Qs','8s','6s']
    prior=prior or depth
    c=dict(id=('D'+str(depth) if depth==prior else f'C{depth}_{prior}'),scenario=f'UTG:BB:{prior}:3bet:Qs8s6s',pot=90,stack=4*(depth-11),seats=['UTG','BB'],depth=depth,prior=prior,board=board,sizes=[[33.333333,66.666667],[66.666667],[100]],steps=[100,200,400,800])
    c['raise']=[60,100,100]
    for key,v,subset in zip(('ip','oop'),ranges('UTG','BB',prior,'3bet',board),(['AsKs','JsTs','Ks9s'],['AsTs','As5s','9s7s','Ks4s'])):
        c[key]=subset if small else list(v)
        c['w'+key]=[v[h] for h in c[key]]
    return c
def run(folder,c):
    folder=Path(folder);folder.mkdir(exist_ok=True,parents=True)
    (folder/'case.json').write_text(json.dumps(c,separators=(',',':')))
    prepare16.cfg=lambda small:c
    prepare16.prep(folder)
if __name__=='__main__':
    base=Path(sys.argv[1])
    for name in sys.argv[2:]:
        small=name.startswith('small')
        d,*prior=map(int,name.removeprefix('small').split('_'))
        run(base/name,config(d,*prior,small=small))
