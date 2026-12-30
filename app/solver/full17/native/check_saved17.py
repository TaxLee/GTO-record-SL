"""Self-contained checks of ranges, public menus, action counts and arithmetic summaries.

The binary policy comparison must be regenerated from source for a full rerun.
"""
from native17 import *
def check(where):
    for key in ('100','200','200_100','100_200','small100','small200'):
        at=where/key
        case=json.loads((at/'case.json').read_text())
        small=key.startswith('small')
        assert case==config(*map(int,key.removeprefix('small').split('_')),small=small)
        g=Game(case)
        summary=json.loads((at/'native.json').read_text())
        assert summary['case']==case and summary['menu']==len(g.menu) and summary['legalPairs']==len(g.pairs)
        assert summary['nativeRangeOrderValid'] and summary['nativeFloat32WeightsValid']
        ranges=(at/'ranges.txt').read_text().splitlines()
        assert len(ranges)==sum(g.n)
        for s,side in enumerate(['ip','oop']):
            data=[x.split()[1:] for x in ranges if x.split()[0]==str(s)]
            assert len(data)==len(g.H[s])
            for (h,f),hold,w in zip(data,g.H[s],case['w'+side]):
                assert cards(h)==cards(hold) and np.float32(f)==np.float32(w)
        rows=(at/('native4.bin.txt' if small else 'menu.txt')).read_text().splitlines()
        assert len(rows)==len(g.menu)
        for (k,(s,d,z,A,h)),row in zip(g.menu.items(),rows):
            m=dict(x='CHECK',c='CALL',f='FOLD',b='BET ',r='RAISE ')
            tokens=row.replace('.000000','').split()
            assert tokens[:5]==list(map(str,[k,s,d,g.n[s],len(A)]))
            assert ' '.join(tokens[5:])==' '.join(m[a[0]]+a[1:] for a in A)
        if small:
            active=legal(g)
            counts=[int(sum(active[s,t].sum()*len(A) for s,t,z,A,h in g.menu.values() if t==d)) for d in range(3)]
            comp=json.loads((at/'comparison.json').read_text())
            baseline=json.loads((at/'replay_float.json').read_text())
            assert len(baseline)==3
            for control,row in zip(baseline,summary['iterations']):
                assert control['n']==row['n'] and control['nativeSha256']==row['sha256']
                assert control['count']==sum(counts) and control['nonzero']==control['maxAbs']==0
            trace=json.loads((at/'float_trace.json').read_text())
            assert len(trace)==(4 if key=='small100' else 8)
            assert len(comp)==len(summary['iterations'])==len(STEPS)
            for i,row,detail in zip(STEPS,summary['iterations'],comp):
                assert row['n']==detail['n']==i and row['sha256']==detail['nativeBinary']
                assert row['actions']==counts==[x['count'] for x in detail['streets']]
                assert max(row['normalization'])<1e-6
                assert detail['absIp']==abs(detail['native']['ip']-detail['replay']['ip'])
                assert detail['absNash']==abs(detail['native']['nash']-detail['replay']['nash'])
                for name in ('native','replay'):
                    z=detail[name]
                    assert abs(z['ip']+z['oop']-g.P)<1e-7
                    assert abs(z['upper']-z['lower']-z['nash'])<1e-7
                assert all(0<=x['tv']<=1 and 0<=x['maxAbsOnReach']<=x['maxAbs']<=1 for x in detail['streets'])
        print(key,'OK',g.n,len(g.pairs),len(g.menu))
if __name__=='__main__':check(HERE/'evidence')
