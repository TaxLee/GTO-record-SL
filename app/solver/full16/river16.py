"""Conditional river re-solve. Use a fresh pot and stack at the observed public history.
Never feed a conditional answer into an earlier decision or overwrite parent scores.
"""
from audit16 import *
sys.path.insert(0,str(HERE.parent/'position15'))
import run_spiel, run_native, audit15
from weighted_flop import actions
import pyspiel
LANE='t1000' # BB 30, UTG call, turn check through
def get_input(work,engine,step,deal):
    game=Game()
    index=DEALS.index(deal)
    hand_board=game.B+[deal[:2],deal[2:]]
    c=dict(board=hand_board,pot=150,stack=86,sizes=[[100]],steps=[200,500,1000,2000],id=deal)
    c['raise']=[100]
    with np.load(work/f'{engine}{step}.npz') as src:
        masks=[src[LANE+'w'+str(s)][index] for s in [0,1]]
        total=float(src[LANE+'r'][index].sum())
    assert abs(total-masks[0]@game.ok0@masks[1]/1980/game.mass)<1e-13
    for i,k in enumerate(('ip','oop')):
        legal=np.flatnonzero(masks[i]>0)
        c[k]=[game.H[i][j] for j in legal]
        # Scaling each entire range by a constant leaves the normalized joint distribution unchanged.
        c['w'+k]=(masks[i][legal]/masks[i].max()).tolist()
        assert not any(set(hand_board)&cards(h) for h in c[k])
    c['parentReach']=total
    return c
class River:
    def __init__(self,c):
        self.c=c;self.P,self.S=c['pot'],c['stack']
        self.H=[c['ip'],c['oop']]
        self.m=self.n=tuple(map(len,self.H))
        self.menu=actions(c)
        assert len(self.menu)==4
        b=[eval7.Card(x) for x in c['board']]
        ranks=[np.array([eval7.evaluate(b+[eval7.Card(x) for x in cards(h)]) for h in group]) for group in self.H]
        ok=np.array([[not cards(i)&cards(j) for j in self.H[1]] for i in self.H[0]])
        self.sign=np.sign(ranks[0][:,None]-ranks[1][None,:])*ok
        self.W=np.outer(c['wip'],c['woop'])*ok
        self.W/=self.W.sum()
        self.w=self.W;self.u=self.w*self.sign
        assert (self.w.sum(1)>0).all() and (self.w.sum(0)>0).all()
    def summary(self):return (self.n,int((self.w>0).sum()))
def ts(g,solver,folder):
    target=folder/'tx';target.mkdir(exist_ok=True,parents=True)
    steps=g.c['steps']; n=steps[-1]
    cmd=run_native.command({**g.c,'board':g.c['board'][:3]}).replace('set_board '+','.join(g.c['board'][:3]),'set_board '+','.join(g.c['board'])).replace(',flop,',',river,')
    (target/'cmd.txt').write_text(cmd)
    env=dict(os.environ,POCKET_DEPTH='1',POCKET_SNAPSHOTS=' '.join(map(str,steps)))
    env.pop('POCKET_RUNOUT',None)
    with (target/'native.log').open('wb') as f:
        subprocess.run([str(solver),'-i','cmd.txt','-r',str(solver.parent/'resources')],cwd=target,env=env,stdout=f,stderr=subprocess.STDOUT,check=True)
    for t in steps:
        v,_=run_native.decode(g.c,target/f'step{t}.json')
        np.savez_compressed(folder/f'dcfr_{t}.npz',**v)
        print('ts',t,audit15.audit(g,v)[0]['nash']*100/g.P,flush=True)
def spiel(g,folder,check=True):
    # Exact same game as an explicit chance-deal EFG. Compare vectorized CFR+
    # to pyspiel at early iterations and evaluate the final strategy with native BR.
    v={k:np.full((1,g.n[s],len(a)),1/len(a)) for k,(s,z,a,hist) in g.menu.items()}
    reg={k:np.zeros_like(p) for k,p in v.items()}
    accum={k:np.zeros_like(p) for k,p in v.items()}
    meta={}
    if check:
        native=run_spiel.Native(g)
        model=pyspiel.CFRPlusSolver(native.game)
    def update(k,side,r,own):
        s,z,a,_=g.menu[k];p=v[k][0];is_self=s==side
        q=[]
        for j,move in enumerate(a):
            opp=r if is_self else (r*p[:,j])
            nxt=k+str(j)
            if nxt in g.menu:
                aev=update(nxt,side,opp,own*p[:,j] if is_self else own)
            elif move=='f':
                aev=(mass[side]@opp)*(g.P/2+z[s])*(-1 if is_self else 1)
            else:
                aev=(edge[side]@opp)*(g.P/2+max(z))
            q.append(aev)
        Q=np.stack(q,axis=1)
        if not is_self:return Q.sum(1)
        value=(Q*p).sum(1)
        accum[k][0]+=t*own[:,None]*p
        u=reg[k][0]
        u+=Q-value[:,None]
        np.maximum(u,0,out=u)
        total=u.sum(1)[:,None]
        p.fill(1/p.shape[1])
        np.divide(u,total,where=total>0,out=p)
        return value
    mass=g.w,g.w.T.copy()
    edge=g.u,-g.u.T.copy()
    unit=[np.ones(n) for n in g.n]
    def average():
        return {k:p/p.sum(2,keepdims=True) for k,p in accum.items()}
    for t in range(1,max(g.c['steps'])+1):
        for s in (0,1):update('t',s,unit[1-s],unit[s])
        if check and t<=3:
            model.evaluate_and_update_policy()
            profile=native.native_profile(model.tabular_average_policy())
            err=max(np.max(abs(profile[k]-a[0])) for k,a in average().items())
            print('native CFR+ delta',t,err,flush=True)
            meta[str(t)]=float(err)
        if t in g.c['steps']:
            avg=average()
            np.savez_compressed(folder/f'os{t}.npz',**avg)
            last=audit15.audit(g,avg)[0]
            print('os',t,last['ip'],last['nash']*100/g.P,flush=True)
    if check:
        del model
        meta['final']=native.value({k:x[0] for k,x in avg.items()})
        assert max(abs(last[k]-meta['final'][k]) for k in ('ip','nash'))<1.e-7
        (folder/'os-native.json').write_text(json.dumps(meta,indent=2))
def run(c,folder,solver,check):
    folder.mkdir(parents=True,exist_ok=True)
    (folder/'case.json').write_text(json.dumps(c,separators=(',',':')))
    g=River(c)
    print(folder,g.summary(),g.c['parentReach'],flush=True)
    ts(g,solver,folder);spiel(g,folder,check)
if __name__=='__main__':
    ap=argparse.ArgumentParser()
    ap.add_argument('work',type=Path)
    ap.add_argument('solver',type=Path)
    ap.add_argument('number',type=int)
    ap.add_argument('deals',nargs='+',choices=DEALS)
    ap.add_argument('--fast',action='store_true')
    ap.add_argument('--source',choices=['dcfr_','os','both'],default='both')
    a=ap.parse_args()
    for d in a.deals:
        for engine in (['dcfr_','os'] if a.source=='both' else [a.source]):
            dest=a.work/f'local{a.number}'/d/engine
            run(get_input(a.work,engine,a.number,d),dest,a.solver.resolve(),not a.fast)
