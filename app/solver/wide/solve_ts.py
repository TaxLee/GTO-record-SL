"""Run the exact Pocket 1.4 console binary in isolated directories."""
from layout import *
import argparse, subprocess, time
def solve(solver,resources,key,g,n):
    folder=Path('out')/key/('ts'+str(n))
    folder.mkdir(parents=True,exist_ok=True)
    (folder/'cmd.txt').write_text(g.config(n))
    start=time.monotonic()
    with (folder/'console.log').open('wb') as f:
        subprocess.run([str(solver.resolve()),'-i','cmd.txt','-r',str(resources.resolve())],cwd=folder,stdout=f,stderr=subprocess.STDOUT,check=True)
    assert 'Pocket 1.4' in (folder/'console.log').read_text(errors='ignore')
    print(key,'TS',n,round(time.monotonic()-start,2),flush=True)
if __name__=='__main__':
    a=argparse.ArgumentParser()
    a.add_argument('solver',type=Path)
    a.add_argument('--resources',type=Path)
    a.add_argument('--keys',nargs='+',default=list(SCENARIOS))
    a.add_argument('--steps',nargs='+',type=int)
    args=a.parse_args()
    for key in args.keys:
        g=Layout(SCENARIOS[key])
        for step in args.steps or g.cfg['steps']:solve(args.solver,args.resources or args.solver.parent/'resources',key,g,step)
