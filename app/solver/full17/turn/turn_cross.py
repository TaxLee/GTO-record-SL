"""Independent conditional EV/BR verification using exact two-hand matrices.
No public signals are coalesced, no blocker subtract-and-repair or hand sorting.
"""
import os
os.environ["OPENBLAS_NUM_THREADS"]="1"
os.environ["OMP_NUM_THREADS"]="1"
import numpy as np
from pathlib import Path
import sys, argparse
from turn import TurnCase,View,save,cards
from treys import Evaluator, Card

class Matrix:
    def __init__(self,c):
        self.case=c
        self.legal=[]
        self.edge=[]
        ranker=Evaluator()
        pair=c.ok
        wins=np.zeros(pair.shape,float)
        cnt=np.zeros(pair.shape,int)
        private=[[[Card.new(h[:2]),Card.new(h[2:])] for h in team] for team in c.H]
        for j in range(48):
            board=c.board(2,j)
            public=list(map(Card.new,board))
            ranks=[]
            for side in (0,1):
                ranks.append(np.array([ranker.evaluate(h,public) if not set(h)&set(public) else 0 for h in private[side]],int))
            left,right=ranks
            ok=(left[:,None]!=0)&(right[None,:]!=0)&pair
            edge=ok*np.sign(right[None,:]-left[:,None])
            self.legal.append(ok.astype(float))
            self.edge.append(edge.astype(float))
            wins+=edge;cnt+=ok
        assert np.array_equal(cnt,44*pair)
        self.legal.append(pair.astype(float));self.edge.append(wins/44.)

    def score(self,views,detail=False):
        c=self.case
        rows={}
        gain=np.zeros((2,3),float)
        if detail:
            for k,(p,d,z,a,h) in c.menu.items():
                rows[k]=np.zeros((len(c.rep[d]),c.g.n[p],1+2*len(a)))
        def walk(k,board,r):
            s,d,z,moves,hist=c.menu[k]
            p=views[s].p[k][board]
            idx=48 if d==1 else board
            ok=self.legal[idx]
            opp=1-s
            assert p.shape==(c.g.n[s],len(moves)) and np.max(abs(p.sum(1)-1))<1e-8
            q=[]
            for j,a in enumerate(moves):
                child=k+str(j)
                nxt=r.copy()
                nxt[s]=r[s]*p[:,j]
                if child in c.menu:
                    if c.menu[child][1]==d:u=walk(child,board,nxt)
                    else:
                        assert d==1
                        # Board-specific legality in every terminal suffices for removal.
                        u=[np.zeros((c.g.n[x],2),float) for x in (0,1)]
                        for rr in range(48):
                            temp=walk(child,rr,nxt)
                            for x in (0,1):u[x]+=temp[x]/44.
                else:
                    if a=='f':
                        score=ok
                        value=(2*s-1)*(c.g.P/2+z[s])
                    else:
                        assert d==2 or max(z)==c.g.S
                        score=self.edge[idx]
                        value=c.g.P/2+max(z)
                    left=(score@nxt[1])*value
                    right=(score.T@nxt[0])*(-value)
                    u=[np.column_stack((v,v)) for v in [left,right]]
                q.append(u)
            avg=np.stack([v[s][:,0] for v in q],axis=1)
            opt=np.stack([v[s][:,1] for v in q],axis=1)
            u=[None,None]
            u[s]=np.column_stack(((avg*p).sum(1),opt.max(1)))
            u[opp]=sum(v[opp] for v in q)
            denom=c.mass*(1 if d==1 else 44)
            gain[s,d]+=r[s]@(u[s][:,1]-(p*opt).sum(1))/denom
            if detail:
                w=(ok if s==0 else ok.T)@r[opp]
                vals=np.divide(avg,w[:,None],where=w[:,None]>0,out=np.zeros_like(avg))
                vals[w>0]+=c.g.P/2+z[s]
                rows[k][board]=np.column_stack([r[s]*w/denom,p,vals])
            return u
        u=walk('t',0,c.weights)
        ev,br=np.array([c.weights[i]@u[i]/c.mass for i in (0,1)]).T
        assert abs(ev.sum())<1e-8 and np.max(abs(gain.sum(1)-(br-ev)))<1e-8
        return dict(ip=ev[0]+c.g.P/2,nash=br.sum(),lower=c.g.P/2-br[1],upper=c.g.P/2+br[0],gains=gain.tolist()),rows

    def verify(self,view):
        score,rows=self.score([view,view],True)
        diff={k:float(np.max(abs(np.asarray(score[k])-np.asarray(view.root[k])))) for k in view.root}
        diff['mass']=max(abs(float(x[:,:,0].sum())-view.stats[k]['mass']) for k,x in rows.items())
        diff['turnReach']=max(float(np.max(abs(x[:,:,0]-view.rows[k][:,:,0]))) for k,x in rows.items() if k in view.rows)
        diff['turnQ']=max(float(np.max(abs(x[:,:,1:]-view.rows[k][:,:,1:]))) for k,x in rows.items() if k in view.rows)
        assert diff['turnQ']<1e-6 and max(x for key,x in diff.items() if key!='turnQ')<1.e-8,diff
        return dict(score=score,error=diff),rows

def compare(folder,all_steps=False):
    c=TurnCase(folder)
    check=Matrix(c)
    final=c.c['steps'][-1]
    reports={}
    views=[];data=[]
    for key in ['inherited','ts','os']:
        steps=([None] if key=='inherited' else c.c['steps'] if all_steps else [final])
        for n in steps:
            name=key if n is None else key+str(n)
            v=View(c,name)
            reports[name],rows=check.verify(v)
            if n==final:
                views.append(v);data.append(rows)
    totals=np.zeros((2,4))
    for k,(s,d,z,a,h) in c.menu.items():
        pair=[m[k] for m in data]
        w=np.minimum(*[x[:,:,0] for x in pair])
        (p,q),(u,v)=[np.split(x[:,:,1:],2,axis=2) for x in pair]
        mix=lambda a,b:(a*b).sum(2)
        totals[d-1]+=np.array([w.sum(),(.5*w*abs(p-u).sum(2)).sum(),(.5*w*mix(p+u,abs(q-v))).sum(),(w*abs(mix(p,q)-mix(u,v))).sum()])
    assert min(totals[:,0])>0
    metrics=dict(zip(['tv','absQ','absV'],(totals[:,1:]/totals[:,:1]).T.tolist()))
    for i,label in enumerate(['tsIP_osOOP','osIP_tsOOP']):
        s,_=check.score([views[i],views[1-i]])
        metrics[label]=s['ip']
        assert views[i].root['lower']-1e-8<=s['ip']<=views[1-i].root['upper']+1e-8
    save(folder/'metrics.json',metrics)
    save(folder/'matrix.json',reports)
    print(folder,metrics,'max turn Q error',max(x['error']['turnQ'] for x in reports.values()),flush=True)
    return metrics
if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('output',type=Path)
    parser.add_argument('--all',action='store_true',help='Also check the early iterations')
    args=parser.parse_args()
    for name in ['ts','os']:compare(args.output/name,args.all)
