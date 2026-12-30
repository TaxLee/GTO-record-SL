"""Evaluate one profile at a time to keep peak memory independent of timeline length."""
from audit16 import *
def evaluate(g,path,prefix,full=False):
    before=time.monotonic()
    keep={}
    dst=prefix if full else None
    if full:dst.mkdir(exist_ok=True)
    v=g.load(path)
    result=sweep(g,v,keep,dst)
    np.savez(str(prefix)+'.npz',**keep)
    prefix.with_suffix('.json').write_text(json.dumps(result,indent=2))
    print(prefix.name,round(time.monotonic()-before,2),result,flush=True)
def build(a):
    a.work.mkdir(exist_ok=True,parents=True)
    g=init(a.work/'sum16.so')
    for n in a.steps:
        p=a.work/(a.engine+str(n))
        profile=a.input/(a.engine+str(n)+'.npz')
        if p.with_suffix('.json').exists() and (not a.full or (p/'t.npy').is_file()):continue
        if a.wait:
            while not profile.is_file():time.sleep(2)
        evaluate(g,profile,p,a.full)
if __name__=='__main__':
    ap=argparse.ArgumentParser()
    ap.add_argument('work',type=Path)
    ap.add_argument('engine',choices=['dcfr_','os'])
    ap.add_argument('input',type=Path)
    ap.add_argument('steps',type=int,nargs='+')
    ap.add_argument('--wait',action='store_true')
    ap.add_argument('--full',action='store_true')
    build(ap.parse_args())
