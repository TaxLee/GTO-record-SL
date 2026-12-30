"""Compare the native EFG, direct matrices and author-supplied counterfactual sweep."""
from frozen import *
from argparse import ArgumentParser
import gzip

def native_rows(dest):
    # Rebuild the raw OpenSpiel rows, if they were not exported in an older run.
    with np.load(dest/'inputs.npz',allow_pickle=False) as x:
        profile={k:x[k] for k in FLOP}
        cut={k:x[k] for k in CUT+ALLIN}
    engine=Engine(profile,cut)
    score,rows=summarize(profile,cut)
    engine.action_audit(profile,rows,dest/'native.npz')

def save(path,data):
    path.write_text(json.dumps(data,allow_nan=False,indent=2)+'\n')

def store_reference(dest,prefix):
    with np.load(prefix.with_suffix('.npz'),allow_pickle=False) as cf:
        np.savez_compressed(dest/'cf.npz',**{k+'_'+tag:cf[k+x][0] for k in FLOP
                                               for x,tag in zip('pqr',['p','q','reach'])})
    save(dest/'cf.json',json.loads(prefix.with_suffix('.json').read_text()))

def report_cf(dest,source=None):
    if not (dest/'native.npz').exists():native_rows(dest)
    if source is not None:store_reference(dest,source)
    base=json.loads((dest/'summary.json').read_text())['base']
    cf=json.loads((dest/'cf.json').read_text())
    ip=[base['returns']['ip'],base['pyspiel']['ip'],cf['ip']]
    gap=float(np.ptp(ip))
    assert gap<1.e-7,(ip,gap)
    assert base['pyspiel']['flopNash']<=cf['nash']+1.e-7
    detail={}
    allrows=[]
    with np.load(dest/'base.npz',allow_pickle=False) as raw,np.load(dest/'native.npz',allow_pickle=False) as native,np.load(dest/'cf.npz',allow_pickle=False) as ext:
        for k,(_,s,acts,hist) in FLOP.items():
            q,n,c=[f[k+'_q'] for f in (raw,native,ext)]
            r,t,u=[f[k+'_reach'] for f in (raw,native,ext)]
            p,p2=[f[k+'_p'] for f in (raw,ext)]
            ok=np.isfinite(q)
            assert np.array_equal(ok,np.isfinite(n)) and not np.any((~ok)&(abs(c)>1.e-8))
            assert p.shape==q.shape==c.shape==(N[s],len(acts))
            def diff(x):return float(abs(x).max(initial=0.))
            err=dict(nativeToArrayQ=diff((n-q)[ok]),nativeToCFQ=diff((n-c)[ok]),arrayToCFQ=diff((q-c)[ok]),
                     nativeToArrayReach=diff(t-r),nativeToCFReach=diff(t-u),arrayToCFReach=diff(r-u),arrayToCFPolicy=diff(p-p2))
            detail[k]=dict(checked=int(ok.sum()),undefined=int((~ok).sum()),maxAbs=err)
            for i,hand in enumerate(H[s]):
                for j,a in enumerate(acts):
                    allrows.append([k,('IP','OOP')[s],hand,a,p[i,j],r[i],t[i],u[i],q[i,j],n[i,j],c[i,j],
                                    n[i,j]-q[i,j],n[i,j]-c[i,j],q[i,j]-c[i,j]])
    error={name:max(row['maxAbs'][name] for row in detail.values()) for name in err}
    assert len(allrows)==5330
    assert max(error.values())<1.e-7,error
    with gzip.open(dest/'errors.csv.gz','wt',newline='',encoding='utf8') as stream:
        table=csv.writer(stream)
        table.writerow(['node','seat','hand','action','action_probability','reach_array','reach_pyspiel','reach_fullCF',
                        'Q_array','Q_pyspiel','Q_fullCF','pyspiel_minus_array','pyspiel_minus_fullCF','array_minus_fullCF'])
        table.writerows(allrows)
    res=dict(diagnosticOnly=True,IP=dict(array=ip[0],pyspiel=ip[1],fullCF=ip[2],range=gap),
             flopOnlyNashConv=base['pyspiel']['flopNash'],allStreetsNashConv=cf['nash'],maxAbs=error,
             checked=sum(item['checked'] for item in detail.values()),undefined=sum(item['undefined'] for item in detail.values()),byNode=detail)
    save(dest/'agreement.json',res)
    print(dest,ip,gap,error)

if __name__=='__main__':
    p=ArgumentParser()
    p.add_argument('dest',type=Path)
    p.add_argument('--source',type=Path,help='File prefix for .npz and .json from the three-street sweep')
    report_cf(**vars(p.parse_args()))
