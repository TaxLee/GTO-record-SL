"""Policy readers, exact reach reconstruction, aggregated depth metrics."""
from prepare17 import *
import numpy as np, csv
from collections import Counter
def read(f):return json.loads(Path(f).read_text())
def save(f,x):Path(f).write_text(json.dumps(x,ensure_ascii=False,allow_nan=False,separators=(',',':'))+'\n')
def ratio(a,b):return float(a/b) if b>0 else None
class Case:
    def __init__(self,folder):
        self.dir=Path(folder)
        self.c=read(self.dir/'case.json')
        self.g=g=Game(self.c);self.menu=g.menu;self.H=g.H
        self.meta=m=read(self.dir/'meta.json');self.maps=w=dict(np.load(self.dir/'map.npz'))
        assert m['keys']==list(g.menu)
        self.rep=[];self.mult=[]
        for d,N in enumerate(m['classes']):
            rep=np.array([np.flatnonzero((w['id'+str(d)]==i)&(w['perm'+str(d)]==0))[0] for i in range(N)])
            self.rep.append(rep)
            self.mult.append(np.bincount(w['id'+str(d)][w['id'+str(d)]>=0]))
        self.offsets={};self.shapes={};sz=0
        counts=[0]*3
        for k,(s,d,z,a,h) in g.menu.items():
            self.offsets[k]=sz
            self.shapes[k]=(m['classes'][d],len(a),g.n[s])
            sz+=int(np.prod(self.shapes[k]))
            counts[d]+=int(self.mult[d]@w[f'valid{s}{d}'].sum(axis=1))
        assert counts==[sum((1,47,47*46)[t]*g.n[s] for s,t,*_ in g.menu.values() if t==r) for r in range(3)]
        self.counts=counts
        self.weights=[np.array(self.c[k]) for k in ['wip','woop']]
        self.ok=np.array([[not cards(h)&cards(k) for k in g.H[1]] for h in g.H[0]])
        self.mass=float(self.weights[0]@self.ok@self.weights[1])
    def board(self,d,b):return self.g.board(self.rep[d][b],d)
    def shape(self,k):return self.shapes[k]
class View:
    def __init__(self,c,name,raw=True,values=True):
        self.case=c;self.name=name;self.dir=c.dir
        self.p={}
        if raw:
            flat=np.memmap(c.dir/(name+'.bin'),dtype='<f8',mode='r')
            for k,shape in c.shapes.items():
                start=c.offsets[k]
                self.p[k]=flat[start:start+np.prod(shape)].reshape(shape).transpose(0,2,1)
        if not values:return
        self.rows={};self.stats={}
        tab=np.memmap(c.dir/(name+'.rows'),mode='r',dtype='<f8');start=0
        with (c.dir/(name+'.txt')).open() as f:
            ip,lo,hi,gap,norm,*gains=map(float,next(f).split())
            assert min(ip-lo,hi-ip)>-1e-7 and abs(hi-lo-gap)<1e-7 and abs(c.mass-norm)<1e-6
            self.root=dict(ip=ip,lower=lo,upper=hi,nash=gap,gains=[gains[:3],gains[3:]])
            for k,(s,d,z,a,h) in c.menu.items():
                mass,mx,loss,v,*data=map(float,next(f).split())
                stats=np.array(data).reshape(len(a),5)
                assert abs(stats[:,0].sum()-mass)<1e-9
                self.stats[k]=dict(mass=mass,maxReach=mx,loss=loss,v=v,act=stats[:,0].tolist(),hist=stats[:,2:].tolist(),equity=stats[:,1].tolist())
                if d<2:
                    C,N,M=c.shapes[k];size=C*M*(1+2*N)
                    self.rows[k]=tab[start:start+size].reshape(C,M,1+2*N)
                    start+=size
                    assert abs(c.mult[d]@self.rows[k][:,:,0].sum(1)-mass)<1e-9
        assert start==len(tab)
    def policy(self,k,public):
        c=self.case
        s,d,z,a,h=c.menu[k]
        j=0
        for card in public[3:d+3]:j=j*52+DECK.index(card)
        p=c.maps['perm'+str(d)][j];ix=c.maps['id'+str(d)][j]
        assert ix>=0
        return self.p[k][ix,c.maps['hand'+str(s)][p]]
    def weights(self,k,public):
        c=self.case
        w=[t.copy() for t in c.weights]
        for j in range(1,len(k)):
            key=k[:j];s=c.menu[key][0]
            w[s]*=self.policy(key,public)[:,int(k[j])]
        for s in [0,1]:
            w[s]*=np.array([not cards(h)&set(public) for h in c.H[s]])
        return w
def line(view,keys,j):
    keys=[k for k in keys if k in view.stats]
    den=sum(view.stats[k]['mass'] for k in keys)
    num=sum(view.stats[k]['act'][j] for k in keys if len(view.stats[k]['act'])>j)
    return dict(rate=ratio(num,den),mass=den,net=num)
def analyze(view):
    c=view.case;S=view.stats
    outputs=dict(root=view.root)
    outputs['lead']=[line(view,['t'],i)['rate'] for i in [0,1,2]]
    outputs['barrels']=[line(view,['t10','t20'],1),line(view,['t1010','t2010'],1)]
    outputs['separate']={k:line(view,[k],1) for k in ['t10','t20','t1010','t2010']}
    def facing(s,d,z,a,h):return s==1 and len(h)>=2 and h[-2]=='x' and h[-1].startswith('b') and any(m[0]=='r' for m in a)
    outputs['xr']=[line(view,[k for k,row in c.menu.items() if row[1]==d and facing(*row)],1) for d in [0,1,2]]
    outputs['faced']=[sum(S[k]['mass'] for k,(s,e,z,a,h) in c.menu.items()
        if e==d and s==1 and len(h)>=2 and h[-2]=='x' and h[-1].startswith('b')) for d in range(3)]
    outputs['xrSize']=[line(view,[k],1) for k in ['t01','t02']]
    def group(keys):
        res=[]
        if not keys:return []
        for j in [0,1]:
            bins=sum((np.array(S[k]['hist'][j]) for k in keys),np.zeros(3));mass=float(bins.sum())
            assert abs(mass-sum(S[k]['act'][j] for k in keys))<1e-9
            if not mass:return []
            res.append(dict(mass=mass,bins=(bins/mass).tolist(),extreme=float((bins[0]+bins[2])/mass),mean=sum(S[k]['equity'][j] for k in keys)/mass))
        return res
    keys=[k for k,(s,d,z,a,h) in c.menu.items() if d==2 and s==1 and a[0]=='x']
    outputs['river']=group(keys)
    outputs['triple']=group([k for k in ('t1010','t2010') if k in keys])
    outputs['riverSizing']=[dict(pot=c.g.P+sum(c.menu[k][2]),amount=int(c.menu[k][3][1][1:]),
        raiseAllowed=any(x.startswith('r') for x in c.menu[k+'1'][3]),mix=group([k])) for k in ('t1010','t2010') if k in keys]
    outputs['highestRiver']=max(S[k]['maxReach'] for k in S if c.menu[k][1]==2)
    return outputs
if __name__=='__main__':
    c=Case(sys.argv[1]);print(c.counts)
    for name in sys.argv[2:]:
        v=View(c,name,raw=False);a=analyze(v)
        print(name,'IP',a['root']['ip'],'gap %',a['root']['nash']/.9,'lead',a['lead'],'barrels',a['barrels'],'xr',a['xr'][0],flush=True)
        save(c.dir/(name+'.json'),a)
