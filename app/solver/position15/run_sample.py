"""From solver/position15, put command-line output snapshots in a separate directory supplied with --tx."""
from sample import *
from weighted_efg import Native
from weighted_score import decode,audit,load
import argparse,subprocess,tempfile,numpy as np
from run_spiel import Native as FlopNative
import pyspiel
def os_solve(g,target):
    ng=Native(g,merge=True)
    print('sample',ng.meta,flush=True)
    ng.count=[max(int(a.max()) for k,a in ng.maps.items() if g.menu[k][0]==s) for s in (0,1)]
    ng.sizes=np.zeros(sum(ng.count),np.int32)
    for k,(s,d,_,a,_) in g.menu.items():
        ids=ng.maps[k]
        ng.sizes[ids[ids>0]-1+sum(ng.count[:s])]=len(a)
    ng.nodes=ng.meta['nodes']
    ng.offset=np.cumsum(ng.sizes)-ng.sizes
    def expand(f):
        v={};vals=np.fromfile(f,dtype='<f8')
        for k,(s,d,_,a,_) in g.menu.items():
            ii=ng.maps[k]
            tab=np.zeros(ii.shape+(len(a),))
            ind=ii[ii>0]-1+sum(ng.count[:s])
            tab[ii>0]=vals[ng.offset[ind][:,None]+np.arange(len(a))]
            v[k]=tab[ng.ids[d]]
            v[k][ng.ids[d]<0]=0
        return v
    with tempfile.TemporaryDirectory() as temp:
        f=Path(temp)/'tree.bin'
        FlopNative.extract(ng,f)
        proc=subprocess.Popen([str(Path.cwd()/'dense15'),str(f),temp+'/step','5',*map(str,g.cfg['steps'])])
        ref=pyspiel.CFRPlusSolver(ng.game)
        for _ in range(5):ref.evaluate_and_update_policy()
        checked=ng.expand(ref.tabular_average_policy())
        assert proc.wait()==0
        ch=expand(temp+'/step5.bin')
        err=max(float(abs(checked[k]-ch[k]).max()) for k in ch)
        assert err<1.e-8
        print('native early check',err,flush=True)
        for step in g.cfg['steps']:
            x=expand(temp+'/step%d.bin'%step)
            np.savez_compressed(target/f'os{step}.npz',**x)
        native=ng.native_value(x)
        print('native end',native,flush=True)
        (target/'os_native.json').write_text(json.dumps(dict(**ng.meta,maxPolicyDiff=err,directSteps=5,final=native),indent=2))
def run(g,target):
    c=g.cfg
    cfg=dict(id=c['id'],pot=g.P,stack=g.S,board=c['board'],ip=g.H[0],oop=g.H[1],seats=c['seats'],scenario=c['scenario'],mode='sample',bets=c['sizes'],raises=[[x] for x in c['raise']],steps=c['steps'],tsEngine='dcfr',pairs=len(g.pairs),infosets=g.infos(),ts=[],os=[],metrics=[],wip=c['wip'],woop=c['woop'],title=c['id'],context='',spots=[])
    D=[]
    for t in c['steps']:
        tv=load(g,target/f'dcfr_{t}.npz')
        ov=load(g,target/f'os{t}.npz')
        T,a=audit(g,tv);O,b=audit(g,ov)
        if t==c['steps'][-1]:
            n=json.loads((target/'os_native.json').read_text())['final']
            assert max(abs(n[q]-O[q]) for q in ('ip','nash'))<1.e-8
        cfg['ts'].append(T);cfg['os'].append(O)
        def cross(x,y):
            return audit(g,{k:x[k] if s==0 else y[k] for k,(s,*_) in g.menu.items()},False)[0]['ip']
        stats=np.zeros((3,4))
        for k,(s,d,*_) in g.menu.items():
            x,y=a[k],b[k]
            w=np.minimum(x.reach,y.reach)
            vs=[np.ones_like(w),.5*abs(x.p-y.p).sum(2),.5*((x.p+y.p)*abs(x.q-y.q)).sum(2),abs((x.p*x.q-y.p*y.q).sum(2))]
            stats[d]+=[(w*v).sum() for v in vs]
        cfg['metrics'].append(dict(tv=(stats[:,1]/stats[:,0]).tolist(),absQ=(stats[:,2]/stats[:,0]).tolist(),absV=(stats[:,3]/stats[:,0]).tolist(),tsIP_osOOP=cross(tv,ov),osIP_tsOOP=cross(ov,tv)))
        print(t,T['pct'],O['pct'],flush=True)
        D.append([{k:r for k,r in nodes.items() if not g.menu[k][1]} for nodes in (a,b)])
    def snap(x,i):return dict(p=x.p[0,i].tolist(),q=x.q[0,i].tolist(),reach=x.reach[0,i])
    for k,(s,d,z,a,hist) in g.menu.items():
        if d:continue
        for i,h in enumerate(g.H[s]):
            if min(x[k].reach[0,i] for items in D for x in items)<=0:continue
            cfg['spots'].append(dict(id=k+'-'+h,board=c['board'],hand=h,seat=['IP','OOP'][s],history=hist,actions=a,pot=g.P+sum(z),ts=[snap(pair[0][k],i) for pair in D],os=[snap(pair[1][k],i) for pair in D],post=D[-1][0][k].post[0,i].tolist()))
    return cfg
if __name__=='__main__':
    ap=argparse.ArgumentParser()
    ap.add_argument('--tx',type=Path)
    ap.add_argument('--os',action='store_true')
    ap.add_argument('--out',type=Path)
    args=ap.parse_args()
    target=HERE/'out'/'M40'
    target.mkdir(exist_ok=True,parents=True)
    g=Layout(sample())
    if args.os:os_solve(g,target)
    if args.tx:
        for t in g.cfg['steps']:
            v=decode(g,args.tx/f'step{t}.json')
            np.savez_compressed(target/f'dcfr_{t}.npz',**v)
    if args.out:args.out.write_text(json.dumps(run(g,target),separators=(',',':'),allow_nan=False))
