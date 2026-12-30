"""Audit every private combination without any suit quotient.
Counterfactual returns include the opponent realization plan and joint prior.
"""
from weighted_flop import *
import argparse
from dataclasses import dataclass
@dataclass
class Node:
    p:np.ndarray
    q:np.ndarray
    reach:np.ndarray
    opp:np.ndarray

def verify(g,v):
    assert set(v)==set(g.menu)
    for k,(s,z,a,h) in g.menu.items():
        p=v[k]
        assert p.shape==(1,g.n[s],len(a)),(k,p.shape)
        assert np.min(p)>=0 and np.isfinite(p).all() and abs(p.sum(2)-1).max()<1e-8

def audit(g,v):
    verify(g,v)
    data={}
    edge=g.W*g.sign
    contrib=np.zeros(2)
    def visit(k,r):
        s,z,actions,h=g.menu[k]
        p=v[k][0]
        res=[]
        for j,a in enumerate(actions):
            nxt=k+str(j)
            if nxt in g.menu:
                ch=list(r)
                ch[s]=r[s]*p[:,j]
                res.append(visit(nxt,ch))
            else:
                # Centred payout to IP in the (+IP, -OOP) ordering.
                M=(g.W*((2*s-1)*(g.P/2+z[s])) if a=='f' else edge*(g.P/2+max(z)))
                l=M@(r[1]*p[:,j] if s==1 else r[1])
                b=-(M.T@(r[0]*p[:,j] if s==0 else r[0]))
                res.append(((l,l),(b,b)))
        out=[None,None]
        for i in (0,1):
            val=np.stack([x[i][0] for x in res],axis=1)
            br=np.stack([x[i][1] for x in res],axis=1)
            if i==s:
                out[i]=((val*p).sum(1),br.max(1))
                mass=(g.W if i==0 else g.W.T)@r[1-i]
                q=np.divide(val,mass[:,None],out=np.zeros_like(val),where=mass[:,None]>0)+(g.P/2+z[s])
                if 'f' in actions:
                    jf=actions.index('f')
                    assert abs(q[mass>0,jf]).max(initial=0)<1.e-9
                    q[:,jf]=0
                contrib[i]+=np.dot(r[i],br.max(1)-(br*p).sum(1))
                data[k]=Node(p,q,mass*r[i],r[1-i])
            else: out[i]=(val.sum(1),br.sum(1))
        return out
    result=visit('t',[np.ones(n) for n in g.n])
    val,br=np.array([[x.sum() for x in row] for row in result]).T
    assert abs(val.sum())<1.e-8 and abs(contrib-br+val).max()<1.e-8 and min(br-val)>-1.e-8
    summary=dict(ip=g.P/2+val[0],oop=g.P/2+val[1],nash=max(0.,br.sum()),gains=(br-val).tolist(),lower=g.P/2-br[1],upper=g.P/2+br[0])
    t=data['t']
    assert abs(t.reach.sum()-1)<1.e-10
    assert abs(((t.p*t.q).sum(1)*t.reach).sum()-summary['oop'])<1.e-8
    return summary,data

def table(g,name,t):
    with np.load(g.where/(name+str(t)+'.npz')) as npz:
        return dict(npz)
def compute(g):
    c=g.c
    steps=c['steps']
    cfg=dict(id=c['id'],pot=g.P,stack=g.S,board=c['board'],ip=g.H[0],oop=g.H[1],seats=c['seats'],scenario=c['scenario'],mode='closed',bets=c['sizes'],raises=[c['raise']],steps=steps,tsEngine='dcfr',pairs=g.summary()['pairs'],infosets=g.summary()['infosets'],ts=[],os=[],metrics=[],wip=c['wip'],woop=c['woop'],title=c['id'],context='',spots=[])
    trail=[]
    native=json.loads((g.where/'os_native.json').read_text())
    for t in steps:
        tx=table(g,'dcfr_',t);os=table(g,'os',t)
        T,a=audit(g,tx);O,b=audit(g,os)
        if t==steps[-1]:
            assert abs(O['nash']-native['final']['nash'])<1.e-7
            assert abs(O['ip']-native['final']['ip'])<1.e-7
        cfg['ts'].append(T);cfg['os'].append(O)
        def cross(x,y):
            return audit(g,{k:x[k] if s==0 else y[k] for k,(s,*_) in g.menu.items()})[0]['ip']
        stats=np.zeros(4)
        for k in g.menu:
            x,y=a[k],b[k]
            w=np.minimum(x.reach,y.reach)
            stats+=np.array([w.sum(),w@(.5*abs(x.p-y.p).sum(1)),w@(.5*((x.p+y.p)*abs(x.q-y.q)).sum(1)),w@abs((x.p*x.q-y.p*y.q).sum(1))])
        cfg['metrics'].append(dict(tv=[stats[1]/stats[0]],absQ=[stats[2]/stats[0]],absV=[stats[3]/stats[0]],tsIP_osOOP=cross(tx,os),osIP_tsOOP=cross(os,tx)))
        print(c['id'],t, 'dcfr / OS gap (%), EV delta, TV(pp)',T['nash']*100/g.P,O['nash']*100/g.P,T['ip']-O['ip'],stats[1]*100/stats[0],flush=True)
        trail.append([a,b])
    def snap(x,i):
        return dict(p=x.p[i].tolist(),q=x.q[i].tolist(),reach=x.reach[i])
    calls=0
    for k,(s,z,moves,hist) in g.menu.items():
        for i,h in enumerate(g.H[s]):
            # Only seats that can actually reach the node at every checkpoint.
            if min(r[k].reach[i] for xs in trail for r in xs)<=0:continue
            w=(g.W[i,:] if s==0 else g.W[:,i])*trail[-1][0][k].opp
            post=w/w.sum()
            pot=g.P+sum(z)
            if 'c' in moves or ('x' in moves and s==0):
                eq=g.eq[i,:] if s==0 else 1-g.eq[:,i]
                due=max(z)-z[s]
                expected=(pot+due)*np.dot(post,eq)-due
                assert abs(expected-trail[-1][0][k].q[i,0])<1.e-9
                calls+=1
            cfg['spots'].append(dict(id=k+'-'+h,board=c['board'],hand=h,seat=['IP','OOP'][s],history=hist,actions=moves,pot=pot,ts=[snap(x[0][k],i) for x in trail],os=[snap(x[1][k],i) for x in trail]))
    print('closed EV checked',calls,flush=True)
    return cfg
def make_post(g,rows):
    # Avoid duplicating O(range size) vectors over tens of thousands of candidates.
    t=g.c['steps'][-1]
    T=table(g,'dcfr_',t)
    _,nodes=audit(g,T)
    posts={}
    for row in rows:
        k,h=row['id'].split('-')
        s=g.menu[k][0]
        i=g.H[s].index(h)
        w=(g.W[i,:] if s==0 else g.W[:,i])*nodes[k].opp
        p=w/w.sum()
        posts[row['id']]=p.tolist()
    return posts
if __name__=='__main__':
    ap=argparse.ArgumentParser()
    ap.add_argument('destination',type=Path)
    ap.add_argument('keys',nargs='*')
    args=ap.parse_args()
    args.destination.mkdir(parents=True,exist_ok=True)
    for key in args.keys or list(GAMES):
        cfg=compute(Flop(key))
        (args.destination/(key+'.json')).write_text(json.dumps(cfg,allow_nan=False,separators=(',',':')))
