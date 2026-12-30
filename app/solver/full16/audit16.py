"""Audit policies on every physical combination and all legal ordered runouts.

BR maximizes after marginalizing over hidden cards. The current player cannot know
which deal led here, and its own previous action weights cannot change its Qs.
"""
from game16 import *
from ctypes import CDLL,c_int,c_void_p
import time,subprocess,tempfile,argparse
DEALS=['Ah2d','AcKd','9s7h','Ks3s','2h3d','Qc8h','Th9d','Kh2h','5h7s','8d6c','AsQh','AdJc']
def boards(g,d):
    if d==0:return np.array([0])
    if d==1:return np.arange(52)
    return np.array([52*DECK.index(h[:2])+DECK.index(h[2:]) for h in DEALS])
def init(lib):
    g=Game()
    if not lib.exists():
        subprocess.run(['g++','-fPIC','-shared','-std=c++17','-O3',str(HERE/'sum16.cpp'),'-o',str(lib)],check=True)
    g.settle=CDLL(str(lib.resolve())).settle
    g.settle.argtypes=[c_int,c_int]+[c_void_p]*7
    g.settle.restype=None
    g.cards=np.ascontiguousarray(np.vstack(g.R),dtype=np.int32)
    g.prepare()
    return g
def river(g,r):
    a,b=[np.ascontiguousarray(x) for x in r]
    u,v=np.zeros_like(a),np.zeros_like(b)
    g.settle(*g.n,*[arr.ctypes.data for arr in (g.ranks,g.order,g.cards,a,b,u,v)])
    return [u,v]
def sweep(g,v,keep=None,out=None):
    allgain=np.zeros((2,3))
    mats=(g.ok0,g.ok0.T)
    def mass(d,i,opp):
        return (opp@mats[1-i])*g.active[d][i]
    def visit(k,r):
        s,d,z,actions,hist=g.menu[k]
        p=v[k]; o=1-s
        w=mass(d,s,r[o])
        values=[]
        for j,move in enumerate(actions):
            child=k+str(j)
            ch=list(r)
            ch[s]=r[s]*p[:,:,j]
            if child in g.menu:
                nd=g.menu[child][1]
                if nd==d:
                    values.append(visit(child,ch));continue
                assert nd==d+1
                x=visit(child,[np.repeat(y,52,axis=0)*g.active[nd][i] for i,y in enumerate(ch)])
                values.append([[arr.reshape(52**d,52,-1).sum(1)/(45-d) for arr in row] for row in x]);continue
            if move=='f':
                result=[None,None]
                result[s]=-w*(g.P/2+z[s])
                result[o]=mass(d,o,ch[s])*(g.P/2+z[s])
            else:
                assert (d==2 or max(z)==g.S) and (move=='c' or (s==0 and move=='x'))
                if d<2:
                    M=g.payoff[d]
                    result=[np.einsum('bij,bj->bi',M,ch[1]),-np.einsum('bij,bi->bj',M,ch[0])]
                else: result=river(g,ch)
                for y in result:y*=g.P/2+max(z)
            values.append([(a,a) for a in result])
        res=[None,None]
        vq=np.stack([x[s][0] for x in values],axis=2)
        bq=np.stack([x[s][1] for x in values],axis=2)
        opt=bq.max(2)
        v0=np.einsum('ija,ija->ij',p,vq)
        res[s]=(v0,opt)
        res[o]=tuple(sum(x[o][j] for x in values) for j in (0,1))
        denom=g.mass*g.ways[d]
        allgain[s,d]+=((opt-np.einsum('ija,ija->ij',p,bq))*r[s]).sum()/denom
        if out is not None or keep is not None:
            reach=w*r[s]/denom
            q=np.divide(vq,w[:,:,None],where=w[:,:,None]>0,out=np.zeros_like(vq))+g.P/2+z[s]
            q[w<=0]=0
            if 'f' in actions:
                assert abs(q[:,:,actions.index('f')]).max()<1e-8
                q[:,:,actions.index('f')]=0
            if out is not None:
                # Stream per-node results for computing reach-weighted street metrics.
                np.save(out/(k+'.npy'),np.dstack([reach,p,q]))
            if keep is not None:
                indices=boards(g,d)
                for name,x in zip('pqr', (p,q,reach)):keep[k+name]=x[indices]
                for i in (0,1):keep[k+'w'+str(i)]=r[i][indices]
        return res
    val=visit('t',g.w0)
    EV,BR=np.array([[(x*g.w0[i]).sum()/g.mass for x in row] for i,row in enumerate(val)]).T
    assert abs(EV.sum())<1e-8,EV
    assert abs(allgain.sum(1)-(BR-EV)).max()<1e-7,(allgain,BR-EV)
    assert min(BR-EV)>-1e-8
    if keep is not None:
        assert abs(keep['tr'].sum()-1)<1e-9
        assert abs((keep['tr']*np.einsum('ija,ija->ij',keep['tp'],keep['tq'])).sum()-g.P/2-EV[1])<1e-8
    return dict(ip=g.P/2+EV[0],oop=g.P/2+EV[1],lower=g.P/2-BR[1],upper=g.P/2+BR[0],nash=BR.sum(),pct=100*BR.sum()/g.P,byStreet=allgain.tolist())
def report(g,folders):
    sums=np.zeros((3,4))
    bynode={}
    for k,(s,d,_,a,hist) in g.menu.items():
        rows=[np.load(path/(k+'.npy'),mmap_mode='r') for path in folders]
        values=np.zeros(4)
        for start in range(0,len(rows[0]),104):
            arr=[x[start:start+104] for x in rows]
            w=np.minimum(*(x[:,:,0] for x in arr))
            (p,q),(u,v)=[np.split(x[:,:,1:],2,axis=2) for x in arr]
            ev=lambda p,q:np.einsum('ija,ija->ij',p,q)
            values+=np.array([w.sum(),(.5*abs(p-u).sum(2)*w).sum(),(.5*ev(p+u,abs(q-v))*w).sum(),(abs(ev(p,q)-ev(u,v))*w).sum()])
        sums[d]+=values
        bynode[k]=dict(history=hist,street=d,mass=values[0],tv=values[1]/values[0] if values[0]>0 else None)
    return dict(zip(('tv','absQ','absV'),(sums[:,1:]/sums[:,:1]).T.tolist())),bynode
def pair(g,tx,sp,prefix,cross=True):
    started=time.monotonic()
    stats={}
    with tempfile.TemporaryDirectory(dir=prefix.parent) as td:
        folders=[]
        for side,path in [('ts',tx),('os',sp)]:
            folder=Path(td)/side;folder.mkdir();folders.append(folder)
            keep={}
            v=g.load(path)
            stats[side]=sweep(g,v,keep,folder)
            print(side,path,stats[side],round(time.monotonic()-started,2),flush=True)
            np.savez(str(prefix)+side+'.npz',**keep)
            del v,keep
        stats['metric'],stats['nodes']=report(g,folders)
    if cross:
        for x,y,label in [(tx,sp,'tsIP_osOOP'),(sp,tx,'osIP_tsOOP')]:
            v=g.load(x);w=g.load(y)
            stats['metric'][label]=sweep(g,{k:(v if s==0 else w)[k] for k,(s,*_) in g.menu.items()})['ip']
            del v,w
    print(stats['metric'],round(time.monotonic()-started,2),flush=True)
    prefix.with_suffix('.json').write_text(json.dumps(stats,indent=2,allow_nan=False))
def test(g):
    rng=np.random.default_rng(12)
    v={}
    for k,(s,d,z,a,hist) in g.menu.items():
        v[k]=np.repeat(g.active[d][s][:,:,None],len(a),axis=2).astype(float)/len(a)
    d=2
    r=[rng.random(x.shape)*x for x in g.active[d]]
    x,y=river(g,r)
    for i in range(0,2704,21):
        a,b=np.split(g.ranks[i],[g.n[0]])
        score=np.sign(a[:,None]-b[None,:])*g.ok0*(a[:,None]>0)*(b[None,:]>0)
        assert abs(x[i]-score@r[1][i]).max()<1e-10
        assert abs(y[i]+r[0][i]@score).max()<1e-10
    keep={}
    print('uniform',sweep(g,v,keep))
    assert abs(keep['t011r'].sum()-1/27)<1e-10
    print('public board and hidden hand tests passed')
if __name__=='__main__':
    ap=argparse.ArgumentParser()
    ap.add_argument('work',type=Path)
    ap.add_argument('tx',type=Path,nargs='?')
    ap.add_argument('sp',type=Path,nargs='?')
    ap.add_argument('steps',nargs='*',type=int)
    ap.add_argument('--no-cross',action='store_true')
    a=ap.parse_args();a.work.mkdir(exist_ok=True,parents=True)
    game=init(a.work/'sum16.so')
    if not a.steps:test(game)
    for n in a.steps:pair(game,a.tx/f'dcfr_{n}.npz',a.sp/f'os{n}.npz',a.work/f'step{n}',not a.no_cross)
