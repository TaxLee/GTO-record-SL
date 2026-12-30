"""Weighted multistreet stress test. Condition full HJ vs BB 3-bet priors on explicitly named holdings."""
from make_ranges import ranges
from pathlib import Path
import sys,json
HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parent/'wide'))
from layout import Layout
def sample():
    c=dict(id='M40',ip=['TsTc','AhTh','AcQc','9s8s','JsJd'],oop=['AsAh','KcQc','AdKd','QsQh','Ac5c'],board=['Td','7c','2c'],pot=90,stack=116,steps=[200,400,800],sizes=[[33.333333,75],[66.666667],[100]],scenario='HJ:BB:40:3bet:Td7c2c',seats=['HJ','BB'])
    c['raise']=[100,100,100]
    for name,wt in zip(('ip','oop'),ranges('HJ','BB',40,'3bet',c['board'])):
        c['w'+name]=[wt[h] for h in c[name]]
    return c
def command(c):
    cfg=Layout(c).config(max(c['steps'])).split('set_dump_rounds')[0]
    for name in ('ip','oop'):
        cfg=cfg.replace(','.join(c[name]),','.join(h+':'+str(w) for h,w in zip(c[name],c['w'+name])))
    return cfg
if __name__=='__main__':
    print(command(sample()),end='')
