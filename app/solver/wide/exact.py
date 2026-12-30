"""Additional sequence-form LP control for the two river and one turn game."""
import os
for name in ['OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','OMP_NUM_THREADS']:os.environ[name]='1'
from score import *
from scipy import sparse
from scipy.optimize import linprog
import time

class Flow:
    def __init__(self):
        self.n=1
        self.nodes={}
    def action_ids(self,tag,prior,n):
        if tag not in self.nodes:
            self.nodes[tag]=(prior,self.n,self.n+n)
            self.n+=n
        parent,start,end=self.nodes[tag]
        assert prior==parent and end-start==n
        return range(start,end)
    def equalities(self):
        ii,jj,val=[0],[0],[1.]
        for row,(parent,start,end) in enumerate(self.nodes.values(),1):
            ii.extend([row]*(1+end-start))
            jj.extend([parent,*range(start,end)])
            val.extend([-1.]+[1.]*(end-start))
        a=sparse.csr_matrix((val,(ii,jj)),shape=(1+len(self.nodes),self.n))
        b=np.zeros(a.shape[0]);b[0]=1.
        return a,b

def solve(key):
    g=Layout(SCENARIOS[key])
    assert g.L<=1
    fs=[Flow(),Flow()]
    ii,jj,u=[],[],[]
    def end(sx,price,prob):
        ii.append(sx[0]);jj.append(sx[1]);u.append(price*prob)
    def rec(k,i,seq,prob):
        s,d,z,menu,hist=g.menu[k]
        for j,(a,seqid) in enumerate(zip(menu,fs[s].action_ids((k,i,pair[s]),seq[s],len(menu)))):
            ss=list(seq);ss[s]=seqid
            if a=='f':end(ss,(2*s-1)*(g.P/2+z[s]),prob)
            elif a=='c' or (a=='x' and s==0):
                if d==g.L or max(z)==g.S:
                    end(ss,(g.P/2+max(z))*g.w[d][i,*pair],prob)
                else:
                    for ri in np.flatnonzero(g.ok[d+1][:,pair[0],pair[1]]):rec(k+str(j),ri,ss,prob/44)
            else:rec(k+str(j),i,ss,prob)
    for pair in g.pairs:rec('t',0,[0,0],1/len(g.pairs))
    A=sparse.csr_matrix((u,(ii,jj)),shape=tuple(f.n for f in fs))
    A.eliminate_zeros()
    (E,e),(F,f)=[p.equalities() for p in fs]
    sol=linprog(np.r_[np.zeros(A.shape[0]),-f],A_ub=sparse.hstack([-A.T,F.T],format='csc'),b_ub=np.zeros(A.shape[1]),
        A_eq=sparse.hstack([E,sparse.csr_matrix((len(e),len(f)))],format='csc'),b_eq=e,
        bounds=[(0,None)]*A.shape[0]+[(None,None)]*len(f),method='highs-ds',
        options=dict(dual_feasibility_tolerance=1e-9,primal_feasibility_tolerance=1e-9,threads=1,time_limit=180))
    assert sol.success,sol.message
    x=sol.x[:A.shape[0]];y=-sol.ineqlin.marginals
    residual=max(abs(E@x-e).max(),abs(F@y-f).max(),-x.min(),-y.min())
    assert residual<1e-7
    policy={k:np.zeros((52**d,g.n[s],len(menu))) for k,(s,d,z,menu,_) in g.menu.items()}
    for s,plan in enumerate([x,y]):
        for (k,i,h),(_,left,right) in fs[s].nodes.items():
            row=np.maximum(plan[left:right],0)
            if row.sum()<1e-11:row.fill(1.)
            policy[k][i,h]=row/row.sum()
    rv=audit(g,policy,False)[0]
    assert rv['nash']<1e-6 and abs(rv['ip']+sol.fun-g.P/2)<1e-6
    record=dict(id=key,ip=rv['ip'],nash=rv['nash'],residual=residual,shape=A.shape,nonzero=A.nnz)
    print(record,flush=True)
    np.savez_compressed(Path('out')/key/'lp.npz',**policy)
    (Path('out')/key/'lp.json').write_text(json.dumps(record,indent=2))
if __name__=='__main__':
    a=argparse.ArgumentParser()
    a.add_argument('--keys',nargs='+',default=['riverA','riverJ','turnK'])
    for key in a.parse_args().keys:solve(key)
