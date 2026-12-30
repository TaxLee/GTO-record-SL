"""Rebuild the never-scored constrained-LP counterexample. Requires three native profile pairs."""
from eval_tree import *
import json
bound=next(x for x in json.load(open('lp_bounds.json'))['rows'] if x['path']=='t2' and x['hand']=='AsQs' and x['act']=='c')
limits=dict(index=0,min=bound['min']['frequency'],max=bound['max']['frequency'])
g=dict(id='anchor',title='原例与 LP · 收敛反例',context='Q 高双黑桃面。双方各有两组手牌，沿用三街验证的下注与加注菜单。仅用于检查收敛。',board=list(B),pot=P,stack=S,ip=list(H[0]),oop=list(H[1]),pairs=4,steps=[50,200,401],infosets=409304,bets=[[33.333333,75]]*3,raises=[[40,80]]*3,ts=[],os=[],metrics=[],old=json.load(open('../flop-regression-14.json'))['ts13']['arrayAudit'],lp={'ip':60+json.load(open('lp_metadata.json'))['ip_centered'],'nash':json.load(open('lp_metadata.json'))['nashconv']})
spot=dict(id='t2',seat='IP',board=list(B),hand='AsQs',history=['b90'],pot=210,actions=['c','r150','f'],ts=[],os=[],bounds=limits)
def mixed(t,o):return audit({k:t[k] if v[0]==0 else o[k] for k,v in TREE.items()},False)[0]['ip']
for step in g['steps']:
    t=load('ts_'+str(step))
    o=load('full_'+str(step))
    models=[]
    for engine,pol in [('ts',t),('os',o)]:
        stats,detail=audit(pol)
        g[engine].append(stats)
        models.append(detail)
        info=detail['t2']
        spot[engine].append(dict(p=info.p[0,0].tolist(),q=info.q[0,0].tolist(),reach=info.reach[0,0]))
        if engine=='ts':spot['post']=info.belief[0,0].tolist()
    m=np.zeros((3,4))
    for k,v in TREE.items():
        a,b=(x[k] for x in models)
        w=np.minimum(a.reach,b.reach)
        m[v[1]]+=np.array([w.sum(),(w*abs(a.p-b.p).sum(-1)/2).sum(),(w*((a.p+b.p)*abs(a.q-b.q)/2).sum(-1)).sum(),(w*abs(a.v-b.v)).sum()])
    g['metrics'].append(dict(tv=(m[:,1]/m[:,0]).tolist(),absQ=(m[:,2]/m[:,0]).tolist(),absV=(m[:,3]/m[:,0]).tolist(),tsIP_osOOP=mixed(t,o), osIP_tsOOP=mixed(o,t)))
    print(step,g['ts'][-1]['pct'],g['os'][-1]['pct'],spot['ts'][-1]['p'],flush=True)
g['spots']=[spot]
json.dump(g,open('anchor.json','w'),ensure_ascii=False,indent=2,allow_nan=False)
