"""Read evaluate17 rows and compare all unreduced positive-reach flop decisions."""
from wagers import *
import argparse
def load_rows(path):
    raw=np.memmap(path.with_suffix('.rows'),dtype='<f8',mode='r')
    offset=0;rows={}
    for k,(d,s,moves,h) in TREE.items():
        if d>=2:continue
        shape=(1 if d==0 else 23,N[s],1+2*len(moves))
        stop=offset+math.prod(shape)
        if d==0:rows[k]=raw[offset:stop].reshape(shape)[0]
        offset=stop
    assert offset==len(raw)
    data=path.with_suffix('.txt').read_text().splitlines()
    ip,lower,upper,gap,mass,*etc=map(float,data[0].split())
    assert abs(mass-MASS.sum())<1.e-7 and lower-1.e-8<=ip<=upper+1.e-8
    assert abs(gap-upper+lower)<1.e-8
    return rows,dict(ip=ip,lower=lower,upper=upper,nash=gap)
def check(root,path):
    if path is not None:
        assert json.loads((path.parent/'case.json').read_text())==CFG
        table,stats=load_rows(path)
        np.savez_compressed(root/'flop.npz',**table)
        (root/'flop.json').write_text(json.dumps(stats,indent=2)+'\n')
    else:
        table=dict(np.load(root/'flop.npz'))
        stats=json.loads((root/'flop.json').read_text())
    meta=json.loads((root/'summary.json').read_text())
    ip=meta['native']['ip']
    diff=abs(ip-stats['ip'])
    assert diff<1.e-7 and meta['native']['flopNash']<stats['nash']+1.e-8
    detail={};used=0
    with np.load(root/'native.npz') as v, np.load(root/'inputs.npz') as raw:
        for k,(_,s,moves,hist) in FLOP.items():
            n=len(moves);a=table[k]
            q=v[k+'_q'];reach=v[k+'_reach'];p=raw[k]
            assert np.isfinite(q).all()
            assert a.shape==(N[s],1+2*n)
            delta=abs(q-a[:,1+n:])
            detail[k]=dict(actions=int(q.size),maxQ=float(delta.max()),
                           maxReach=float(abs(reach-a[:,0]).max()),
                           maxProb=float(abs(p-a[:,1:1+n]).max()))
            used+=q.size
    assert used==meta['checks']['checkedActions']
    maximum={a:max(r[a] for r in detail.values()) for a in ['maxQ','maxReach','maxProb']}
    assert max(maximum.values())<1.e-7
    payload=dict(checked=int(used),rootEVdiff=diff,threeStreet=stats,
                 flopOnly=meta['native'],maxAbs=maximum,individual=detail)
    (root/'agreement.json').write_text(json.dumps(payload,indent=2,allow_nan=False)+'\n')
    report('native to CF',used,diff,maximum)
if __name__=='__main__':
    ap=argparse.ArgumentParser()
    ap.add_argument('prefix',nargs='?',type=Path)
    a=ap.parse_args()
    check(FOLDER,a.prefix)
