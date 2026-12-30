"""Compare every legal unmerged decision, and isolate the effect of later betting."""
from audit16 import *
import csv
LABELS=('pass','low','gap','unstable','conflict','border')
def classify(rows,pot,gap):
    # ndarray (..., 1+2*A) -> (unconditional reach, probabilities, action values)
    prob=[x[...,1:1+(x.shape[-1]-1)//2] for x in rows]
    val=[x[...,1+p.shape[-1]:] for x,p in zip(rows,prob)]
    reach=np.minimum.reduce([x[...,0] for x in rows])
    losses=[u.max(-1,keepdims=True)-u for u in val]
    first=losses[0]<=.005*pot+1.e-10
    flags=np.logical_or.reduce([np.any((u<=.005*pot+1.e-10)!=first,axis=-1) for u in losses[1:]])
    def diff(i,j):
        return ((.5*np.abs(prob[i]-prob[j]).sum(-1)>.03+1.e-10)
            |(abs(val[i]-val[j]).max(-1)/pot>.01+1.e-10)
            |(abs(losses[i]-losses[j]).max(-1)/pot>.005+1.e-10))
    ret=np.where(flags,5,0)
    ret[diff(2,5)]=4
    ret[diff(0,1)|diff(1,2)|diff(3,4)|diff(4,5)]=3
    if gap>.001+1.e-10:ret[:]=2
    ret[reach<1.e-5-1.e-10]=1
    return ret
def read(p):return json.loads(Path(p).read_text())
def path(w,i,n):return w/(('dcfr_','os')[i]+str(n))
def history(work,n):
    p=work/('summary'+str(n)+'.json')
    if p.exists():return read(p)
    g=Game()
    stats,detail=report(g,[path(work,i,n) for i in range(2)])
    x=dict(metric=stats,nodes=detail)
    p.write_text(json.dumps(x,allow_nan=False))
    return x
def admission(g,w,steps):
    data=[path(w,i,n) for i in range(2) for n in steps[-3:]]
    gap=max(read(d.with_suffix('.json'))['nash'] for d in data[2::3])/g.P
    counts=np.zeros((3,6),int)
    details={}
    for k,(s,d,z,a,hist) in g.menu.items():
        raw=[np.load(p/(k+'.npy'),mmap_mode='r') for p in data]
        C=np.zeros(6,int)
        for j in range(0,len(raw[0]),104):
            m=g.active[d][s][j:j+104].copy()
            if not np.any(m):continue
            # The low-reach veto applies before any expensive comparisons.
            for r in raw:
                q=m&(r[j:j+104,:,0]<1.e-5-1.e-10)
                C[1]+=q.sum()
                m[q]=False
                if not m.any():break
            if not m.any():continue
            labels=classify([r[j:j+104][m] for r in raw],g.P+sum(z),gap)
            C+=np.bincount(labels,minlength=6)
        counts[d]+=C
        details[k]=dict(zip(LABELS,C.tolist()))
    assert counts.sum(1).tolist()==g.counts
    result=dict(streets=[dict(zip(LABELS,row.tolist())) for row in counts],nodes=details)
    (w/f'screen{steps[-1]}.json').write_text(json.dumps(result,indent=2))
    print('screen',steps,counts,flush=True)
    return result
def exchange(work,ts,osdir,n):
    g=init(work/'sum16.so')
    result={}
    for side,name in enumerate(('tsIP_osOOP','osIP_tsOOP')):
        a=g.load(ts/f'dcfr_{n}.npz')
        b=g.load(osdir/f'os{n}.npz')
        v={k:(a if s==side else b)[k] for k,(s,*_) in g.menu.items()}
        del a,b
        result[name]=sweep(g,v)['ip']
        del v
        print(name,result[name],flush=True)
    (work/f'cross{n}.json').write_text(json.dumps(result))
def closed(g,n):
    # Compare to v1.5 at 3200 iterations. Retrieve original frequencies even for excluded spots.
    from sys import path
    path.insert(0,str(HERE.parent/'position15'))
    import audit15
    x=audit15.Flop('U40')
    out=[]
    for engine in ('dcfr_','os'):
        info,nodes=audit15.audit(x,audit15.table(x,engine,n))
        out.append((info,nodes))
    return out
def compare_flop(g,w,n,ref,dst):
    base=closed(g,3200)
    stats=[]
    for side in (0,1):
        p=path(w,side,n)
        src=np.load(p.with_suffix('.npz'))
        init=read(p.with_suffix('.json'))
        info,nodes=base[side]
        out=[]
        for k,(s,d,z,actions,hist) in g.menu.items():
            if d:continue
            b=nodes[k];m=src[k+'r'][0];q=src[k+'q'][0];v=src[k+'p'][0]
            weights=np.minimum(m,b.reach)
            record=dict(id=k,seat=['UTG','BB'][s],actions=actions,history=hist,
                probClosed=float(b.reach.sum()),probOpen=float(m.sum()),
                fClosed=np.average(b.p,axis=0,weights=b.reach).tolist(),fOpen=np.average(v,axis=0,weights=m).tolist(),
                meanTV=float(np.average(.5*abs(v-b.p).sum(1),weights=weights)),
                EVclosed=np.average(b.q,axis=0,weights=b.reach).tolist(),
                EVopen=np.average(q,axis=0,weights=m).tolist())
            out.append(record)
            for i,h in enumerate(g.H[s]):
                for j,a in enumerate(actions):
                    dst.writerow([('TS','OS')[side],k,record['seat'],h,'/'.join(hist) or 'start',a,
                     b.reach[i],m[i],b.p[i,j],v[i,j],(v[i,j]-b.p[i,j])*100,b.q[i,j],q[i,j],q[i,j]-b.q[i,j],
                     ref.get(k+'-'+h,'')])
        stats.append(dict(ipClosed=info['ip'],ipOpen=init['ip'],delta=init['ip']-info['ip'],
            lowerDelta=init['lower']-info['upper'],upperDelta=init['upper']-info['lower'],nodes=out))
    return stats
def summarize(w,ts,sp,steps,attempt=True):
    g=Game()
    for n in steps:
        x=history(w,n);print(n,x['metric'],flush=True)
    n=steps[-1]
    if len(steps)>=3:
        screen=admission(g,w,steps)
    if attempt and not (w/f'cross{n}.json').exists():exchange(w,ts,sp,n)
if __name__=='__main__':
    a=argparse.ArgumentParser()
    a.add_argument('work',type=Path);a.add_argument('tx',type=Path);a.add_argument('sp',type=Path)
    a.add_argument('steps',type=int,nargs='+')
    a.add_argument('--no-cross',action='store_true')
    args=a.parse_args()
    summarize(args.work,args.tx,args.sp,args.steps,not args.no_cross)
