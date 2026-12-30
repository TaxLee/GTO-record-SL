"""Precision control: replay16 on the small deep-stack trees with original binary32 arithmetic."""
from native17 import *
T=SOLVER/'full16'/'tx'
def compile_replay(folder):
    code=(T/'replay16.cpp').read_text()
    # Menu lengths differ by stack. Layouts, chance order, utilities, accumulation
    # and the unmerged binary32 DCFR algorithm stay as written in v1.6.
    code=code.replace('138','3').replace('272','4').replace('410','7').replace('n==62','n==198||n==322')
    new=folder/'replay_small.cpp'
    new.write_text(code)
    exe=folder/'replay_small'
    subprocess.run(['g++','-O3','-march=native','-ffp-contract=off','-fopenmp','-std=c++17',str(new),'-o',str(exe)],check=True)
    return exe
def run(exe,base):
    c=json.loads((base/'case.json').read_text())
    g=Game(c)
    assert g.n==(3,4) and len(g.menu) in (198,322)
    (base/'setup16.py').write_text('from layout import *\nc=json.loads(Path("case.json").read_text())\nclass Small(Layout):\n    def pay(self):return [],[]\ng=Small(c)\n')
    (base/'prep_small.py').write_text((T/'prep16.py').read_text().replace('138','3').replace('410','7'))
    env={**os.environ,'OMP_NUM_THREADS':'1','PYTHONPATH':str(SOLVER/'wide')+os.pathsep+os.environ.get('PYTHONPATH','')}
    subprocess.run([sys.executable,'prep_small.py'],cwd=base,env=env,check=True)
    subprocess.run([str(exe),'cache/input.bin','cache/step',*map(str,STEPS)],cwd=base,env=env,check=True)
    marks=legal(g)
    out=[]
    for n in STEPS:
        f=base/'cache'/f'step{n}.bin'
        count=nonzero=0;max_abs=0.
        with f.open('rb') as src:
            for k,z in native(base,n,g):
                p=np.fromfile(src,dtype='<f4',count=z.size).reshape(z.shape)
                s,d,*_=g.menu[k]
                dif=abs(z-p)[marks[s,d]]
                count+=dif.size;nonzero+=int(np.count_nonzero(dif));max_abs=max(max_abs,float(dif.max()))
            assert not src.read(1)
        out.append(dict(n=n,count=count,nonzero=nonzero,maxAbs=max_abs,replaySha256=digest(f),nativeSha256=digest(base/f'native{n}.bin')))
        print(base.name,n,count,nonzero,max_abs,flush=True)
    (base/'replay_float.json').write_text(json.dumps(out,indent=2)+'\n')
if __name__=='__main__':
    target=Path(sys.argv[1]).resolve()
    exe=compile_replay(target)
    for d in [100,200]:run(exe,target/f'small{d}')
