"""Re-solve an observed turn as a conditional game, retaining the exact weighted posterior."""
import os,sys,subprocess,time
from pathlib import Path
BASE=Path(os.environ.get('POCKET_FULL17',Path(__file__).resolve().parents[1]))
sys.path.insert(0,str(BASE))
os.environ['OPENBLAS_NUM_THREADS']='1'
os.environ['OMP_NUM_THREADS']='1'
from inspect17 import Case,View,Game,DECK,cards,read,save
import numpy as np,eval7,argparse

PATH='t0110'
TURN='9h'

def binaries(dest):
    """Use the unchanged recursive solvers at their physical turn board index."""
    dest=Path(dest)
    dest.mkdir(parents=True,exist_ok=True)
    for key,file in [('ts','dcfr.cpp'),('os','plus17.cpp'),('ev','evaluate17.cpp')]:
        body=(BASE/file).read_text()
        def replace(old,new):
            nonlocal body
            assert body.count(old)==1,old
            body=body.replace(old,new)
        if key=='ev':
            replace('visit(0,0,init,out)','visit(0,1,init,out)')
            replace('denom[1]=norm*45;denom[2]=norm*1980','denom[1]=norm;denom[2]=norm*44')
            replace('boards[0].mult=1','boards[0].mult=1;boards[1].mult=1')
        else:
            for player in ('0','1'):replace(f'rec<{player}>(0,0,',f'rec<{player}>(0,1,')
        f=dest/(key+'.cpp')
        if not f.exists() or f.read_text()!=body:f.write_text(body)
        if not (dest/key).is_file() or (dest/key).stat().st_mtime<f.stat().st_mtime:
            subprocess.run(['g++','-O3','-std=c++17','-march=native','-mprefer-vector-width=512','-ffp-contract=off','-fopenmp',str(f),'-o',str(dest/key)],check=True)
        print('built',key,flush=True)

class TurnCase(Case):
    """View adapter. Input has local turn/river histories, indices 1 and 2."""
    def __init__(self,folder):
        self.dir=Path(folder)
        self.c=read(self.dir/'case.json')
        self.g=g=Game(self.c)
        self.H=g.H
        self.menu={k:(s,d+1,z,a,h) for k,(s,d,z,a,h) in g.menu.items()}
        self.rivers=[r for r in DECK if r not in g.B]
        assert len(self.rivers)==48
        self.weights=[np.asarray(self.c[key],float) for key in ['wip','woop']]
        self.ok=np.array([[not cards(h)&cards(j) for j in g.H[1]] for h in g.H[0]])
        self.mass=float(self.weights[0]@self.ok@self.weights[1])
        self.rep=[np.array([0]),np.array([DECK.index(TURN)]),np.array([52*DECK.index(TURN)+DECK.index(c) for c in self.rivers])]
        self.mult=[np.ones(len(r),int) for r in self.rep]
        w=self.maps={}
        for d in [1,2]:
            w[f'id{d}']=np.full(52**d,-1,int)
            w[f'id{d}'][self.rep[d]]=np.arange(len(self.rep[d]))
            w[f'perm{d}']=np.zeros(52**d,int)
            for s in [0,1]:
                w[f'hand{s}']=np.arange(g.n[s])[None,:]
                w[f'valid{s}{d}']=np.array([[not (cards(h)&set(self.board(d,b))) for h in self.H[s]] for b in range(len(self.rep[d]))])
        self.offsets={};self.shapes={};self.counts=[0,0,0];sz=0
        for k,(s,d,z,a,h) in self.menu.items():
            self.offsets[k]=sz
            self.shapes[k]=(len(self.rep[d]),len(a),g.n[s])
            sz+=int(np.prod(self.shapes[k]))
            self.counts[d]+=int(w[f'valid{s}{d}'].sum())
        self.meta=dict(classes=[1,1,48],shape=g.n,keys=list(self.menu),public=list(self.menu.values()),pairs=len(g.pairs))
    def board(self,d,b):
        assert d in [1,2]
        return self.g.B+([self.rivers[b]] if d==2 else [])

def get_case(view,steps):
    p=view.case
    s,d,paid,action,hist=p.menu[PATH]
    assert (s,d,paid,hist)==(1,1,(120,120),['x','b30','r120','c'])
    board=p.g.B+[TURN]
    weights=view.weights(PATH,board)
    reach=float(weights[0]@p.ok@weights[1]/p.mass/45)
    x=dict(id='T'+str(p.c['depth']),origin=p.c['id'],depth=p.c['depth'],seats=p.c['seats'],
           pot=p.g.P+2*paid[0],stack=p.g.S-paid[0],board=board,steps=steps,
           sizes=p.c['sizes'][1:],parentReach=reach,originHistory=hist,source=view.name)
    x['raise']=p.c['raise'][1:]
    indices=[]
    for s,name in enumerate(['ip','oop']):
        ii=np.flatnonzero(weights[s]>0)
        indices.append(ii)
        x[name]=[p.H[s][i] for i in ii]
        x['w'+name]=(weights[s][ii]/weights[s].max()).tolist()
        assert all(not set(board)&cards(h) for h in x[name])
    return x,indices

def tape(t):
    """Dummy board 0 is never visited. Board 1 is the fixed turn, 2..49 are the physical rivers."""
    hs=[np.array([[DECK.index(h[:2]),DECK.index(h[2:])] for h in group],'<i4') for group in t.H]
    ranks=[[],[]]
    n,m=t.g.n
    eq=np.zeros((n,m),np.int32)
    cnt=np.zeros((n,m),np.int32)
    for r in t.rivers:
        board=[eval7.Card(c) for c in t.g.B+[r]]
        u,v=[np.array([0 if r in cards(h) else 1+eval7.evaluate(board+[eval7.Card(h[:2]),eval7.Card(h[2:])]) for h in hands],'<i4') for hands in t.H]
        ranks[0].append(u);ranks[1].append(v)
        legal=t.ok & (u[:,None]>0) & (v[None,:]>0)
        eq+=legal*np.sign(u[:,None]-v[None,:])
        cnt+=legal
    assert np.array_equal(cnt,44*t.ok)
    with (t.dir/'public.bin').open('wb') as f:
        def ints(*vals):f.write(np.array(vals,'<i4').tobytes())
        ints(n,m,2,50,len(t.menu))
        for s in [0,1]:
            f.write(hs[s].tobytes());f.write(np.asarray(t.weights[s],'<f8').tobytes())
            f.write(np.tile(np.arange(t.g.n[s],dtype='<i4'),6).tobytes())
        keys=list(t.menu)
        for k,(s,d,z,a,h) in t.menu.items():
            ix=[keys.index(k+str(i)) if k+str(i) in t.menu else (-1 if move=='f' else -2) for i,move in enumerate(a)]
            assert 2<=len(a)<=3
            ints(s,d,len(a),t.g.P//2+max(z),t.g.P//2+z[s],*ix,*([0]*(3-len(ix))))
        for i in range(50):
            for s in [0,1]:
                q=np.ones(t.g.n[s],dtype='<i4') if i<2 else ranks[s][i-2]
                f.write(q.tobytes())
            ints(1,0)
            if i<2:
                ints(i*48)
                if i:
                    for j in range(48):ints(j+2,1,0)
                f.write((eq/44).astype('<f8').tobytes())

def inherited(t,v,ii):
    with (t.dir/'inherited.bin').open('wb') as f:
        for k,(s,d,z,a,h) in t.menu.items():
            pk=PATH+k[1:]
            parent=v.case.menu[pk]
            assert parent==(s,d,tuple(x+120 for x in z),a,t.c['originHistory']+h)
            for b in range(len(t.rep[d])):
                p=v.policy(pk,t.board(d,b))[ii[s]].copy()
                legal=t.maps[f'valid{s}{d}'][b]
                assert abs(p[legal].sum(1)-1).max()<1.e-9
                p[~legal]=1/len(a)
                f.write(p.T.astype('<f8').tobytes())
    if not hasattr(v,'rows'):return
    base=v.case
    j=base.maps['id1'][DECK.index(TURN)]
    perm=base.maps['perm1'][DECK.index(TURN)]
    rows={}
    for k,(s,d,z,a,h) in t.menu.items():
        if d==1:rows[k]=v.rows[PATH+k[1:]][j,base.maps['hand'+str(s)][perm,ii[s]]].copy()
    assert abs(rows['t'][:,0].sum()-t.c['parentReach'])<1e-10
    np.savez_compressed(t.dir/'absolute.npz',**rows)

def prepare(folder,names,dest,steps):
    c=Case(folder)
    for key,name in zip(['ts','os'],names):
        assert name.startswith(key)
        sub=dest/key
        sub.mkdir(parents=True,exist_ok=True)
        v=View(c,name,values=(c.dir/(name+'.rows')).is_file() and (c.dir/(name+'.txt')).is_file())
        spec,ii=get_case(v,steps)
        save(sub/'case.json',spec)
        t=TurnCase(sub)
        tape(t); inherited(t,v,ii)
        print('input',key,t.g.n,len(t.g.pairs),t.counts,spec['parentReach'],flush=True)
        del v

def evaluate(t,name,bins):
    profile=str(t.dir/(name+'.bin'))
    subprocess.run([str(bins/'ev'),str(t.dir),profile,profile,str(t.dir/name)],check=True)
    val=View(t,name,raw=False)
    print(t.dir.name,name,'ip',val.root['ip'],'gap (%)',val.root['nash']*100/t.g.P,flush=True)
    if name=='inherited' and (t.dir/'absolute.npz').exists():
        with np.load(t.dir/'absolute.npz') as raw:
            err=[0.,0.,0.]
            for k,b in val.rows.items():
                a=raw[k];b=b[0]
                err[0]=max(err[0],float(np.abs(a[:,0]-t.c['parentReach']*b[:,0]).max()))
                split=1+len(t.menu[k][3])
                err[1]=max(err[1],float(np.abs(a[:,1:split]-b[:,1:split]).max()))
                err[2]=max(err[2],float(np.abs(a[:,split:]-b[:,split:]).max()))
            save(t.dir/'agreement.json',dict(reach=err[0],policy=err[1],actionEV=err[2]))
            print('conditional vs inherited max err',err,flush=True)
            assert err[0]<1e-11 and err[1]<1e-11 and err[2]<1e-6,err
    return val.root

def run(dest,bins):
    for key in ['ts','os']:
        t=TurnCase(dest/key)
        evaluate(t,'inherited',bins)
        for engine in ['ts','os']:
            now=time.monotonic()
            with (t.dir/(engine+'.log')).open('wb') as log:
                subprocess.run([str(bins/engine),str(t.dir),*map(str,t.c['steps'])],check=True,stdout=log,stderr=subprocess.STDOUT)
            print('timing',key,engine,time.monotonic()-now,flush=True)
            for step in t.c['steps']:evaluate(t,engine+str(step),bins)

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('parent',type=Path)
    p.add_argument('ts');p.add_argument('os')
    p.add_argument('out',type=Path)
    p.add_argument('--steps',nargs='+',type=int,default=[500,1000,2000])
    p.add_argument('--prepare-only',action='store_true')
    p.add_argument('--resume',action='store_true')
    p.add_argument('--bins',type=Path)
    a=p.parse_args()
    if not a.resume:prepare(a.parent,[a.ts,a.os],a.out,a.steps)
    if not a.prepare_only:
        bins=(a.bins or a.out/'bin').resolve()
        binaries(bins)
        run(a.out,bins)
