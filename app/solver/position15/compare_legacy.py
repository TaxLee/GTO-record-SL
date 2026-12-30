"""Compare normalized legal action probabilities after native vs. replay."""
from pathlib import Path
import argparse, json
import numpy as np
from score import Layout, SCENARIOS, load, audit

def compare(g,a,b):
    x=load(g,a);y=load(g,b)
    n=sum(int(g.active[d][s].sum())*len(m) for s,d,z,m,h in g.menu.values())
    assert set(x)==set(y)
    delta=max(np.max(np.abs(x[k]-y[k])) for k in x)
    stats=audit(g,x,False)[0]
    return dict(probabilities=n,maxAbs=float(delta),ip=stats['ip'],pct=stats['pct'])
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--native',type=Path,required=True)
    p.add_argument('--reference',type=Path,required=True)
    args=p.parse_args()
    result=compare(Layout(SCENARIOS['flopQ']),args.native,args.reference)
    print(json.dumps(result,indent=2),flush=True)
    assert result['maxAbs']<1e-12
