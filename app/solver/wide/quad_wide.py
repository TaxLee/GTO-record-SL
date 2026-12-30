"""Native pre-update averaging control with t^2 * own reach."""
from score import Layout, SCENARIOS, decode, audit
from pathlib import Path
import argparse, json, subprocess

def run(key, solver):
    g=Layout(SCENARIOS[key])
    it=g.cfg['steps'][-1]
    target=Path('out')/key
    target.mkdir(parents=True,exist_ok=True)
    (target/'cmd.txt').write_text(g.config(it))
    with (target/'console.log').open('wb') as log:
        subprocess.run([str(solver.resolve()),'-i','cmd.txt','-r',str(solver.resolve().parent/'resources')],cwd=target,stdout=log,stderr=subprocess.STDOUT,check=True)
    assert 'Pocket 1.4 | CFR+ | pre-update quadratic own reach' in (target/'console.log').read_text(errors='ignore')
    log=json.loads((target/'tmp_log.txt').read_text().splitlines()[-1])
    assert log['iteration'] == it-1
    profile=decode(g,target/'result.json')
    result=audit(g,profile,False)[0]
    row=dict(id=key,step=it,quadratic=result)
    print(key, it, result['pct'], flush=True)
    (target/'metrics.json').write_text(json.dumps(row,indent=2)+'\n')
    return row

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--solver',type=Path,required=True)
    p.add_argument('--keys',nargs='+',default=['riverA','riverJ','turnK'])
    args=p.parse_args()
    for key in args.keys:run(key,args.solver)
