"""Optional matched-iteration baseline using the earlier Pocket v1.3 DCFR patch."""
from score import *
import subprocess, time

def baseline(key,solver,resources):
    g=Layout(SCENARIOS[key]); it=g.cfg['steps'][-1]
    path=Path('out')/key
    target=path/('v13_'+str(it))
    if solver:
        target.mkdir(parents=True,exist_ok=True)
        (target/'cmd.txt').write_text(g.config(it))
        with (target/'console.log').open('wb') as log:
            subprocess.run([str(solver.resolve()),'-i','cmd.txt','-r',str(resources.resolve())],cwd=target,
                           stdout=log,stderr=subprocess.STDOUT,check=True)
        assert 'Pocket 1.4' not in (target/'console.log').read_text(errors='ignore')
        old=decode(g,target/'result.json')
        np.savez_compressed(target,**old)
    else:
        old=load(g,target.with_suffix('.npz'))
    new=checkpoint(g,'ts',it)
    record=dict(id=key,step=it,old=audit(g,old,False)[0],new=audit(g,new,False)[0])
    record['relativeNashReduction']=1-record['new']['nash']/record['old']['nash']
    print(key,record['old']['pct'],record['new']['pct'],record['relativeNashReduction'],flush=True)
    return record
if __name__=='__main__':
    a=argparse.ArgumentParser()
    a.add_argument('--solver',type=Path)
    a.add_argument('--resources',type=Path)
    a.add_argument('--keys',nargs='+',default=list(SCENARIOS))
    args=a.parse_args()
    data=[]
    for key in args.keys:
        data.append(baseline(key,args.solver,args.resources or (args.solver.parent/'resources' if args.solver else None)))
        Path('baseline.json').write_text(json.dumps(data,indent=2))
