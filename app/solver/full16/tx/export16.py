from pathlib import Path
import json, numpy as np, argparse, time
M=json.loads(Path('cache/menu.json').read_text())
ACTIVE=np.load('cache/active.npy')
def shape(x):
    return 52**x['d'],(138,272)[x['s']],x['n']
def active(x):
    s,d=x['s'],x['d']
    return ACTIVE[[0,1,53][d]:[1,53,2757][d],[0,138][s]:[138,410][s]]
def split(f):
    size=sum(np.prod(shape(x)) for x in M)
    assert f.stat().st_size==size*4
    buf=np.memmap(f,dtype='<f4',mode='r')
    pos=0
    for x in M:
        n=np.prod(shape(x))
        yield x,buf[pos:pos+n].reshape(shape(x))
        pos+=n

def compare(n):
    src=Path(f'ref/native{n}.bin')
    rows=Path(f'{src}.txt').read_text().splitlines()
    assert len(rows)==len(M)
    count=0;highest=0;diffs={}
    for (x,z),(_,a),row in zip(split(src),split(Path(f'cache/step{n}.bin')),rows):
        words=row.split()
        assert words[0]==x['k'] and [int(i) for i in words[1:5]]==[x['s'],x['d'],shape(x)[1],x['n']]
        actual=' '.join(words[5:]).replace('.000000','')
        m=dict(c='CALL',x='CHECK',f='FOLD',b='BET ',r='RAISE ')
        assert actual==' '.join(m[t[0]]+t[1:] for t in x['a'])
        ACT=active(x)
        assert np.isfinite(a[ACT]).all() and np.isfinite(z[ACT]).all()
        d=np.abs(z-a);d[~ACT]=0.
        assert (np.abs(z.sum(2)[ACT]-1)<1e-6).all()
        if d.max():
            i,j,k=np.unravel_index(d.argmax(),d.shape)
            diffs[x['k']]=dict(count=int(np.count_nonzero(d)),max=float(d.max()),at=[int(i),int(j),int(k)],native=z[i,j].tolist(),replay=a[i,j].tolist())
        highest=max(highest,float(d.max()))
        count+=int(ACT.sum())*shape(x)[2]
    print('native',n,count,highest,'different paths',len(diffs),flush=True)
    Path(f'ref/check{n}.json').write_text(json.dumps(dict(n=n,probabilities=count,maxAbs=highest,differences=diffs),indent=2))
    return highest
def export(n,compress=False):
    v={}
    for x,raw in split(Path(f'cache/step{n}.bin')):
        p=raw.astype(np.float64)
        ok=active(x)
        p[~ok]=0.
        t=p.sum(2)
        assert np.all((p>=0)&(p<=1)) and np.max(np.abs(t[ok]-1))<2.e-6
        t[~ok]=1.
        p/=t[:,:,None]
        v[x['k']]=p
    dest=Path(f'out/dcfr_{n}.npz')
    dest.parent.mkdir(exist_ok=True)
    (np.savez_compressed if compress else np.savez)(dest.with_suffix('.tmp.npz'),**v)
    dest.with_suffix('.tmp.npz').replace(dest)
    print('exported',n,dest.stat().st_size,flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--compare',nargs='*',type=int,default=[])
    p.add_argument('--export',nargs='*',type=int,default=[])
    p.add_argument('--wait',action='store_true')
    p.add_argument('--compressed',action='store_true')
    a=p.parse_args()
    for n in a.compare:
        if compare(n)!=0: raise SystemExit(f'native/replay mismatch at {n}')
    for n in a.export:
        if a.wait:
            while not Path(f'cache/step{n}.bin').is_file():
                if Path('cache/stop').exists():raise SystemExit
                time.sleep(1)
        export(n,a.compressed)
