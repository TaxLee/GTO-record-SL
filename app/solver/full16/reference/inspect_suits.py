from frozen import *
from check_cf import save
from stability import read_rows
from argparse import ArgumentParser
def evaluate(dest):
    data=read_rows(dest/'base.npz')
    checks=[]
    for k,(_,s,m,_) in FLOP.items():
        ids=orbit(H[s]);r,p,q=(data[k][x] for x in ('reach','p','q'))
        pot=2*neutral+sum(COST[k]);l=q.max(1,keepdims=True)-q
        for u in np.unique(ids):
            for i,j in itertools.combinations(np.flatnonzero(ids==u),2):
                checks.append(dict(k=k,a=H[s][i],b=H[s][j],actions=m,reach=[float(r[i]),float(r[j])],
                     TV=float(abs(p[i]-p[j]).sum()*.5),maxAbsQOverPot=float(abs(q[i]-q[j]).max()/pot),
                     maxAbsLossOverPot=float(abs(l[i]-l[j]).max()/pot),
                     pa=p[i].tolist(),pb=p[j].tolist(),qa=q[i].tolist(),qb=q[j].tolist()))
    def summarize(rows):
        return dict(pairs=len(rows),**{k:max(rows,key=lambda r:r[k]) for k in ('TV','maxAbsQOverPot','maxAbsLossOverPot')})
    result=dict(diagnosticOnly=True,all=summarize(checks),
                commonReach=summarize([v for v in checks if min(v['reach'])>=1.e-5]))
    save(dest/'suits.json',result)
    print(dest)
    for grp in ('all','commonReach'):
        for metric in ('TV','maxAbsQOverPot','maxAbsLossOverPot'):
            row=result[grp][metric]
            print(grp,metric,row[metric],row['k'],row['a'],row['b'],row['reach'])
if __name__=='__main__':
    p=ArgumentParser()
    p.add_argument('dest',type=Path)
    evaluate(p.parse_args().dest)
