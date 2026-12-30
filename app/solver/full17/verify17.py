"""Independent release checks, using the original thresholds of 1.5 and actual legal actions."""
from local17 import *
from confirm17 import compare
import argparse, sys, math
def near(a,b,tol=1.e-7):
    assert abs(a-b)<tol,(a,b)
def record(g,s):
    if g['mode']=='resolve':
        assert all(0<x['reach']<1e-5-1e-10 for x in s['original'])
        assert s['board']==g['board']
        return alt_status(g,s)
    assert 0<=s['opponentTV']<=1+1.e-10
    x=select15.judge(g,s)
    if x=='pass' and s['opponentTV']>.1+1e-10:return 'posterior'
    if x=='pass' and g.get('osWeight'):return compare(g,s)
    return x
def check_bank(g):
    total=0
    for spot in g['spots']:
        assert record(g,spot)==spot['status']
        for group in [spot]+([spot['alt']] if spot.get('alt') else []):
            for p in ('ts','os'):
                assert len(group[p])==3
                for r in group[p]:
                    assert len(r['p'])==len(r['q'])==len(spot['actions'])
                    assert 0<r['reach']<=1 and min(r['p'])>=0
                    assert all(math.isfinite(x) for x in r['q'])
                    near(sum(r['p']),1.)
        key=''.join(spot['board'])+':'+('/'.join(spot['history']))
        hs=g['ip' if spot['seat']=='OOP' else 'oop'];post=g['basePost'][key]
        assert len(hs)==len(post) and min(post)>=0
        assert sum(w for h,w in zip(hs,post) if not cards(h)&(cards(spot['hand'])|set(spot['board'])))>0
        total+=int(spot['status']=='pass')
    return total
def run(data,web):
    games=read(web/'evData17.json')
    profiles=read(web/'analysis17.json')
    assert len(games)==6
    ids=[(g['id'],s['id']) for g in games for s in g['spots']]
    assert len(ids)==len(set(ids))
    n=0
    for ix,depth in enumerate([100,200]):
        folder=data/str(depth)
        main,turn,river=games[ix*3:ix*3+3]
        p=profiles['panels'][ix]
        c=read(folder/'case.json')
        reference=config(depth)
        for key in ['ip','oop','wip','woop','pot','stack','scenario','depth','board']:
            assert main[key]==c[key]==reference[key]
        game=Game(c)
        assert len(game.pairs)==main['pairs']==p['pairs']
        assert main['counts']==[sum([1,47,47*46][d]*game.n[s] for s,d,*_ in game.menu.values() if d==t) for t in range(3)]
        assert sum(main['counts'])==main['infosets']==p['total']==main['reviewed']['total']
        gates=read(folder/'main/gates.json')
        assert all(sum(g.values())==q for g,q in zip(gates['streets'],main['counts']))
        assert gates['streets'][2]['low']==main['counts'][2]
        assert sum(row['pass'] for row in gates['nodes'].values())==gates['passed']
        for ex in (main,turn,river):
            count=check_bank(ex)
            assert count<=ex['reviewed']['passed']
            print(ex['id'],count,'graded',len(ex['spots'])-count,'observation',flush=True)
            n+=count
        for i,e in enumerate(['ts','os']):
            name=e+str(p[e][-1]['n'])
            ref=folder/'ref'/name
            a=read(ref/'agreement.json')
            assert max(a['maxAbs'].values())<1.e-7
            assert a['checked']==sum(len(acts)*game.n[s] for s,d,z,acts,h in game.menu.values() if d==0)
            near(a['threeStreet']['ip'],main[e][-1]['ip'])
            near(a['threeStreet']['nash'],main[e][-1]['nash'])
            assert a['flopOnly']['flopNash']<=main[e][-1]['nash']+1.e-7
            assert a['checked']==p['ref'][i]['checked']
            with np.load(ref/'native.npz') as native,np.load(ref/'flop.npz') as attrs:
                for k,(s,d,z,acts,h) in game.menu.items():
                    if d:continue
                    assert abs(native[k+'_q']-attrs[k][:,1+len(acts):]).max()<1.e-7
            for x in p[e]:
                near(x['root']['upper']-x['root']['lower'],x['root']['nash'])
                near(sum(x['lead']),1.)
                for v in x['xr']+x['barrels']+x['xrSize']:near(v['mass']*v['rate'],v['net'])
                for v in x['river']+x['triple']:near(sum(v['bins']),1.)
                near(x['triple'][1]['mass'],x['barrels'][1]['net'])
            for group,title in [(turn,'turn'),(river,'river')]:
                base=folder/title/e
                spec=read(base/'case.json')
                assert spec['source']==name
                assert spec['pot']==group['pot'] and spec['stack']==group['stack']
                with (folder/title/'gate.csv').open() as f:
                    counts=Counter(r['result'] for r in csv.DictReader(f))
                assert dict(counts)==group['reviewed']['reason']
                if title=='turn':
                    assert max(read(base/'agreement.json').values())<1.e-6
                    matrix=read(base/'matrix.json')
                    assert len(matrix)==7
                    for z in matrix.values():assert max(z['error'].values())<1.e-6
                    near(matrix['inherited']['score']['nash'],group['before'][i]['nash'])
                else:
                    r=River(spec);checks=read(base/'check.json')
                    for tag in ['dcfr_','os']:
                        with np.load(base/(tag+'2000.npz')) as prof:replayed=audit15.audit(r,dict(prof))[0]
                        for k,v in checks[tag].items():near(replayed[k],v)
        for k,alias in [('tsIP_osOOP','ts'),('osIP_tsOOP','os')]:
            val=main['metrics'][0][k]
            other='os' if alias=='ts' else 'ts'
            assert main[alias][-1]['lower']-1e-7<=val<=main[other][-1]['upper']+1e-7
    for folder,key,target in [('100_200','control',200),('200_100','reverse',100)]:
        c=read(data/folder/'case.json')
        assert c['prior']==target and c['depth']==300-target
        r=config(target)
        for k in ['ip','oop','wip','woop']:assert c[k]==r[k]
        assert profiles[key]==read(data/folder/'analysis.json')
    print('OK',n,'graded',len(ids)-n,'observations')
if __name__=='__main__':
    ap=argparse.ArgumentParser()
    ap.add_argument('--data',type=Path,default=ROOT/'data')
    ap.add_argument('--web',type=Path,default=ROOT.parents[1]/'src')
    opts=ap.parse_args();run(opts.data,opts.web)
