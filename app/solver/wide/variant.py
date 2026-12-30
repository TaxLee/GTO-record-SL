"""Optional discounted-regret control. The main TS and OS comparison is kept intact."""
from score import *
import subprocess
def variant(key,solver,resources,it=None):
    g=Layout(SCENARIOS[key]); it=it or g.cfg['steps'][-1]
    path=Path('out')/key
    target=path/('dcfr_'+str(it))
    if solver:
        target.mkdir(parents=True,exist_ok=True)
        (target/'cmd.txt').write_text(g.config(it))
        with (target/'console.log').open('wb') as log:
            subprocess.run([str(solver.resolve()),'-i','cmd.txt','-r',str(resources.resolve())],cwd=target,stdout=log,stderr=subprocess.STDOUT,check=True)
        assert 'Pocket 1.4 | DCFR' in (target/'console.log').read_text(errors='ignore')
        v=decode(g,target/'result.json')
        np.savez_compressed(target,**v)
    else:
        v=load(g,target.with_suffix('.npz'))
    result=audit(g,v,False)[0]
    print(key,it,result['pct'],result['ip'],flush=True)
    return dict(id=key,step=it,dcfr=result)
if __name__=='__main__':
    a=argparse.ArgumentParser()
    a.add_argument('--solver',type=Path)
    a.add_argument('--resources',type=Path)
    a.add_argument('--keys',nargs='+',default=list(SCENARIOS))
    a.add_argument('--which',choices=['all','final','early'],default='all')
    args=a.parse_args()
    data=[]
    for key in args.keys:
        steps=SCENARIOS[key]['steps']
        if args.which=='final':steps=steps[-1:]
        if args.which=='early':steps=steps[:-1]
        for it in steps:
            data.append(variant(key,args.solver,args.resources or (args.solver.parent/'resources' if args.solver else None),it))
            Path('variant_'+args.which+'.json').write_text(json.dumps(data,indent=2))
