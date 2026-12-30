"""Check the published pool against exported checkpoints and independent identities."""
from layout import *
import argparse, csv, sys
import hashlib
from score import audit,load

def close(a,b,t=1e-8):
    if not abs(a-b)<t:raise AssertionError((a,b,t))
def file_digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def verify(game,each=False):
    g=Layout(SCENARIOS[game['id']]); path=Path('out')/game['id']
    assert game['pairs']==len(g.pairs)
    assert game['infosets']==g.infos()
    assert game['steps']==g.cfg['steps'] and len(game['steps'])>=3
    checked=0; river=0; topdev=0; observed=set()
    spec={(tuple(hist),d):(k,s,z,m) for k,(s,d,z,m,hist) in g.menu.items()}
    for spot in game['spots']:
        assert spot['id'] not in observed
        observed.add(spot['id'])
        pp=spot['post']
        close(sum(pp),1.)
        assert min(pp)>=0
        bb=spot['board']
        extra=bb[len(g.B):]
        assert bb[:len(g.B)]==g.B and len(set(bb))==len(bb)
        d=len(extra)
        k,s,z,m=spec[(tuple(spot['history']),d)]
        assert m==spot['actions'] and g.P+sum(z)==spot['pot'] and (('IP','OOP')[s])==spot['seat']
        ih=g.H[s].index(spot['hand'])
        ib=sum(DECK.index(c)*52**j for j,c in enumerate(reversed(extra)))
        assert g.active[d][s][ib,ih] and len(pp)==g.n[1-s]
        assert not set(bb)&cards(spot['hand'])
        for c,h in enumerate(g.H[1-s]):
            if (set(bb)|cards(spot['hand']))&cards(h):assert pp[c]==0.
        for engine in ('ts','os'):
            assert len(spot[engine])==len(game['steps'])
            for snap in spot[engine]:
                close(sum(snap['p']),1)
                assert len(snap['p'])==len(m)==len(snap['q']) and min(snap['p'])>=0.
                assert 0.<snap['reach']<=1.
                assert min(snap['q'])>=-(g.S-z[s])-1e-8
                if 'f' in m:close(snap['q'][-1],0.)
                checked+=1
        if d==g.L and ('c' in m or (s==0 and m[0]=='x')):
            # Last-street call and checkback close action. Recalculate
            # net proceeds from the saved blocker-aware range.
            w=g.w[d][ib,ih,:] if s==0 else -g.w[d][ib,:,ih]
            eq=np.dot(1+w,np.array(pp))/2.
            price=max(z)-z[s]
            expected=(spot['pot']+price)*eq-price
            obs=spot['ts'][-1]['q'][0]
            close(expected,obs)
            topdev=max(topdev,abs(expected-obs));river+=1
    result=dict(ids=len(observed),snapshots=checked,closedRiver=river,maxClosedError=topdev)
    chosen=min(('linear','dcfr'),key=lambda x:game[x][-1]['nash'])
    assert game['ts']==game[game['tsEngine']]
    if each:assert game['tsEngine']==chosen
    for engine in ('linear','dcfr','os'):
        prefix={'linear':'ts','dcfr':'dcfr_','os':'os'}[engine]
        tx=game[engine]
        for n,r in zip(game['steps'],tx):
            close(r['ip']+r['oop'],g.P)
            close(r['upper']-r['lower'],r['nash'])
            close(r['ipGain']+r['oopGain'],r['nash'])
            close(r['nash']/g.P*100,r['pct'])
            close(sum(sum(z) for z in r['attribution']),r['nash'])
            if each:
                vv=load(g,path/(prefix+str(n)+'.npz'))
                metadata=audit(g,vv,False)[0]
                close(r['ip'],metadata['ip']);close(r['nash'],metadata['nash'])
            if engine!='os':
                tdir=path/(prefix+str(n))
                raw=json.loads((tdir/'tmp_log.txt').read_text().splitlines()[-1])
                assert int(raw['iteration'])+1==n
                # Console prints half the normalized gap, using single precision.
                close(raw['exploitibility']*2,r['pct'],.00025)
                assert (tdir/'cmd.txt').read_text()==g.config(n)
    if 'old' in game:
        n=game['steps'][-1]
        prefix='v13_'+str(n)
        assert (path/prefix/'cmd.txt').read_text()==g.config(n)
        ref=audit(g,load(g,path/(prefix+'.npz')),False)[0]
        close(game['old']['ip'],ref['ip']);close(game['old']['nash'],ref['nash'])
    if 'lp' in game:
        for engine in ('linear','dcfr','os'):
            assert game[engine][-1]['lower']-1e-6<=game['lp']['ip']<=game[engine][-1]['upper']+1e-6
        assert abs(game['lp']['nash'])<1e-7
    native={}
    for f in sorted(path.glob('native_*.json')):
        r=json.loads(f.read_text())
        for engine in ('ts','dcfr','os'):
            if engine in r:
                label='linear' if engine=='ts' else engine
                close(game[label][-1]['ip'],r[engine]['ip'],1e-7)
                close(game[label][-1]['nash'],r[engine]['nash'],1e-7)
                native[label]=r[engine]['maxError']
    result['nativeError']=native
    print(game['id'],result,flush=True)
    return result

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--input',default='train-best.json')
    ap.add_argument('--all',action='store_true',help='Recompute every NPZ checkpoint')
    ap.add_argument('--out',default='metrics.json')
    args=ap.parse_args()
    src=json.loads(Path(args.input).read_text(encoding='utf8'))
    summary=[]
    for game in src:
        controls=verify(game,args.all)
        game.pop('spots')
        game.update(tests=controls,tree=json.loads((Path('out')/game['id']/'shape.json').read_text()))
        summary.append(game)
    dest=Path(args.out)
    dest.write_text(json.dumps(summary,ensure_ascii=False,indent=2),encoding='utf8')
    with dest.with_suffix('.csv').open('w',encoding='utf-8-sig',newline='') as f:
        out=csv.writer(f)
        out.writerow(['case','iteration','pairs','infosets','selected','ts_ip','os_ip','ts_gap_pct','os_gap_pct','linear_gap_pct','dcfr_gap_pct','old_ip_final','old_gap_pct_final','lp_ip','tsIP_osOOP','osIP_tsOOP','tv_flop_pp','tv_turn_pp','tv_river_pp','absQ_flop','absQ_turn','absQ_river'])
        for game in summary:
            for i,n in enumerate(game['steps']):
                tt=game['ts'][i];oo=game['os'][i];cmp=game['metrics'][i]
                old=game.get('old',{}) if i==len(game['steps'])-1 else {}
                offset=['']*(len(game['board'])-3)
                out.writerow([game['id'],n,game['pairs'],game['infosets'],game['tsEngine'],tt['ip'],oo['ip'],tt['pct'],oo['pct'],game['linear'][i]['pct'],game['dcfr'][i]['pct'],
                    old.get('ip',''),old.get('pct',''),game.get('lp',{}).get('ip',''),cmp['tsIP_osOOP'],cmp['osIP_tsOOP'],
                    *offset,*[100*x for x in cmp['tv']],*offset,*cmp['absQ']])
if __name__=='__main__':main()
