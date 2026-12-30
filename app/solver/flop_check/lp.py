"""Independent, perfect-recall sequence-form LP on the exact public classes.

Run with Python, scipy, numpy and the dependencies of game.py. A[i,j] is
the sum of centered IP utilities at terminals with final sequences (i,j)
weighted ONLY by chance. E*x=e and F*y=f are realization flow constraints.
We maximize f'v subject to F'v <= A'x, E*x=e and x>=0.  The dual
inequality multipliers give OOP's plan. The output has one policy per
unmerged information set. At zero own realization any continuation is
equivalent in the plan: the output defaults to uniform there.
"""
import os
for key in ('OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','OMP_NUM_THREADS'):
    os.environ[key]='1'
import json
import time
import numpy as np
from scipy import sparse
from scipy.optimize import linprog
from game import TREE, H, D, P, S, decks, classify

class Sequences:
    def __init__(self):
        self.size=1 # empty sequence
        self.rows={} # (path, board class, hole) -> predecessor, start, end
    def extend(self,key,prior,n):
        if key not in self.rows:
            self.rows[key]=(prior,self.size,self.size+n)
            self.size+=n
        parent,begin,end=self.rows[key]
        assert parent==prior and n==end-begin # perfect recall
        return range(begin,end)
    def flows(self):
        i,j,data=[0],[0],[1.]
        for idx,(parent,begin,end) in enumerate(self.rows.values(),1):
            i.extend([idx]*(end-begin+1))
            j.append(parent);j.extend(range(begin,end))
            data.append(-1.);data.extend([1.]*(end-begin))
        return sparse.csr_matrix((data,(i,j)),shape=(len(self.rows)+1,self.size))
    def best(self,c):
        # Parent sequences were created before all of their children.
        c=c.copy()
        for parent,begin,end in reversed(self.rows.values()):
            c[parent]+=np.max(c[begin:end])
        return float(c[0])

def build():
    ids,child=classify(decks(),True)
    seq=[Sequences(),Sequences()]
    i,j,w=[],[],[]
    def term(paths,mass,value):
        i.append(paths[0]); j.append(paths[1]);w.append(mass*value)
    def walk(path,board,win,paths,mass):
        s,d,z,menu=TREE[path]
        codes=seq[s].extend((path,board,pair[s]),paths[s],len(menu))
        for a,(name,code) in enumerate(zip(menu,codes)):
            nx=path+str(a)
            nextseq=(code,paths[1]) if s==0 else (paths[0],code)
            if name=='f':
                term(nextseq,mass,(2*s-1)*(P/2+z[s]))
            elif name=='c' or (name=='x' and s==0):
                high=max(z)
                if d==2:
                    term(nextseq,mass,(P/2+high)*win)
                elif d==1:
                    for ri,n,sign in child[di,board]:
                        if high==S:
                            term(nextseq,mass*n/44,(P/2+high)*sign)
                        else:
                            walk(nx,ri,sign,nextseq,mass*n/44)
                else:
                    for ti,n in child[di]:
                        if high==S:
                            for ri,c,sign in child[di,ti]:
                                term(nextseq,mass*n*c/1980,(P/2+high)*sign)
                        else:
                            walk(nx,ti,None,nextseq,mass*n/45)
            else:
                walk(nx,board,win,nextseq,mass)
    for di,pair in enumerate(D):
        walk('t',0,None,(0,0),1/len(D))
    A=sparse.csr_matrix((w,(i,j)),shape=(seq[0].size,seq[1].size))
    A.eliminate_zeros()
    return ids,seq,A

def solve():
    t=time.monotonic()
    ids,seq,A=build()
    E,F=[s.flows() for s in seq]
    e=np.zeros(E.shape[0]);e[0]=1.
    f=np.zeros(F.shape[0]);f[0]=1.
    print('Payoff dimensions',A.shape,'nnz',A.nnz,'flow dimensions',E.shape,F.shape,flush=True)
    obj=np.r_[np.zeros(E.shape[1]),-f]
    bounds=[(0.,None)]*E.shape[1]+[(None,None)]*F.shape[0]
    opt=linprog(obj,A_ub=sparse.hstack([-A.T,F.T],format='csc'),b_ub=np.zeros(F.shape[1]),
        A_eq=sparse.hstack([E,sparse.csr_matrix((len(e),len(f)))],format='csc'),b_eq=e,
        bounds=bounds,method='highs-ds',options={'primal_feasibility_tolerance':1.e-9,
        'dual_feasibility_tolerance':1.e-9,'time_limit':340,'disp':True,'threads':1})
    if not opt.success: raise RuntimeError(opt.message)
    x=opt.x[:E.shape[1]]
    y=-opt.ineqlin.marginals
    primal=-opt.fun
    dual=-opt.eqlin.marginals[0]
    lo=-seq[1].best(-A.T@x)
    hi=seq[0].best(A@y)
    report=dict(ip_centered=float(x@(A@y)),primal=primal,dual=dual,lower=lo,upper=hi,
                nashconv=hi-lo,max_flow_residual=max(abs(E@x-e).max(),abs(F@y-f).max()),
                min_probability=min(x.min(),y.min()),payoff_shape=A.shape,payoff_nnz=A.nnz,
                elapsed_seconds=time.monotonic()-t)
    print(json.dumps(report,indent=2),flush=True)
    assert abs(primal-dual)<1.e-6 and abs(hi-lo)<1.e-6
    assert report['max_flow_residual']<1.e-7 and report['min_probability']>-1.e-7
    res={k:np.zeros((int(ids[d].max())+1,len(H[s]),len(menu))) for k,(s,d,z,menu) in TREE.items()}
    for s,v in enumerate((x,y)):
        for (path,board,hole),(parent,begin,end) in seq[s].rows.items():
            row=np.maximum(v[begin:end],0.)
            if row.sum()<=1.e-11:
                row.fill(1.)
            res[path][board,hole]=row/row.sum()
    for k,(s,d,z,menu) in TREE.items():
        res[k]=res[k][ids[d]]
        res[k][ids[d]<0]=0.
        if d==0:print(k,H[s],menu,res[k][0].tolist())
    np.savez_compressed('lp.npz',**res)
    with open('lp_metadata.json','w') as out:
        json.dump(report,out,indent=2)
if __name__=='__main__':
    solve()
