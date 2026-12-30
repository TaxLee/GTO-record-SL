"""Cross-check 3 x 4 exact chance regression against native OpenSpiel CFR+."""
from pathlib import Path
import os,sys,time,json,argparse,resource
import numpy as np, pyspiel
BASE=Path(os.environ.get('POCKET_SOLVER',Path(__file__).resolve().parents[2]))
sys.path[:0]=[str(BASE/'position15'),str(BASE/'wide'),str(BASE/'full16/spiel')]
from weighted_efg import Native
from weighted_score import Layout,audit,check
from expand16 import expand
def run(folder,dest,steps,wait):
    case=json.loads((folder/'case.json').read_text())
    g=Layout(case)
    engine=Native(g,merge=True)
    report=dict(version=pyspiel.__version__,case=case,counts=engine.meta,pairs=len(g.pairs),records=[])
    print(report,flush=True)
    solver=pyspiel.CFRPlusSolver(engine.game)
    for i in range(1,max(steps)+1):
        solver.evaluate_and_update_policy()
        if i not in steps:continue
        a=engine.expand(solver.tabular_average_policy());check(g,a)
        x=engine.native_value(a)
        if wait:
            while not (folder/f'os{i}.bin').exists():time.sleep(1)
        b=dict(expand(folder,i));check(g,b)
        err=[]
        for d in range(3):
            diff=np.concatenate([np.abs(v-b[k])[g.active[d][g.menu[k][0]]].reshape(-1) for k,v in a.items() if g.menu[k][1]==d])
            err.append(dict(max=float(diff.max()),mean=float(diff.mean()),n=len(diff),over1e8=int((diff>1.e-8).sum())))
        try:y=engine.native_value(b);source='pyspiel'
        except AssertionError:
            # If equality of policies between payoff-equivalent boards is numerically broken, never force a quotient.
            z,_=audit(g,b,False)
            y=dict(ip=z['ip'],nash=z['nash']);source='unmerged audit'
        r=dict(step=i,native=x,policyByStreet=err,ev=y,evaluator=source)
        r['passed']=(max(e['max'] for e in err)<1.e-9 and max(abs(x[k]-y[k]) for k in x)<1.e-9)
        report['records'].append(r)
        print(json.dumps(r),flush=True)
        dest.write_text(json.dumps(report,indent=2,allow_nan=False)+'\n')
    print('peak MiB',resource.getrusage(resource.RUSAGE_SELF).ru_maxrss/1024,flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('folder',type=Path);p.add_argument('save',type=Path)
    p.add_argument('steps',type=int,nargs='+')
    p.add_argument('--wait',action='store_true')
    a=p.parse_args();run(a.folder,a.save,a.steps,a.wait)
