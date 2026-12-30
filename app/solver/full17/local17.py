"""Explicit conditional starting states, with no feedback to the parent profile."""
from river17 import *
sys.path.insert(0,str(ROOT/'turn'))
from turn import TurnCase
import select15
from types import SimpleNamespace
def pack(c,name,mode,counts,pairs):
    return dict(id=c['id'],title=name,mode=mode,depth=c['depth'],board=c['board'],pot=c['pot'],stack=c['stack'],
        ip=c['ip'],oop=c['oop'],wip=c['wip'],woop=c['woop'],steps=c['steps'],seats=['UTG','BB'],tsEngine='dcfr',
        bets=c['sizes'],raises=[[a] for a in c['raise']],pairs=int(pairs),counts=counts,infosets=sum(counts),
        spots=[],metrics=[],ts=[],os=[],basePost={})
def snap(row):
    p,q=np.split(row[1:],2)
    return dict(reach=float(row[0]),p=p.tolist(),q=q.tolist())
def post(dst,s,w):
    key=''.join(s['board'])+':'+('/'.join(s['history']))
    assert dst['basePost'].setdefault(key,w.tolist())==w.tolist()
def item(k,board,h,info,pot):
    who,z,acts,hist=info
    return dict(id=k+'-'+h,hand=h,actions=acts,seat=['IP','OOP'][who],history=hist,board=board,pot=pot+sum(z))
def cw(sub):
    cfg=read(sub/'case.json')
    turn=len(cfg['board'])==4
    depth=cfg['depth']
    if turn:
        t=TurnCase(sub);g=t.g
        W=np.outer(*t.weights)*t.ok;W/=W.sum()
        title=f'{depth} BB · 过牌加注后看转牌'
    else:
        g=River(cfg);W=g.w
        title=f'{depth} BB · 两次下注被跟后看河牌'
    valid={k:(s,z,a,h) for k,(s,d,z,a,h) in g.menu.items() if d==0} if turn else g.menu
    count=sum(g.n[s] for s,z,a,h in valid.values())
    x=pack(cfg,title,'resolve',[count,t.counts[2]] if turn else [count],(W>0).sum())
    x.update(parentReach=cfg['parentReach'],originHistory=cfg['originHistory'],parent=cfg['source'],
        context='以此时的范围为起点。各自从两套三街策略提取到达权重，并独立重算'+('转牌和全部合法河牌。' if turn else '本河牌的完整决策树。'))
    def load(prefix):
        if turn:
            v=View(t,prefix)
            return v.root,{k:z[0].copy() for k,z in v.rows.items()}, {k:v.weights(k,g.B)[1-r[0]] for k,r in valid.items()},None
        with np.load(sub/(prefix+'.npz')) as f:prof=dict(f)
        root,nodes=audit15.audit(g,prof)
        return root,{k:np.column_stack([r.reach,r.p,r.q]) for k,r in nodes.items()}, {k:r.opp*np.array(cfg['wip' if valid[k][0] else 'woop']) for k,r in nodes.items()},prof
    before,inherited,*_=load('inherited')
    for row in inherited.values():row[:,0]*=cfg['parentReach']
    tracks={};last=[]
    for alias,tag in [('ts','ts' if turn else 'dcfr_'),('os','os')]:
        tracks[alias]=[]
        for n in cfg['steps']:
            root,rows,posterior,profile=load(tag+str(n))
            x[alias].append(root);tracks[alias].append(rows)
        last.append(profile)
        if alias=='ts':base=posterior
    if not turn:
        v=np.zeros(4)
        for k in valid:
            a,b=[tracks[id][-1][k] for id in ['ts','os']]
            w=np.minimum(a[:,0],b[:,0])
            p,q=np.split(a[:,1:],2,axis=1);u,z=np.split(b[:,1:],2,axis=1)
            v+=np.array([w.sum(),.5*w@abs(p-u).sum(1),.5*w@((p+u)*abs(q-z)).sum(1),w@abs((p*q-u*z).sum(1))])
        def cross(seat):
            return audit15.audit(g,{k:last[int(seat!=s)][k] for k,(s,*_) in valid.items()})[0]['ip']
        x['metrics']=[dict(tv=[v[1]/v[0]],absQ=[v[2]/v[0]],absV=[v[3]/v[0]],tsIP_osOOP=cross(0),osIP_tsOOP=cross(1))]
    elif (sub/'metrics.json').exists():x['metrics']=[read(sub/'metrics.json')]
    return SimpleNamespace(g=g,W=W,x=x,menu=valid,tracks=tracks,before=before,original=inherited,post=base)
def alt_status(x,s):
    status=select15.judge(x,s)
    if status!='pass':return status
    if select15.judge({**x,**x['alternate']},{**s,**s['alt']})!='pass':return 'sensitive'
    for alias in ('ts','os'):
        a=s[alias][-1];b=s['alt'][alias][-1]
        if select15.judge(x,{**s,'ts':[a]*3,'os':[b]*3})!='pass':return 'sensitive'
    return 'pass'
def local(path):
    path=Path(path)
    a,b=[cw(path/q) for q in ['ts','os']]
    x,y=a.x,b.x
    assert x['ip']==y['ip'] and x['oop']==y['oop'] and a.menu==b.menu
    x.update(origin=int(x['parent'][2:]),alternate={k:y[k] for k in ('ts','os','parentReach','parent')},
        jointTV=float(abs(a.W-b.W).sum()/2),before=[a.before,b.before])
    counts=Counter();nominal=0;pool=[];diagnostic=[]
    for k,m in a.menu.items():
        for i,h in enumerate(a.g.H[m[0]]):
            q=item(k,x['board'],h,m,x['pot'])
            def profiles(which):return {key:[snap(group[k][i]) for group in which.tracks[key]] for key in ['ts','os']}
            q.update(**profiles(a),alt=profiles(b),original=[snap(u.original[k][i]) for u in [a,b]])
            first=select15.judge(x,q)
            nominal+=int(first=='pass')
            status=alt_status(x,q)
            counts[status]+=1
            q['status']=status
            rootreach=max(p['reach'] for p in q['original'])
            diagnostic.append([q['id'],q['seat'],h,*[p['reach'] for p in q['original']],q['ts'][-1]['reach'],q['os'][-1]['reach'],first,status])
            # Avoid scoring the same decision twice, no matter how similar the solves.
            if rootreach<1.e-5-1.e-10 and min(p['reach'] for p in q['original'])>0:pool.append((q,k))
    x['reviewed']=dict(total=sum(counts.values()),reason=dict(counts),passed=counts['pass'],nominal=nominal)
    with (path/'gate.csv').open('w',newline='') as fp:
        w=csv.writer(fp);w.writerow(['id','seat','hand','absTS','absOS','reachTS','reachOS','primary','result']);w.writerows(diagnostic)
    # Suits that never appear on the board are interchangeable. A pair has
    # no distinguished first card, so canonicalize the unordered hand as well.
    from itertools import permutations
    free=sorted(set('cdhs')-{c[1] for c in x['board']})
    maps=[str.maketrans(''.join(free),''.join(p)) for p in permutations(free)]
    def orbit(r):
        h=r[0]['hand']
        return (r[1],min(tuple(sorted((h[:2].translate(m),h[2:].translate(m)))) for m in maps))
    used=Counter();seen=set()
    x['reviewed']['eligible']=sum(1 for q,_ in pool if q['status']=='pass')
    for status,n in [('pass',32),('sensitive',3),('unstable',1),('conflict',1)]:
        candidates=[r for r in pool if r[0]['status']==status and orbit(r) not in seen]
        def group(r):
            s,k=r;h=s['hand'];return (k,h[0]+h[2],(k,int(np.argmax(s['ts'][-1]['q']))))
        def priority(r):
            k,h,act=group(r);s=r[0]
            return (used[k]*2+used[h]*5+used[act],-s['ts'][-1]['reach'])
        for _ in range(n):
            if not candidates:break
            cur=min(candidates,key=priority);seen.add(orbit(cur));candidates=[r for r in candidates if orbit(r) not in seen]
            q,k=cur;used.update(group(cur))
            x['spots'].append(q);post(x,q,a.post[k])
    save(path/'scenarios.json',x)
    print(x['id'],x['reviewed'],Counter(z['status'] for z in x['spots']),x['jointTV'],[100*z['nash']/x['pot'] for z in x['before']],[100*z[-1]['nash']/x['pot'] for z in [x['ts'],x['os'],y['ts'],y['os']]],flush=True)
    return x
if __name__=='__main__':
    for folder in sys.argv[1:]:local(folder)
