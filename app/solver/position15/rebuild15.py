"""Read-only proof run from shipped average policies. Output pinned to the Pocket 1.5 deck."""
import os, sys, subprocess, tempfile, argparse, json, hashlib, shutil
from pathlib import Path
os.environ['OPENBLAS_NUM_THREADS']=os.environ['OMP_NUM_THREADS']='1'
here=Path(__file__).resolve().parent
src=here.parents[1]/'src'
deep=here.parent/'deep15'
def read(path):
    return json.loads(path.read_text(encoding='utf-8'))
def check(x,y,path=''):
    if isinstance(x,dict):
        assert set(x)==set(y),path
        for k in x: check(x[k],y[k],path+'/'+k)
    elif isinstance(x,list):
        assert len(x)==len(y),path
        for i,(a,b) in enumerate(zip(x,y)): check(a,b,path+'/'+str(i))
    elif isinstance(x,float):
        assert abs(x-y)<1.e-8,(path,x,y)
    else: assert x==y,(path,x,y)
def run(*args):
    subprocess.run([sys.executable,'-u',*args],cwd=here,check=True)
def main():
    if not __debug__:raise RuntimeError('Do not run verification with python -O')
    ap=argparse.ArgumentParser()
    ap.add_argument('--equity',action='store_true',help='also recompute every runout using eval7')
    ap.add_argument('--keep',type=Path,help='new directory to retain all unfiltered candidate rows')
    a=ap.parse_args()
    from make_ranges import generate
    from cases import SPEC,scenario
    from weighted_flop import GAMES,Flop,equity,np
    check(read(src/'preflop15.json'),json.loads(json.dumps(generate())))
    check(read(here/'cases.json'),[scenario(*s) for s in SPEC])
    eq=read(here/'equity-check.json')
    for key in GAMES:
        g=Flop(key)
        tag=eq[key]
        assert g.summary()['pairs']==tag['pairs'] and tag['maxAbs']==0
        assert hashlib.sha256((g.where/'equity.npy').read_bytes()).hexdigest()==tag['eval7']==tag['TexasSolver']
        if a.equity:assert np.array_equal(equity(g.c),g.eq)
    run(deep/'verify15.py')
    with tempfile.TemporaryDirectory() as td:
        temp=Path(td)
        run('audit15.py',temp)
        run('run_sample.py','--out',temp/'M40.json')
        shutil.copyfile(deep/'train15.json',temp/'deepQ.json')
        run('select15.py',temp,temp/'evData15.json')
        check(read(src/'evData15.json'),read(temp/'evData15.json'))
        from results15 import report
        report(temp,temp)
        assert (temp/'admission.csv').read_bytes()==(here/'admission.csv').read_bytes()
        if a.keep:shutil.copytree(temp,a.keep)
    print('Verified priors, snapshots, BR, opponent posteriors, action EVs and the full 1.5 deck.')
if __name__=='__main__':main()
