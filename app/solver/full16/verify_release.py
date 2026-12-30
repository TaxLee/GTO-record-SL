"""Offline checks on the published files. Full training is deliberately separate."""
from deck16 import *
import gzip
from hashlib import sha256
A=HERE/'data'
def close(x,y):
    np.testing.assert_allclose(x,y,atol=1e-8,rtol=1e-12)
def verify():
    root=HERE.parents[1]
    if (root/'SHA256SUMS').exists():
        for line in (root/'SHA256SUMS').read_text().splitlines():
            digest,name=line.split('  ',1)
            assert sha256((root/name).read_bytes()).hexdigest()==digest,name
    game,r=read(root/'src/evData16.json')
    g=Game()
    assert g.counts==game['counts'] and list(map(list,g.H))==[game['ip'],game['oop']]
    assert game['pairs']==len(g.pairs)==32452
    assert game['reviewed']['streets']==read(A/'screen400.json')['streets']
    for total,result in zip(g.counts,game['reviewed']['streets']):
        assert sum(result.values())==total
    for i,name in enumerate(['dcfr_400','os400']):
        v=read(A/(name+'.json'))
        close(v['ip']+v['oop'],g.P)
        close(v['nash'],np.sum(v['byStreet']))
        assert v['nash']/g.P<=.001
        m=game['matched'][i]
        assert m['lowerDelta']<=m['delta']<=m['upperDelta']<0
        close(m['ipOpen'],v['ip'])
        x=HERE/'reference'/name
        result=read(x/'agreement.json')
        close(result['IP']['pyspiel'],v['ip'])
        with gzip.open(x/'errors.csv.gz','rt') as f: assert sum(1 for line in f)==5331
        assert result['maxAbs']['nativeToCFQ']<1e-8
    with (A/'flop.csv').open() as f:
        rows=list(csv.DictReader(f))
        assert len(rows)==10660
        for i,m in enumerate(game['matched']):
            for line in m['nodes']:
                for j,a in enumerate(line['actions']):
                    group=[x for x in rows if x['engine']==('TS','OS')[i] and x['key']==line['id'] and x['move']==a]
                    assert group
                    for which in ['closed','open']:
                        w=[float(x[which+'Reach']) for x in group]
                        close(sum(w),line['prob'+which.title()])
                        for col,field in [('P','f'+which.title()),('Q','EV'+which)]:
                            close(np.average([float(x[which+col]) for x in group],weights=w),line[field][j])
    prec=read(A/'precision-admission.json')
    counts=Counter()
    for s in game['spots']:
        outcome=select15.judge(game,s)
        if outcome=='pass':
            rows=prec['items'][s['id']]['legacy']
            assert rows==s['precision']
            for ts in ['ts','os']:
                if select15.judge({**game,'os':prec['roots']},{**s,'ts':s[ts],'os':rows})!='pass':outcome='precision'
        assert outcome==s['status']
        counts[len(s['board']),outcome]+=1
    d=A/'local400/9s7h'
    for i,name in enumerate(['dcfr_','os']):
        src=d/name
        river=River(read(src/'case.json'))
        v=audit15.audit(river,dict(np.load(src/'inherited.npz')))[0]
        close(r['before'][i]['nash'],v['nash'])
        spec=r['alternate'] if i else r
        for j,t in enumerate(r['steps']):
            for key,prefix in [('ts','dcfr_'),('os','os')]:
                summary,data=audit15.audit(river,dict(np.load(src/f'{prefix}{t}.npz')))
                close(summary['ip'],spec[key][j]['ip'])
                close(summary['nash'],spec[key][j]['nash'])
                for s in r['spots']:
                    k,h=s['id'].split('-')
                    k0=river.H[river.menu[k][0]].index(h)
                    saved=(s['alt'] if i else s)[key][j]
                    close(saved['p'],data[k].p[k0])
                    close(saved['q'],data[k].q[k0])
                    close(saved['reach'],data[k].reach[k0])
        assert v['nash']>spec[['ts','os'][i]][-1]['nash']
    with (d/'screen.csv').open() as f: decisions=list(csv.DictReader(f))
    assert len(decisions)==r['reviewed']['total']
    assert Counter(x['alternateChecked'] for x in decisions)==r['reviewed']['reason']
    for s in r['spots']:
        assert all(x['reach']<1e-5 for x in s['original'])
        status=select15.judge(r,s)
        if status=='pass':
            if select15.judge({**r,**r['alternate']},{**s,**s['alt']})!='pass':status='sensitive'
            for key in ['ts','os']:
                if select15.judge(r,{**s,'ts':[s[key][-1]]*3,'os':[s['alt'][key][-1]]*3})!='pass':status='sensitive'
        assert status==s['status']
        counts[5,status]+=1
    assert [counts[i,'pass'] for i in (3,4,5)]==[16,63,24]
    print('OK. 10,660 action comparisons, 2 native EFG audits, 16 river profiles,',dict(counts))
if __name__=='__main__':verify()
