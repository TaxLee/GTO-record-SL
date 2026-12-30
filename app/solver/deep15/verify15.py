"""Recompute the training decisions without overwriting the shipped data."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'wide'))
import json, math, tempfile
from build15 import main

def equal(a,b,path=''):
    if isinstance(a,dict):
        assert set(a)==set(b),path
        for k in a:equal(a[k],b[k],path+'/'+k)
    elif isinstance(a,list):
        assert len(a)==len(b),path
        for i,(u,v) in enumerate(zip(a,b)):equal(u,v,path+'/'+str(i))
    elif isinstance(a,float):
        assert abs(a-b)<=1e-9,(path,a,b)
    else:assert a==b,(path,a,b)

if __name__=='__main__':
    here=Path(__file__).resolve().parent
    with tempfile.TemporaryDirectory() as d:
        target=Path(d)
        main([400,800,1600,3200],target,here/'out',here/'out',False)
        from strict15 import refine
        refine(target)
        for name in ('train15.json','screen15.json','admission15.json'):
            equal(json.loads((here/name).read_text()),json.loads((target/name).read_text()))
        print('Rebuilt policies, Q, reaches, frequencies, diagnostics and labels match the stored results.')
