"""Native TexasSolver legal probability audit for two 3x4 regression trees."""
import resource
import os,sys,json,argparse,hashlib,subprocess
from pathlib import Path
import numpy as np
HERE=Path(__file__).resolve().parent
SOLVER=Path(os.environ.get('POCKET_SOLVER',HERE.parents[1])).resolve()
sys.path[:0]=[str(SOLVER/'full17'),str(SOLVER/'wide'),str(SOLVER/'full16/spiel')]
from prepare17 import Game,DECK,cards,config
STEPS=[1,2,4]
def command(c):
    g=Game(c)
    cfg=g.config(max(STEPS)).split('set_dump_rounds')[0].replace('set_thread_num 2','set_thread_num 1')
    for key in ('ip','oop'):
        cfg=cfg.replace(','.join(c[key]),','.join(h+':'+str(w) for h,w in zip(c[key],c['w'+key])))
    return cfg
def run_native(base,engine,metadata=False):
    c=json.loads((base/'case.json').read_text())
    assert c==config(c['depth'],prior=c['prior'],small=not metadata)
    env={**os.environ,'POCKET_SNAPSHOTS':' '.join(map(str,STEPS)),'OMP_NUM_THREADS':'1','POCKET_AUDIT_RANGES':'1'}
    env.pop('POCKET_RUNOUT',None)
    env.pop('POCKET_AUDIT_ONLY',None)
    if metadata:env['POCKET_AUDIT_ONLY']='1'
    (base/'cmd.txt').write_text(command(c))
    with (base/'reference.log').open('w') as log:
        def limit_rss():resource.setrlimit(resource.RLIMIT_AS,(960<<20,960<<20))
        subprocess.run([str(engine),'-i','cmd.txt','-r',str(engine.parent/'resources')],env=env,cwd=base,stdout=log,stderr=subprocess.STDOUT,check=True,preexec_fn=limit_rss)
def legal(g):
    # Private pair and board must be pairwise disjoint. Mark a holding as
    # legal only if at least one compatible opposing hand still exists.
    masks={}
    for d in range(3):
        for s in range(2):masks[s,d]=np.zeros((52**d,g.n[s]),bool)
        for row in range(52**d):
            B=set(g.board(row,d))
            if len(B)<3+d:continue
            valid=[[not B.intersection(cards(h)) for h in group] for group in g.H]
            for i,j in g.pairs:
                if valid[0][i] and valid[1][j]:
                    masks[0,d][row,i]=True
                    masks[1,d][row,j]=True
    return masks
def native(base,step,g,metadata=False):
    f=base/f'native{step}.bin'
    meta=((base/'menu.txt') if metadata else f.with_suffix('.bin.txt')).read_text().splitlines()
    assert len(meta)==len(g.menu)
    M=dict(x='CHECK',c='CALL',f='FOLD',r='RAISE ',b='BET ')
    with ((base/'menu.txt') if metadata else f).open('rb') as inp:
        for (k,(s,d,z,actions,_)),row in zip(g.menu.items(),meta):
            fields=row.split()
            assert fields[:5]==[k,str(s),str(d),str(g.n[s]),str(len(actions))],(fields[:5],k,s,d,z,actions)
            expected=' '.join(M[a[0]]+a[1:] for a in actions)
            assert ' '.join(fields[5:]).replace('.000000','')==expected,(k,row,expected)
            if metadata:continue
            size=52**d*g.n[s]*len(actions)
            p=np.fromfile(inp,dtype='<f4',count=size).reshape(52**d,g.n[s],len(actions))
            yield k,p
        assert metadata or not inp.read(1)
def digest(path):
    with path.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def verify(base,metadata=False):
    c=json.loads((base/'case.json').read_text());g=Game(c)
    actual=(base/'ranges.txt').read_text().splitlines()
    assert len(actual)==sum(g.n)
    for s,key in enumerate(('ip','oop')):
        rows=[row.split()[1:] for row in actual if int(row.split()[0])==s]
        assert len(rows)==g.n[s]
        for (hand,w),expected,weight in zip(rows,c[key],c['w'+key]):
            assert cards(hand)==cards(expected) and np.float32(w)==np.float32(weight),(hand,expected,w,weight)
    result=dict(case=c,menu=len(g.menu),legalPairs=len(g.pairs),nativeRangeOrderValid=True,
                nativeFloat32WeightsValid=True,iterations=[])
    if metadata:
        assert not list(native(base,0,g,True))
        return result
    masks=legal(g)
    for n in STEPS:
        count=[0]*3;lengths=[0]*3;normalization=[0.]*3
        for k,p in native(base,n,g):
            s,d,*_=g.menu[k];act=masks[s,d]
            check=p[act]
            assert check.min()>=0 and check.max()<=1 and np.all(np.isfinite(check))
            maxdiff=float(np.abs(check.sum(1)-1).max())
            assert maxdiff<1.e-6
            normalization[d]=max(normalization[d],maxdiff)
            count[d]+=check.size
            lengths[d]+=1
        result['iterations'].append(dict(n=n,actions=count,paths=lengths,normalization=normalization,sha256=digest(base/f'native{n}.bin')))
    return result
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('data',type=Path)
    p.add_argument('--native',type=Path)
    p.add_argument('--metadata',action='store_true')
    a=p.parse_args()
    for d in ((100,200,'200_100','100_200') if a.metadata else (100,200)):
        base=a.data/(str(d) if a.metadata else f'small{d}');base.mkdir(exist_ok=True,parents=True)
        if not (base/'case.json').exists():(base/'case.json').write_text(json.dumps(config(*map(int,str(d).split("_")),small=not a.metadata)))
        if a.native:run_native(base,a.native.resolve(),a.metadata)
        result=verify(base,a.metadata)
        print(result,flush=True)
        (base/'native.json').write_text(json.dumps(result,indent=2)+'\n')
