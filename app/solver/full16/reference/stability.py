"""Native re-solve sensitivity stratified by the two original profiles' reach and disagreement."""
from run import *
from check_cf import save

def read_rows(path):
    with np.load(path,allow_pickle=False) as z:
        return {k:{tag:z[k+'_'+tag] for tag in ('q','p','reach')} for k in FLOP}

def make(ts,osdir,output):
    T=read_rows(ts/'base.npz');O=read_rows(osdir/'base.npz')
    summary=json.loads((osdir/'summary.json').read_text())
    trials={it:read_rows(osdir/f'frozen{it}.npz') for it in summary['trial']}
    assert len(trials)>0
    result={}
    for it,trial in trials.items():
        groups={'low':[],'disagree':[],'other':[]}
        for k,(_,s,actions,hist) in FLOP.items():
            pot=2*neutral+sum(COST[k])
            r,tv,dq,dl=local(T[k],O[k])
            _,change,vq,vl=local(O[k],trial[k])
            disagree=(tv>.03+1.e-10)|(dq/pot>.01+1.e-10)|(dl/pot>.005+1.e-10)
            for i in range(N[s]):
                label='low' if r[i]<1.e-5-1.e-10 else 'disagree' if disagree[i] else 'other'
                groups[label].append((k,i,r[i],change[i],vq[i]/pot,vl[i]/pot))
        stats={}
        assert sum(map(len,groups.values()))==2050
        for label,items in groups.items():
            if not items:continue
            a=np.array([v[2:] for v in items])
            ok=np.isfinite(a).all(axis=1)
            w,tv,dq,dl=a[ok].T
            aggregate=dict(count=len(items),defined=int(ok.sum()))
            if ok.any():
                aggregate.update(sumMinReach=float(w.sum()),tvOver3pp=int((tv>.03).sum()),
                    lossOverHalfPct=int((dl>.005).sum()),medianTV=float(np.median(tv)),
                    medianMaxLossChange=float(np.median(dl)),medianMaxQChange=float(np.median(dq)))
                if w.sum()>0:
                    aggregate.update(weightedTV=float(np.average(tv,weights=w)),
                        weightedMaxLossChange=float(np.average(dl,weights=w)),
                        weightedMaxQChange=float(np.average(dq,weights=w)))
                    k,i,*_=items[np.where(ok)[0][(w*dl).argmax()]]
                    _,s,actions,_=FLOP[k]
                    aggregate['maxWeightedLossChangeExample']=dict(node=k,seat=('IP','OOP')[s],
                        hand=H[s][i],actions=actions,pot=2*neutral+sum(COST[k]),
                        profiles={side:{tag:np.asarray(obj[k][tag][i]).tolist() for tag in ('q','p','reach')}
                                  for side,obj in [('T',T),('O',O),('frozen',trial)]})
            stats[label]=aggregate
        result[it]=stats
    save(output/'stability.json',dict(diagnosticOnly=True,baseline=summary['base']['pyspiel'],
                trial={it:info['pyspiel'] for it,info in summary['trial'].items()},groups=result))
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('ts',type=Path)
    p.add_argument('osdir',type=Path)
    p.add_argument('--output',type=Path,default=Path('.'))
    make(**vars(p.parse_args()))
