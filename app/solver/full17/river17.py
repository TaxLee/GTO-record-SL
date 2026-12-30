"""Two independent estimates of the river starting ranges, exact fixed-board re-solves."""
from inspect17 import *
import eval7, os, subprocess
sys.path.append(str(ROOT.parent/'full16'))
import river16, audit15
from weighted_flop import actions
LANE='t1010'
class River:
    def __init__(self,c):
        self.c=c;self.P,self.S=c['pot'],c['stack']
        self.H=[c['ip'],c['oop']]
        self.m=self.n=tuple(map(len,self.H));self.menu=actions(c)
        b=list(map(eval7.Card,c['board']))
        ranks=[np.array([eval7.evaluate(b+[eval7.Card(h[:2]),eval7.Card(h[2:])]) for h in H]) for H in self.H]
        ok=np.array([[not cards(h)&cards(k) for k in self.H[1]] for h in self.H[0]])
        self.sign=np.sign(ranks[0][:,None]-ranks[1][None,:])*ok
        self.W=np.outer(c['wip'],c['woop'])*ok
        self.W/=self.W.sum()
        self.w=self.W;self.u=self.w*self.sign
        assert (self.W.sum(0)>0).all() and (self.W.sum(1)>0).all()
    def summary(self):return (self.n,int((self.w>0).sum()))
def extract(view,deal,folder):
    g=view.case
    s,d,z,a,hist=g.menu[LANE]
    assert s==1 and z==(130,130) and hist==['b30','c','b100','c']
    board=g.g.B+[deal[:2],deal[2:]]
    assert len(set(board))==5
    r=view.weights(LANE,board)
    w=r[0]@g.ok@r[1]/1980/g.mass
    c=dict(depth=g.c['depth'],source=view.name,originHistory=hist,parentReach=float(w),
        board=board,pot=350,stack=g.g.S-130,sizes=[[100]],steps=[500,1000,2000],id='R'+str(g.c['depth'])+deal)
    c['raise']=[100]
    indices=[]
    for i,key in enumerate(['ip','oop']):
        ix=np.flatnonzero(r[i]>0)
        assert len(ix)==sum(not cards(h)&set(board) for h in g.H[i])
        indices.append(ix)
        c[key]=[g.H[i][j] for j in ix]
        c['w'+key]=(r[i][ix]/r[i].max()).tolist()
    folder.mkdir(exist_ok=True,parents=True)
    save(folder/'case.json',c)
    game=River(c)
    v={}
    for k,(s,z,a,h) in game.menu.items():
        key=LANE+k[1:]
        assert g.menu[key][3]==a
        v[k]=view.policy(key,board)[indices[s]][None,:,:]
    np.savez_compressed(folder/'inherited.npz',**v)
    before=audit15.audit(game,v)[0]
    save(folder/'before.json',before)
    print('input',c['source'],w,game.summary(),'original',before,flush=True)
    return game
def native(g,folder):
    from run_spiel import Native
    import pyspiel
    model=Native(g)
    meta={}
    for pref in ['dcfr_','os']:
        with np.load(folder/f'{pref}2000.npz') as raw:
            v=dict(raw);x=audit15.audit(g,v)[0]
            v0=model.value({k:v[k][0] for k in v})
            assert max(abs(x[k]-v0[k]) for k in v0)<1e-7
            meta[pref]=v0
    save(folder/'check.json',meta)
def run(path,ts,osname,dest,solver,deal='9h2d',verify=True):
    p=Case(path)
    for name in [ts,osname]:
        base=dest/name[:2]
        g=extract(View(p,name),deal,base)
        river16.ts(g,solver.resolve(),base)
        river16.spiel(g,base,check=False)
        if verify:native(g,base)
if __name__=='__main__':
    import argparse
    ps=argparse.ArgumentParser()
    for key in ['parent','ts','os','dest','solver']:ps.add_argument(key)
    ps.add_argument('--fast',action='store_true');ps.add_argument('--deal',default='9h2d')
    a=ps.parse_args();run(a.parent,a.ts,a.os,Path(a.dest),Path(a.solver),a.deal,not a.fast)
