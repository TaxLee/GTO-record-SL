"""Use the exact M40 range on the corresponding closed flop for a paired control."""
import argparse
from pathlib import Path
import json
from sample import sample
from run_native import run

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--solver',type=Path,required=True)
    p.add_argument('--resources',type=Path)
    p.add_argument('--out',type=Path,default=Path('out'))
    a=p.parse_args()
    g=sample()
    g.update(id='M40C',sizes=[[33.333333,75]],steps=[200,400,800])
    g['raise']=[100]
    key=a.out/g['id']
    key.mkdir(exist_ok=True,parents=True)
    (key/'case.json').write_text(json.dumps(g,ensure_ascii=False,indent=2))
    run(g,a.solver,a.resources or a.solver.parent/'resources',a.out,True)
