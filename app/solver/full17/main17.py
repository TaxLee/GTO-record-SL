"""Admission and case selection. Score only private decision states with robust action EVs."""
from local17 import *
import measure16
def assess(c,X,dest,targets=(48,72)):
    dst=Path(dest)
    dst.mkdir(parents=True,exist_ok=True)
    full=c.g
    case=c.c
    labels=list(measure16.LABELS)
    z=pack(case,str(case['depth'])+' BB · 三街完整范围','depth',c.counts,len(full.pairs))
    z.update(scenario=case['scenario'],context='UTG 开至 2.5 BB，BB 再加到 11 BB，UTG 跟注。保留全部正权重组合，按有序发牌概率计算后续街。')
    for alias,steps,indices in zip(['ts','os'],['steps','osSteps'],X):
        z[steps]=[int(q.name[2:]) for q in indices]
        z[alias]=[q.root for q in indices]
    window=[q for r in X for q in r[-3:]]
    assert len(window)==6 and len(X[0])==len(X[1])
    maxgap=max(z[key][-1]['nash'] for key in ['ts','os'])/full.P
    counts=np.zeros((3,len(labels)),int)
    nodes={};choices=[[],[]]
    def classify(k):
        side,d,paid,actions,hist=c.menu[k]
        if d==2:
            maxes=[w.stats[k]['maxReach'] for w in window]
            assert min(maxes)<1e-5-1e-10,(k,maxes)
            arr=np.zeros(len(labels),int)
            arr[1]=int(c.mult[d]@c.maps[f'valid{side}{d}'].sum(1))
            return arr
        evidence=[v.rows[k] for v in window]
        prob=np.minimum.reduce([r[:,:,0] for r in evidence])
        status=measure16.classify(evidence,c.g.P+sum(paid),maxgap)
        valid=c.maps[f'valid{side}{d}']
        weights=np.broadcast_to(c.mult[d][:,None],valid.shape)
        arr=np.bincount(status[valid],weights=weights[valid],minlength=len(labels)).astype(int)
        for b in range(len(valid)):
            for state in range(len(labels)):
                # Bound memory for observations only. All valid candidates were checked above.
                ii=np.flatnonzero((status[b]==state)&valid[b]&(prob[b]>0))
                if state and len(ii)>5:ii=ii[np.argsort(-prob[b,ii])[:5]]
                for i in ii:choices[d].append((labels[state],float(prob[b,i]),k,b,int(i)))
        return arr
    for k,row in c.menu.items():
        a=classify(k)
        counts[row[1]]+=a;nodes[k]=dict(zip(labels,a.tolist()))
    assert counts.sum(axis=1).tolist()==c.counts
    z['reviewed']=dict(total=sum(c.counts),passed=int(counts[:,0].sum()),streets=[dict(zip(labels,x.tolist())) for x in counts])
    save(dst/'gates.json',dict(**z['reviewed'],nodes=nodes))
    def make(t):
        status,reach,k,b,i=t
        who,d,paid,acts,hist=c.menu[k]
        board=c.board(d,b)
        q=item(k+'-'+str(b),board,c.H[who][i],(who,paid,acts,hist),full.P)
        for label,track in zip(('ts','os'),X):q[label]=[snap(u.rows[k][b,i]) for u in track]
        assert select15.judge(z,q)==status,(q,status)
        enemy=1-who
        eligible=np.array([not cards(q['hand'])&cards(h) for h in c.H[enemy]])
        posteriors=[]
        for v in [X[0][-1],X[1][-1]]:
            r=v.weights(k,board)
            if not posteriors:post(z,q,r[enemy])
            valid=r[enemy]*eligible
            assert abs(r[who][i]*valid.sum()/c.mass/c.g.ways[d]-v.rows[k][b,i,0])<1e-11
            posteriors.append(valid/valid.sum())
        q['opponentTV']=float(.5*abs(posteriors[0]-posteriors[1]).sum())
        q['status']='posterior' if status=='pass' and q['opponentTV']>.10+1.e-10 else status
        return q
    from itertools import permutations
    transforms=[str.maketrans('cdh',''.join(p)) for p in permutations('cdh')]
    used=Counter();seen=set(); postHeld=0
    for d,options in enumerate(choices):
        for flag,target in [('pass',targets[d]),('low',2),('gap',2),('unstable',2),('border',1),('conflict',2)]:
            groups={}
            for opt in sorted(options,key=lambda t:-t[1]):
                if flag!=opt[0]:continue
                _,_,k,b,i=opt
                h=full.H[c.menu[k][0]][i];board=c.board(d,b)
                orbit=(k,min((''.join(board).translate(m),*sorted([h[:2].translate(m),h[2:].translate(m)])) for m in transforms))
                if orbit in seen:continue
                cat=h[0]+h[2]+str(h[1]==h[3])
                tag=(k,b,cat,int(np.argmax(X[0][-1].rows[k][b,i,1+len(c.menu[k][3]):])))
                groups.setdefault(tag,(opt,orbit))
            def weight(tag):
                k,b,h,j=tag
                return 2*used[k]+used[(k,j)]+3*used[h]+used[(d,b)],-groups[tag][0][1]
            added=0
            while added<target and groups:
                tag=min(groups,key=weight)
                opt,orbit=groups.pop(tag)
                if orbit in seen:continue
                q=make(opt);seen.add(orbit)
                if q['status']=='posterior':
                    postHeld+=1
                    if postHeld<=2:z['spots'].append(q)
                    continue
                z['spots'].append(q);added+=1
                k,b,h,j=tag;used.update([k,(d,b),h,(k,j)])
    z['reviewed']['extraHeld']=postHeld
    print(z['id'], 'percent',maxgap*100,counts.tolist(),'selection',Counter((len(s['board']),s['status']) for s in z['spots']),flush=True)
    return z
def main(folder,tssteps,ossteps,dest):
    c=Case(folder)
    dest=Path(dest);dest.mkdir(exist_ok=True,parents=True)
    X=[[View(c,prefix+str(n),raw=n==seq[-1]) for n in seq] for seq,prefix in [(tssteps,'ts'),(ossteps,'os')]]
    z=assess(c,X,dest)
    data=dict(id=c.c['id'],depth=c.c['depth'],prior=c.c['prior'],combos=c.g.n,pairs=len(c.g.pairs),total=sum(c.counts),paths=len(c.menu))
    for key,views in zip(('ts','os'),X):
        data[key]=[dict(n=int(v.name[2:]),**analyze(v)) for v in views]
    pair=c.dir/(X[0][-1].name+'_'+X[1][-1].name+'.json')
    if pair.exists():z['metrics']=[read(pair)]
    save(dest/'scenarios.json',z)
    save(dest/'analysis.json',data)
    with (dest/'lines.csv').open('w',newline='') as f:
        wr=csv.writer(f);wr.writerow(['profile','path','history','actor','street','pot','action','reach','frequency','reach_and_act','V','best_response_contribution','equity_low','equity_mid','equity_high'])
        for views in X:
            for v in views:
                for k,(s,d,paid,acts,hist) in c.menu.items():
                    info=v.stats[k];p=info['mass']
                    for j,m in enumerate(acts):
                        n=info['act'][j]
                        bins=[ratio(y,n) for y in info['hist'][j]] if d==2 and acts[0]=='x' else [None]*3
                        wr.writerow([v.name,k,'/'.join(hist),c.c['seats'][s],d+3,c.g.P+sum(paid),m,p,ratio(n,p),n,ratio(info['v'],p),info['loss'],*bins])
    return z
if __name__=='__main__':
    integers=lambda x:list(map(int,x.split(',')))
    main(sys.argv[1],integers(sys.argv[2]),integers(sys.argv[3]),sys.argv[4])
