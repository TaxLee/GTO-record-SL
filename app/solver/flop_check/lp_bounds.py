"""Numerical ranges of action probabilities among near-optimal realization plans.
Run lp.py first. By default certify the focal pre-river and river nodes.
Use --flop-only for the flop comparison, --extended for additional cases,
or --resume to skip endpoints already written to lp_bounds.json.
--summary reads saved endpoints and checks the numerical residuals.
Frequencies can be outside [0,1] by machine precision, so round on display.
 Requires SciPy 1.17.0's HiGHS bindings (or highspy).
No opponent strategy is fixed. Each endpoint must guarantee the value against
any opponent up to EPS chips. For queried cards, refine the public equivalence
classes into singletons to avoid forcing symmetric play at that information set.
The LP uses Charnes-Cooper normalization: if reach(parent)>0, divide every
variable including the empty sequence by it, then fix that parent at one.
No conditioning on the opponent's realization or on chance is involved.
"""
import lp
import json
import time
from game import TREE, DECK, H, D
from collections import Counter
import numpy as np
from scipy import sparse
try:
    from scipy.optimize._highspy import _core as hs
    Highs=hs._Highs
except ImportError:
    import highspy as hs
    Highs=hs.Highs

QUERIES=[
    ('t','', ['b90']), ('t0','',['b90']), ('t02','',['c']),
    ('t2','',['c','r150','f']), ('t21','',['c']),
    ('t00','2c',['b90']), ('t000','2c',['b40']),
    ('t000002','2c 7h',['c','r150']),('t00000','2c 7h',['b90']),
    ('t00','Qd',['b40','b90']), ('t0200','9h',['b60']),
    ('t20','2c',['b60']), ('t20','5s',['b60']), ('t000','Ts',['b40'])
]
EPS=1.e-10
TOL=1.e-10
def refine(m,merge):
    singled={cards.split()[0] for _,cards,_ in QUERIES if cards}
    river={cards for _,cards,_ in QUERIES if len(cards.split())==2}
    ids=[np.full(52**d,-1,dtype=int) for d in range(3)]
    ids[0][0]=0
    ns={};rs={};child={};tc=[Counter() for _ in D]
    for t,turn in enumerate(DECK):
        if (m[t]==9).all():continue
        keys=[(r if turn+' '+card in river else -1,tuple(map(int,m[t,r]))) for r,card in enumerate(DECK)]
        sig=(t if turn in singled else -1,tuple(sorted(Counter(keys).items())))
        tid=ns.setdefault(sig,len(ns))
        ids[1][t]=tid
        for r,key in enumerate(keys):
            if not (m[t,r]==9).all():
                ids[2][t*52+r]=rs.setdefault((tid,key),len(rs))
        for di in range(len(D)):
            valid=np.flatnonzero(m[t,:,di]!=9)
            if len(valid)==0:continue
            assert len(valid)==44
            tc[di][tid]+=1
            rc=Counter((ids[2][t*52+r],int(m[t,r,di])) for r in valid)
            rc=tuple(sorted((ri,n,w) for (ri,w),n in rc.items()))
            assert child.setdefault((di,tid),rc)==rc
    for di in range(len(D)):
        child[di]=tuple(sorted(tc[di].items()))
        assert sum(tc[di].values())==45
    return ids,child

def physical_idx(cards):
    i=0
    for c in cards.split():i=i*52+DECK.index(c)
    return i

def make():
    base=lp.classify
    try:
        lp.classify=refine
        return lp.build()
    finally:
        lp.classify=base

class Frontier:
    def __init__(self,U,mine,theirs,value):
        self.U=U;self.mine=mine;self.theirs=theirs;self.value=value
        E=mine.flows();F=theirs.flows();self.E=E
        n=self.n=E.shape[1];m=F.shape[0]
        # Empty sequence has no flow row as we normalize the chosen parent instead.
        M=sparse.vstack([sparse.hstack([E[1:],sparse.csr_matrix((E.shape[0]-1,m))]),
                         sparse.hstack([U.T,-F.T])],format='csc')
        L=hs.HighsLp();L.num_row_,L.num_col_=M.shape
        L.col_cost_=np.zeros(n+m);L.col_lower_=np.r_[np.zeros(n),np.full(m,-np.inf)]
        L.col_upper_=np.full(n+m,np.inf)
        L.row_lower_=np.zeros(M.shape[0]);L.row_upper_=np.r_[np.zeros(E.shape[0]-1),np.full(F.shape[1],np.inf)]
        L.a_matrix_.format_=hs.MatrixFormat.kColwise
        L.a_matrix_.start_=M.indptr;L.a_matrix_.index_=M.indices;L.a_matrix_.value_=M.data
        h=self.h=Highs()
        for k,v in [('threads',1),('output_flag',False),('solver','simplex'),('primal_feasibility_tolerance',TOL),
                    ('dual_feasibility_tolerance',TOL)]:
            status=h.setOptionValue(k,v)
            if status!=hs.HighsStatus.kOk:raise RuntimeError('Option '+k)
        h.passModel(L)
        self.parent=0;self.parents={0:[1.,1.]};h.changeColBounds(0,1.,1.)
        self.target=n
        plan,guarantee,err=self.optimize(n,-1.)
        print('initial',value,guarantee,err,flush=True)
        assert abs(guarantee-value)<1.e-7
        h.addRow(0.,np.inf,2,[0,n],[-(value-EPS),1.])
        # Reoptimize the changing objective from the previous feasible basis.
        h.setOptionValue('simplex_strategy',4)
    def normalize(self,parent):
        if parent!=self.parent:
            self.h.changeColBounds(self.parent,0.,np.inf)
            self.h.changeColBounds(parent,1.,1.)
            self.parent=parent
    def optimize(self,col,sign):
        h=self.h
        h.changeColCost(self.target,0.)
        self.target=col
        h.changeColCost(col,sign)
        h.run()
        if h.getModelStatus()!=hs.HighsModelStatus.kOptimal:
            h.setOptionValue('simplex_strategy',1)
            h.run()
            h.setOptionValue('simplex_strategy',4)
        if h.getModelStatus()!=hs.HighsModelStatus.kOptimal:
            raise RuntimeError(str(h.getModelStatus()))
        p=np.asarray(h.getSolution().col_value[:self.n])
        assert p[0]>0
        p/=p[0]
        flow=self.E@p;flow[0]-=1
        # Cross-check the dehomogenized strategy by direct treeplex BR, not LP slack alone.
        val=-self.theirs.best(-self.U.T@p)
        err=max(float(np.max(abs(flow))),float(-p.min()))
        assert val>=self.value-1.e-7 and err<1.e-7,(val,err)
        return p,val,err
    def bounds(self,key,i):
        parent,start,_=self.mine.rows[key]
        if parent not in self.parents:
            self.normalize(0)
            self.parents[parent]=[float(self.optimize(parent,t)[0][parent]) for t in (+1.,-1.)]
        parents=self.parents[parent]
        row={'own_parent_range':parents}
        if parents[1]<1.e-8:return row
        self.normalize(parent)
        for label,t in [('min',+1.),('max',-1.)]:
            plan,val,err=self.optimize(start+i,t)
            assert plan[parent]>0.
            row[label]=dict(frequency=float(plan[start+i]/plan[parent]),parent=float(plan[parent]),
                            worst_case_ev=val,max_flow_or_negativity_error=err)
        return row

def main():
    start=time.monotonic();ids,seq,A=make()
    val=json.load(open('lp_metadata.json'))['ip_centered']
    meta={'epsilon':EPS,'tolerance':TOL,'ip_centered':val,'shape':A.shape,'rows':[]}
    import sys
    def ident(row):
        return tuple(row[x] for x in ('path','cards','hand','act'))
    if '--resume' in sys.argv:
        with open('lp_bounds.json') as inp:prior=json.load(inp)
        assert tuple(prior['shape'])==A.shape and prior['epsilon']==EPS and prior['tolerance']==TOL and prior['ip_centered']==val
        meta['rows']=prior['rows'];start-=prior['elapsed_seconds']
    done=set(map(ident,meta['rows']))
    for s in (1,0):
        f=Frontier(A if s==0 else -A.T,seq[s],seq[1-s],val if s==0 else -val)
        for k,cards,acts in QUERIES:
            actor,d,_,menu=TREE[k]
            if actor!=s:continue
            code=int(ids[d][physical_idx(cards)])
            assert np.sum(ids[d]==code)==1
            for hand in (0,1):
                if '--flop-only' in sys.argv and d>0:continue
                if '--extended' not in sys.argv and d>0 and not (
                    (k in ('t00','t000') and cards=='2c') or
                    (k=='t000002' and cards=='2c 7h') or (k=='t00' and cards=='Qd')
                ):continue
                key=(k,code,hand)
                if key not in seq[s].rows:continue
                for act in acts:
                    if (k,cards,H[s][hand],act) in done:continue
                    row=f.bounds(key,menu.index(act))
                    row.update(path=k,cards=cards,actor=s,hand=H[s][hand],act=act)
                    print(k,cards,H[s][hand],act,row['own_parent_range'],
                          [row[a]['frequency'] for a in ('min','max') if a in row],flush=True)
                    meta['rows'].append(row)
                    meta['elapsed_seconds']=time.monotonic()-start
                    with open('lp_bounds.json','w') as out:json.dump(meta,out,indent=2)
        del f
def summary():
    with open('lp_bounds.json') as inp:
        data=json.load(inp)
    worst=flow=0.
    rows=data['rows']
    ids=set()
    for r in rows:
        key=(r['path'],r['cards'],r['hand'],r['act'])
        assert key not in ids
        ids.add(key)
        if r['own_parent_range'][1]<1.e-8:
            assert 'min' not in r and 'max' not in r
            continue
        assert -1.e-7<=r['min']['frequency']<=r['max']['frequency']+1.e-7<=1.+2.e-7
        for side in ['min','max']:
            d=r[side]
            assert d['parent']>0
            worst=max(worst,(1-2*r['actor'])*data['ip_centered']-d['worst_case_ev'])
            flow=max(flow,d['max_flow_or_negativity_error'])
    assert worst<1.e-7 and flow<1.e-7
    print('Ranges:',len(rows),'worst BR deficit:',worst,'flow/negativity error:',flow)
if __name__=='__main__':
    import sys
    if '--summary' not in sys.argv:
        main()
    summary()
