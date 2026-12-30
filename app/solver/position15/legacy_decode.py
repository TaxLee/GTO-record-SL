"""Decode the native three-street snapshots using the previously audited 1.4 layout."""
from score import Layout, SCENARIOS, decode, audit, np, Path, json
import time,argparse
def decoded(n):
    path=Path('legacy')
    f=path/f'step{n}.json'
    while not f.exists(): time.sleep(3)
    g=Layout(SCENARIOS['flopQ'])
    a=decode(g,f)
    tmp=path/f'tmp_{n}.npz'
    np.savez_compressed(tmp,**a)
    tmp.replace(path/f'dcfr_{n}.npz')
    m=audit(g,a,False)[0]
    (path/f'audit{n}.json').write_text(json.dumps(m,indent=2))
    print(n,m['ip'],m['pct'],flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('checkpoints',type=int,nargs='*',default=[400,800])
    for n in p.parse_args().checkpoints:decoded(n)
