"""Restore or construct frozen-continuation U40 EFG and cross-check its native values."""
from frozen import *
import argparse,hashlib

def suite(profile,cut,engine,save,native_actions=True):
    score,rows=summarize(profile,cut)
    real=engine.native(profile)
    err=max(abs(score[k]-real[k]) for k in real)
    assert err<1.e-7,(score,real)
    out=dict(returns=score,pyspiel=real,maxRootError=err)
    if native_actions:out['actionAudit']=engine.action_audit(profile,rows,save.with_name("native.npz"))
    np.savez_compressed(save,**{k+'_'+tag:row[tag] for k,row in rows.items() for tag in ('q','reach','p')})
    return out,rows

def local(row1,row2):
    a=row1['q']
    b=row2['q']
    p=row1['p']
    q=row2['p']
    tv=.5*abs(p-q).sum(-1)
    delta=abs(a-b).max(-1)
    change=abs((a.max(-1,keepdims=True)-a)-(b.max(-1,keepdims=True)-b)).max(-1)
    return np.min([row1['reach'],row2['reach']],axis=0),tv,delta,change

def compare(old,new):
    nodes=[]
    for k,(_,s,moves,hist) in FLOP.items():
        reach,tv,dq,dl=local(old[k],new[k])
        pot=2*neutral+sum(COST[k])
        for h in range(len(reach)):
            valid=bool(np.isfinite(dl[h]))
            nodes.append((reach[h],tv[h],dq[h]/pot,dl[h]/pot,valid))
    a=np.array(nodes);r,v,q,l,ok=a.T
    sure=(ok>0)&(r>=1.e-5)
    def weighted(x):return float(np.nansum(x*r)/r.sum())
    return dict(infosets=len(a),commonReachAtLeast1eMinus5=int(sure.sum()),eligibleForScoring=False,
                meanTV=weighted(v),meanMaxAbsQOverCurrentPot=weighted(q),
                meanMaxLossChangeOverCurrentPot=weighted(l),
                tvOver3ppAtCommonReach=int((sure&(v>.03)).sum()),
                maxQOver1pctAtCommonReach=int((sure&(q>.01)).sum()),
                lossChangeOverHalfPctAtCommonReach=int((sure&(l>.005)).sum()))

def build(args):
    dst=args.dest;dst.mkdir(exist_ok=True,parents=True)
    if args.resume:
        with np.load(dst/'inputs.npz',allow_pickle=False) as z:
            x={k:z[k] for k in FLOP}
            cuts={k:z[k] for k in CUT+ALLIN}
        meta=json.loads((dst/'cut.json').read_text())
    else:
        meta={'source':args.profile.name,'size':args.profile.stat().st_size,'diagnosticOnly':True}
        with args.profile.open('rb') as src:
            meta['sha256']=hashlib.file_digest(src,'sha256').hexdigest()
        a=load(args.profile)
        x={k:a[k][0].copy() for k in FLOP}
        cuts=fused_values(a) if args.fused else cut_values(a)
        report('continuation means',[(k,round(float((W*v).sum()),5)) for k,v in cuts.items()])
        meta['crossCheck']=check_values(a,cuts,args.stride)
        del a;gc.collect()
        np.savez_compressed(dst/'inputs.npz',**x,**cuts)
        (dst/'cut.json').write_text(json.dumps(meta,indent=2)+'\n')
    py=Engine(x,cuts,full=args.full)
    base,prior=suite(x,cuts,py,dst/'base.npz')
    meta.update(tree=py.meta,base=base)
    meta['trial']={}
    def milestone():
        (dst/'summary.json').write_text(json.dumps(meta,indent=2,allow_nan=False)+'\n')
    milestone()
    if args.steps and args.merged_steps_only and not py.merged:
        report('skipping optional iterations on unmerged EFG')
    elif args.steps:
        solver=pyspiel.CFRPlusSolver(py.game)
        earlier=None
        for it in range(1,max(args.steps)+1):
            solver.evaluate_and_update_policy()
            if it%20==0 or it in (1,2,5,10):report('native CFR+',it)
            if it not in args.steps:continue
            p=py.extract(solver.tabular_average_policy())
            record,present=suite(p,cuts,py,dst/f'frozen{it}.npz',native_actions=False)
            record['vsBase']=compare(prior,present)
            if earlier is not None:record['vsPrevious']=compare(earlier,present)
            earlier=present
            meta['trial'][it]=record
            milestone()
    report('finished',args.dest)
def main():
    p=argparse.ArgumentParser()
    p.add_argument('dest',type=Path)
    p.add_argument('--profile',type=Path)
    p.add_argument('--steps',type=int,nargs='+',default=[])
    p.add_argument('--merged-steps-only',action='store_true')
    p.add_argument('--full',action='store_true')
    p.add_argument('--resume',action='store_true')
    p.add_argument('--fused',action='store_true')
    p.add_argument('--stride',type=int,default=1031)
    args=p.parse_args()
    assert bool(args.profile)!=args.resume
    build(args)
if __name__=='__main__':main()
