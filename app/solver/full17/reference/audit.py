"""Run native OpenSpiel expected returns and best responses on the induced flop EFG."""
from frozen import *
if __name__=='__main__':
    dst=FOLDER
    with np.load(dst/'inputs.npz',allow_pickle=False) as z:
        profile={k:z[k] for k in FLOP}
        cuts={k:z[k] for k in CUT+ALLIN}
    assert set(z.files)==set(FLOP)|set(CUT)|set(ALLIN)
    source=json.loads((dst/'cut.json').read_text())
    score,rows=summarize(profile,cuts)
    report('matrix result',score)
    checks,_=symmetry(profile,cuts)
    report('symmetry',checks)
    assert checks['prob']<1.e-13 and checks['conditionalPay']<1.e-11,checks
    engine=Engine(profile,cuts)
    native=engine.native(profile)
    diag=engine.action_audit(profile,rows,dst/'native.npz')
    assert max(abs(score[k]-native[k]) for k in native)<1.e-8
    assert diag['checkedActions']==sum(N[s]*len(actions) for _,s,actions,h in FLOP.values())
    result=dict(source=source['source'],depth=CFG['depth'],profileSHA256=source['sha256'],
                version=pyspiel.__version__,tree=engine.meta,flopNodes=len(FLOP),infosets=sum(N[s] for _,s,a,h in FLOP.values()),
                matrix=score,native=native,checks=diag)
    (dst/'summary.json').write_text(json.dumps(result,indent=2,allow_nan=False)+'\n')
    report('done',result)
