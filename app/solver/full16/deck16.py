"""Create a balanced selection of exact decision examples without upgrading rare parent spots."""
from measure16 import *
from collections import Counter
from river16 import River, audit15, LANE
import select15
def pack(c,kind,steps,counts):
    local=kind=='conditional'
    return dict(id=c['id'],title='UTG 对 BB · 40 BB · 完整三街' if not local else '9♠ 7♥ · 河牌条件重算',
      context='翻前 UTG 开至 2.5 BB，BB 加至 11 BB，UTG 跟注。' + ('翻牌 BB 下注 30，UTG 跟注。转牌双方过牌，以估计到达范围固定河牌起点。此处只评价河牌子博弈。' if local else '全部正权重组合参与三街。翻牌可下 1/3 或 2/3 池，转牌 2/3 池，河牌满池，受后手限制。'),
      mode=kind,board=c['board'],pot=c['pot'],stack=c['stack'],seats=['UTG','BB'],steps=steps,
      ip=c['ip'],oop=c['oop'],wip=c['wip'],woop=c['woop'],bets=c['sizes'],raises=[[v] for v in c['raise']],
      tsEngine='dcfr',infosets=sum(counts),counts=counts,ts=[],os=[],metrics=[],spots=[],basePost={})
def snap(row,i):
    p,q=np.split(row[i,1:],2)
    return dict(p=p.tolist(),q=q.tolist(),reach=row[i,0])
def snap2(y,i):
    return dict(p=y.p[i].tolist(),q=y.q[i].tolist(),reach=y.reach[i])
def key(s):return ''.join(s['board'])+':'+('/'.join(s['history']))
def postbase(dst,s,w):
    a=w.tolist()
    assert dst['basePost'].setdefault(key(s),a)==a
def make_local(work,n,deal,trial=False):
    base=work/f'local{n}'/deal
    def evaluate(eng):
        p=base/eng
        c=read(p/'case.json');g=River(c)
        c['id']='R'+deal
        x=pack(c,'conditional',c['steps'],[2*sum(g.n)])
        x['pairs']=int((g.W>0).sum())
        x['parentReach']=c['parentReach']
        seq=[[],[]]
        check=read(p/'os-native.json')
        assert max(check[str(i)] for i in [1,2,3])<1.e-8
        for j in c['steps']:
            ev=[]
            for i,name in enumerate(['dcfr_','os']):
                v=audit15.table(type('Storage',(),{'where':p}),name,j)
                root,attrs=audit15.audit(g,v)
                seq[i].append(attrs)
                x[('ts','os')[i]].append(root);ev.append(v)
            if j==c['steps'][-1]:
                assert max(abs(check['final'][k]-root[k]) for k in ['ip','nash'])<1e-7
            f=np.zeros(4)
            for k in g.menu:
                a,b=(q[-1][k] for q in seq)
                w=np.minimum(a.reach,b.reach)
                f+=np.array([w.sum(),.5*w@abs(a.p-b.p).sum(1),.5*w@((a.p+b.p)*abs(a.q-b.q)).sum(1),w@abs((a.p*a.q-b.p*b.q).sum(1))])
            cross=lambda s:audit15.audit(g,{k:ev[int(i!=s)][k] for k,(i,*_) in g.menu.items()})[0]['ip']
            x['metrics'].append(dict(tv=[f[1]/f[0]],absQ=[f[2]/f[0]],absV=[f[3]/f[0]],tsIP_osOOP=cross(0),osIP_tsOOP=cross(1)))
        return x,g,seq
    x,g,seq=evaluate('dcfr_')
    y,h,alt=evaluate('os')
    assert g.H==h.H
    x.update(alternate={k:y[k] for k in ('ts','os','parentReach')},origin=n,source='F40',originHistory=['b30','c','x','x'])
    x['jointTV']=float(.5*abs(g.W-h.W).sum())
    workgame=Game()
    own=[np.load(work/f'{r}{n}.npz') for r in ['dcfr_','os']]
    ix=DEALS.index(deal)
    # Evaluate the inherited strategy and the re-solve on exactly the same conditional prior.
    x['before']=[]
    for ei,game in enumerate((g,h)):
        v={}
        for k,(side,z,a,_) in game.menu.items():
            k0=LANE+k[1:]
            assert workgame.menu[k0][3]==a
            indices=[workgame.H[side].index(hand) for hand in game.H[side]]
            v[k]=own[ei][k0+'p'][ix,indices][None,:,:]
        pre,info=audit15.audit(game,v)
        for k,row in info.items():
            k0=LANE+k[1:]
            side=game.menu[k][0]
            indices=[workgame.H[side].index(hand) for hand in game.H[side]]
            assert np.max(abs(row.reach*game.c['parentReach']-own[ei][k0+'r'][ix,indices]))<1e-12
        np.savez_compressed(base/('dcfr_','os')[ei]/'inherited.npz',**v)
        x['before'].append(pre)
    print('inherited',x['before'],flush=True)
    tested=Counter();old=Counter();pool=[];deltas=[]
    for k,(s,z,a,hist) in g.menu.items():
        root=LANE+k[1:]
        for i,hand in enumerate(g.H[s]):
            id=k+'-'+hand; j=workgame.H[s].index(hand)
            row=dict(id=id,board=x['board'],history=hist,seat=['IP','OOP'][s],hand=hand,actions=a,pot=x['pot']+sum(z))
            for alias,idx in zip(['ts','os'],range(2)):
                row[alias]=[snap2(t[k],i) for t in seq[idx]]
            primary=select15.judge(x,row);old[primary]+=1
            row['alt']={alias:[snap2(t[k],i) for t in alt[idx]] for idx,alias in enumerate(['ts','os'])}
            row['original']=[dict(reach=float(p[root+'r'][ix,j]),q=p[root+'q'][ix,j].tolist(),p=p[root+'p'][ix,j].tolist()) for p in own]
            d=lambda i:[row[i][-1],row['alt'][i][-1]]
            reason=primary
            if reason=='pass':
                other=select15.judge(y,dict(row,**row['alt']))
                if other!='pass':reason='sensitive'
                for alias in ('ts','os'):
                    a1,b1=d(alias)
                    if select15.judge(x,{**row,'ts':[a1]*3,'os':[b1]*3})!='pass':reason='sensitive'
            tested[reason]+=1
            row['status']=reason
            deltas.append([id,hand,row['seat'],' '.join(hist) or 'start',*[a['reach'] for a in row['original']],row['ts'][-1]['reach'],row['os'][-1]['reach'],primary,reason])
            if min(v['reach'] for v in row['original'])<1.e-5 and min(v['reach'] for v in row['ts'][-3:]+row['os'][-3:])>0:pool.append(row)
    with (base/'screen.csv').open('w',newline='') as f:
        writer=csv.writer(f);writer.writerow(['id','hand','seat','riverHistory','absoluteTS','absoluteOS','localTS','localOS','fixedInput','alternateChecked']);writer.writerows(deltas)
    x['reviewed']=dict(total=sum(tested.values()),passed=tested['pass'],reason=dict(tested),nominal=old['pass'])
    seen=set()
    for status,count in [('pass',24),('sensitive',3),('unstable',1)]:
        candidates=[q for q in pool if q['status']==status];uses=Counter()
        for _ in range(count):
            if not candidates:break
            def rank(r):
                h=r['hand']
                return (uses[tuple(r['history'])]+uses[h[0]+h[2]]*2,-r['ts'][-1]['reach'])
            cur=min(candidates,key=rank);candidates.remove(cur)
            h0=cur['hand'];uses[tuple(cur['history'])]+=1;uses[h0[0]+h0[2]]+=1
            x['spots'].append(cur)
            k=cur['id'].split('-')[0]
            opponent=1-g.menu[k][0]
            postbase(x,cur,seq[0][-1][k].opp*np.array(g.c[('wip','woop')[opponent]]))
    print('local',x['jointTV'],x['reviewed'],Counter(z['status'] for z in x['spots']),flush=True)
    return x
def sticker(g,steps,files,game,dst):
    records={};samples=[[] for _ in range(3)]
    masks=[[] for _ in range(3)]
    window=[q for r in files for q in r[-3:]]
    gap=max(game[e][-1]['nash']/g.P for e in ['ts','os'])
    def row(rows,k,b):return np.column_stack([rows[k+'r'][b],rows[k+'p'][b],rows[k+'q'][b]])
    for k,(s,d,z,actions,hist) in g.menu.items():
        loc=boards(g,d)
        for b,addr in enumerate(loc):
            valid=g.active[d][s][addr]
            if not valid.any():continue
            board=g.board(addr,d)
            table=[row(w,k,b) for w in window]
            grade=classify(table,g.P+sum(z),gap)
            reach=np.minimum.reduce([t[:,0] for t in table])
            for i in np.flatnonzero(valid):
                label=LABELS[grade[i]]
                hand=g.H[s][i]
                uid=k+'-'+str(addr)+'-'+hand
                if d==0:records[k+'-'+hand]=label
                if d==2 and not label=='pass':continue
                if reach[i]<=0 or label not in ('pass','conflict','unstable','border','low','gap'):continue
                if label=='low' and reach[i]<.00000001:continue
                samples[d].append((label,reach[i],uid,k,b,i,board))
    def make(x):
        label,r,uid,k,b,i,board=x
        s,d,z,actions,hist=g.menu[k]
        q=dict(id=uid,hand=g.H[s][i],actions=actions,seat=['IP','OOP'][s],board=board,history=hist,pot=g.P+sum(z))
        for items,engine in zip(files,['ts','os']):q[engine]=[snap(row(w,k,b),i) for w in items]
        q['status']=label
        assert select15.judge(game,q)==label,(uid,label,select15.judge(game,q))
        postbase(game,q,files[0][-1][k+'w'+str(1-s)][b])
        return q
    for street,rows in enumerate(samples):
        counters=Counter();seen=set()
        for status,num in [('pass',[80,64,12][street]),('low',2),('unstable',2),('conflict',2),('border',1),('gap',1)]:
            choices=sorted([r for r in rows if r[0]==status],key=lambda x:-x[1])
            buckets={}
            for r in choices:
                label,w,uid,k,b,i,board=r
                h=uid.split('-')[-1]
                cardclass=h[0]+h[2]+str(h[1]==h[3])
                key=(k,cardclass,tuple(board))
                # Discard only genuine suit renamings including public action and board.
                canon={};shape=tuple(c if c=='s' else canon.setdefault(c,len(canon)) for c in [p[1] for p in board]+[h[1],h[3]])
                orbit=(k,cardclass,''.join(x[0] for x in board),shape)
                if orbit not in seen and key not in buckets:buckets[key]=(r,orbit)
            added=0
            while buckets and added<num:
                def priority(tag):
                    k,h,bb=tag;r=buckets[tag][0];act=int(np.argmax(files[0][-1][k+'q'][r[4],r[5]]))
                    return (3*counters[k]+5*counters[('h',h)]+2*counters[bb]+counters[(k,act)],-r[1])
                tag=min(buckets,key=priority)
                r,orb=buckets.pop(tag)
                if orb in seen:continue
                seen.add(orb)
                z=make(r)
                game['spots'].append(z)
                added+=1
                k,h,bb=tag
                for key_ in (k,('h',h),bb,(k,int(np.argmax(z['ts'][-1]['q'])))):counters[key_]+=1
        print('street',street,len(rows),Counter(x['status'] for x in game['spots'] if len(x['board'])==street+3),flush=True)
    with (dst/'flop.csv').open('w',newline='') as f:
        writer=csv.writer(f);writer.writerow(['engine','key','seat','hand','line','move','closedReach','openReach','closedP','openP','delta_pp','closedQ','openQ','deltaQ','openState'])
        game['matched']=compare_flop(g,dst,steps[-1],records,writer)
    return records
def make_full(work,steps):
    g=Game()
    x=pack(g.cfg,'full',steps,g.counts)
    x.update(pairs=len(g.pairs),scenario=g.cfg['scenario'])
    files=[[],[]]
    for n in steps:
        summary=read(work/f'summary{n}.json')
        x['metrics'].append(summary['metric'])
        for i in (0,1):
            p=path(work,i,n)
            x[('ts','os')[i]].append(read(p.with_suffix('.json')))
            with np.load(p.with_suffix('.npz')) as r:files[i].append(dict(r))
    last=steps[-1]
    x['metrics'][-1].update(read(work/f'cross{last}.json'))
    scan=read(work/f'screen{last}.json')
    x['reviewed']=dict(total=sum(g.counts),passed=sum(r['pass'] for r in scan['streets']),streets=scan['streets'])
    sticker(g,steps,files,x,work)
    return x
def save(games,where):
    where.write_text(json.dumps(games,ensure_ascii=False,allow_nan=False,separators=(',',':'))+'\n')
if __name__=='__main__':
    a=argparse.ArgumentParser();a.add_argument('work',type=Path);a.add_argument('dest',type=Path);a.add_argument('steps',type=int,nargs='+');a.add_argument('--only-full',action='store_true')
    args=a.parse_args()
    games=[make_full(args.work,args.steps)]
    if not args.only_full:games.append(make_local(args.work,args.steps[-1],'9s7h'))
    save(games,args.dest)
