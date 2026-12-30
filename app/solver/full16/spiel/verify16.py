"""Native pyspiel.CFRPlusSolver regression on the U40 menu with asymmetric blockers."""
from paths16 import *
from prepare16 import cfg,Layout
from expand16 import expand
from weighted_efg import Native
from weighted_score import audit,check
import numpy as np,json,pyspiel
def compare():
 g=Layout(cfg(True));engine=Native(g,merge=True)
 report=dict(version=pyspiel.__version__,hands=g.H,counts=engine.meta,pairs=len(g.pairs),records=[])
 print(report,flush=True)
 solver=pyspiel.CFRPlusSolver(engine.game)
 for i in range(1,101):
  solver.evaluate_and_update_policy()
  if i not in [1,2,3,4,5,10,20,50,100]:continue
  a=engine.expand(solver.tabular_average_policy());check(g,a)
  x=engine.native_value(a)
  r=dict(step=i,native=x)
  for mode in ('guarded','legacy'):
   b=dict(expand('check-'+mode,i));check(g,b)
   err=[]
   for d in range(3):
    diff=np.concatenate([np.abs(v-b[k])[g.active[d][g.menu[k][0]]].reshape(-1) for k,v in a.items() if g.menu[k][1]==d])
    err.append(dict(max=float(diff.max()),mean=float(diff.mean()),n=len(diff),over1e8=int((diff>1.e-8).sum())))
   if mode=='guarded':
    y=engine.native_value(b)
    assert max(e['max'] for e in err)<1.e-9
    assert max(abs(x[k]-y[k]) for k in x)<1.e-9
    source='pyspiel'
   else:
    # Legacy cancellation can make two strategically equivalent boards distinct.
    # Do not force a mixed profile through a quotient with different policies.
    z,_=audit(g,b,False)
    y=dict(ip=z['ip'],nash=z['nash']);source='unmerged audit'
   r[mode]=dict(policyByStreet=err,ev=y,evaluator=source)
   if i==3:r[mode]['AsTs_after_x_b60']=b['t02'][0,0].tolist()
  report['records'].append(r);print(json.dumps(r),flush=True)
 Path('evidence').mkdir(exist_ok=True)
 Path('evidence/native16.json').write_text(json.dumps(report,indent=2,allow_nan=False))
if __name__=='__main__':compare()
