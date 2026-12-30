"""Keep the selectors aligned with src/evLogic.ts. Scores are recalculated at runtime."""
from audit15 import *
from collections import Counter
import math
LABELS={'U40':'UTG 对 BB · 40 BB','C100':'CO 对 BTN · 100 BB','H200':'HJ 对 SB · 200 BB','B100':'BTN 对 BB · 100 BB','M40':'HJ 对 BB · 40 BB','deepQ':'Q 高三街 · 延长求解'}
def judge(g,s):
    rows=[s['ts'],s['os']]
    if min(t['reach'] for r in rows for t in r[-3:])<1.e-5-1.e-10:return 'low'
    if max(g[k][-1]['nash'] for k in ('ts','os'))/g['pot']>.001+1.e-10:return 'gap'
    def losses(x):
        m=max(x['q']);return [m-q for q in x['q']]
    def diff(a,b):
        tv=sum(abs(i-j) for i,j in zip(a['p'],b['p']))/2
        dq=max(abs(i-j) for i,j in zip(a['q'],b['q']))/s['pot']
        dl=max(abs(i-j) for i,j in zip(losses(a),losses(b)))/s['pot']
        return tv>.03+1.e-10 or dq>.01+1.e-10 or dl>.005+1.e-10
    if any(diff(r[z-1],r[z]) for r in rows for z in (-2,-1)):return 'unstable'
    if diff(rows[0][-1],rows[1][-1]):return 'conflict'
    flags=[[x<=.005*s['pot']+1.e-10 for x in losses(y)] for r in rows for y in r[-3:]]
    if any(x!=flags[0] for x in flags):return 'border'
    return 'pass'
def select(g):
    k=g['id']
    closed=g.get('mode')=='closed'
    if k=='deepQ':
        g['mode']='extended'
        g['context']='沿用 1.4 的 6 × 6 等权范围、半池下注和全下加注，继续求解完整三街。400 轮仅用作历史对照。'
    elif not closed:
        g['context']='从双方带权的 3-bet 范围各取 5 个指定组合，保留原始翻前权重后重新归一化。允许三街下注，转牌 2/3 池、河牌满池，均受后手限制。'
    else:
        g['context']='按翻前路径保留全部正权组合。只允许在翻牌下注和加注。翻牌行动结束后发完转河牌，双方不再下注。'
    g['title']=LABELS[k]
    rows=g['spots']
    labels={s['id']:judge(g,s) for s in rows}
    hist=Counter(labels.values())
    g['reviewed']=dict(total=len(rows),passed=hist['pass'],reason=dict(hist))
    if closed:
        game=Flop(k)
        # A change of suit within a board automorphism does not constitute a new exercise.
        orbitId={pos:dict(zip(H,ids)) for pos,H,ids in zip(['IP','OOP'],game.H,game.ids)}
        def keys(s):
            a=s['ts'][-1];h=s['hand']
            hi=max(range(len(a['q'])),key=a['q'].__getitem__)
            loss2=(max(a['q'])-sorted(a['q'])[-2])/s['pot']
            return (s['seat'],tuple(s['history']),s['actions'][hi][0],h[0]+h[2]+str(h[1]==h[3]),'near' if loss2<=.005 else 'small' if loss2<.04 else 'clear', 'first' if not s['history'] else 'checked' if s['history']==['x'] else 'bet' if s['history'][-1][0]=='b' else 'raised')
        at={r['id']:keys(r) for r in rows}
        selected=[];seen=set();counters=[Counter() for _ in range(6)]
        def take(values,n):
            def priority(x):
                return sum(counter[v]*w for counter,v,w in zip(counters,at[x['id']],[3,4,3,6,1,4]))-math.log10(max(1.e-15,x['ts'][-1]['reach']))
            def orbit(x):return (tuple(x['history']),x['seat'],int(orbitId[x['seat']][x['hand']]))
            reps={}
            for r in values:
                key=orbit(r)
                if key not in seen and (key not in reps or r['ts'][-1]['reach']>reps[key]['ts'][-1]['reach']):reps[key]=r
            for i in range(min(n,len(reps))):
                r=min(reps.values(),key=priority)
                selected.append(r)
                seen.add(orbit(r)); del reps[orbit(r)]
                for counter,v in zip(counters,at[r['id']]):counter[v]+=1
        passing=[s for s in rows if labels[s['id']]=='pass']
        take(passing,64)
        for label in ['unstable','low','conflict','border','gap']:
            take([s for s in rows if labels[s['id']]==label],2)
        pp=make_post(game,selected)
        # One blocker-free posterior per public history is sufficient.
        _,traces=audit(game,table(game,'dcfr_',game.c['steps'][-1]))
        bases=g['basePost']={}
        for s in selected:
            node=s['id'].split('-')[0]
            opp=1 if s['seat']=='IP' else 0
            vector=traces[node].opp*np.array(g['woop' if opp else 'wip'])
            bases['/'.join(s['history'])]=vector.tolist()
            m=np.array([not set(split(s['hand']))&set(split(h)) for h in game.H[opp]])
            p=vector*m
            assert abs(p/p.sum()-np.array(pp[s['id']])).max()<1.e-10
        g['spots']=selected
    for s in g['spots']:s['status']=labels[s['id']]
    valid=[s for s in g['spots'] if s['status']=='pass']
    print(k,dict(hist),len(valid),'/',len(g['spots']),Counter((x['seat'],len(x['history'])) for x in valid),flush=True)
    return g
if __name__=='__main__':
    ap=argparse.ArgumentParser()
    ap.add_argument('work',type=Path)
    ap.add_argument('output',type=Path)
    ap.add_argument('keys',nargs='*')
    args=ap.parse_args()
    results=[]
    for key in args.keys or ['U40','C100','H200','B100','M40','deepQ']:
        g=json.loads((args.work/(key+'.json')).read_text())
        if key=='M40':
            closed=json.loads((args.work/'M40C.json').read_text())
            for field in ('pot','stack','board','ip','oop','wip','woop','steps','pairs'):
                assert g[field]==closed[field],field
            assert {s['id']:s['actions'] for s in closed['spots']}=={s['id']:s['actions'] for s in g['spots']}
            def root(game):
                return next(s for s in game['spots'] if not s['history'] and s['hand']=='Ac5c')
            a,b=root(closed),root(g)
            j=a['actions'].index('b68')
            node=dict(hand=a['hand'],history=[],action=j,closed=a['ts'][-1]['p'][j],open=b['ts'][-1]['p'][j],
                      closedOS=a['os'][-1]['p'][j],openOS=b['os'][-1]['p'][j])
            g['control']=dict(ts=closed['ts'][-1],os=closed['os'][-1],node=node)
        results.append(select(g if isinstance(g,dict) else g[0]))
    args.output.write_text(json.dumps(results,allow_nan=False,separators=(',',':'),ensure_ascii=False)+'\n')
