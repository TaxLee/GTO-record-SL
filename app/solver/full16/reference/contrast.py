"""Attribution of two observed action-value differences, holding each street fixed in turn."""
from run import *
from check_cf import save,gzip

def read(dest):
    with np.load(dest/'inputs.npz',allow_pickle=False) as source:
        return {k:source[k] for k in FLOP},{k:source[k] for k in CUT+ALLIN}

def compute(ts,osdir,output,reach_floor):
    tx,txterm=read(ts)
    os,osterm=read(osdir)
    combos={'TT':(tx,txterm),'TO':(tx,osterm),'OT':(os,txterm),'OO':(os,osterm)}
    # First index = flop policy of both players; second = both players' later policies.
    values={k:summarize(*pair) for k,pair in combos.items()}
    meta={k:r for k,(r,d) in values.items()}
    tt,to,ot,oo=[d for r,d in values.values()]
    rows=[]
    with gzip.open(output/'substitution.csv.gz','wt',newline='',encoding='utf8') as f:
        table=csv.writer(f)
        table.writerow(['node','seat','hand','action','current_pot','min_reach','TV','p_T','p_O',
                        'Q_TT','Q_TO','Q_OT','Q_OO','Q_flop_component','Q_later_component',
                        'loss_TT','loss_TO','loss_OT','loss_OO','loss_flop_component','loss_later_component'])
        for k,(_,s,a,hist) in FLOP.items():
            pot=2*neutral+sum(COST[k])
            reach,tv,dq,dl=local(tt[k],oo[k])
            qs=np.array([r[k]['q'] for r in (tt,to,ot,oo)])
            ls=qs.max(axis=2,keepdims=True)-qs
            def split(y):
                flop=.5*((y[0]-y[2])+(y[1]-y[3]))
                later=.5*((y[0]-y[1])+(y[2]-y[3]))
                assert np.allclose(flop+later,y[0]-y[3],atol=1.e-10,equal_nan=True)
                return np.concatenate([y,flop[None],later[None]],axis=0)
            q=split(qs)
            l=split(ls)
            for i,hand in enumerate(H[s]):
                for j,act in enumerate(a):
                    table.writerow([k,('IP','OOP')[s],hand,act,pot,reach[i],tv[i],
                                    tt[k]['p'][i,j],oo[k]['p'][i,j],*q[:,i,j],*l[:,i,j]])
                rows.append((k,i,reach[i],tv[i],dq[i]/pot,dl[i]/pot,
                             abs(q[-2,i]).max()/pot,abs(q[-1,i]).max()/pot,
                             abs(l[-2,i]).max()/pot,abs(l[-1,i]).max()/pot))
    def describe(block):
        a=np.array([r[2:] for r in block])
        if not len(a):return dict(count=0)
        ok=np.isfinite(a).all(axis=1)
        if not ok.any():return dict(count=len(a),finite=0)
        w=a[ok,0];tv=a[ok,1];q=a[ok,2];loss=a[ok,3]
        avg=np.average(a[ok,1:],axis=0,weights=w) if w.sum()>0 else None
        labels=['TV','maxAbsQ','maxAbsLoss','maxAbsQFlop','maxAbsQLater','maxAbsLossFlop','maxAbsLossLater']
        weighted=dict(zip(labels,avg.tolist())) if avg is not None else None
        return dict(count=len(a),finite=int(ok.sum()),sumMinReach=float(w.sum()),weighted=weighted,
                    tvOver3pp=int((tv>.03).sum()),qOver1pct=int((q>.01).sum()),lossOverHalfPct=int((loss>.005).sum()),
                    tvOver3ppAndLossAtMostHalfPct=int(((tv>.03)&(loss<=.005)).sum()))
    result=dict(diagnosticOnly=True,reachFloor=reach_floor,root=meta,
                overall=describe(rows),below=describe([r for r in rows if r[2]<reach_floor]),
                atLeast=describe([r for r in rows if r[2]>=reach_floor]),
                byNode={k:describe([r for r in rows if r[0]==k]) for k in FLOP})
    save(output/'substitution.json',result)
    print(json.dumps(result['overall'],indent=2))
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('ts',type=Path)
    p.add_argument('osdir',type=Path)
    p.add_argument('--output',type=Path,default=Path('.'))
    p.add_argument('--reach-floor',type=float,default=1.e-5)
    compute(**vars(p.parse_args()))
