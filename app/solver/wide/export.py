"""Export native solver checkpoints and all requested, reached training positions."""
from score import *
import os

def rows(g,keys,profile,steps,selected_boards=None):
    for k in keys:
        s,d,z,menu,hist=g.menu[k]
        active=g.active[d][s].copy()
        for i in ('ts','os'):
            for node in profile[i]:
                active&=(node[k].reach>0)
        for i,h in zip(*np.nonzero(active)):
            board=g.board(i,d)
            if d==2 and selected_boards is not None and ''.join(board[-2:]) not in selected_boards:continue
            def snapshots(engine):
                seq=[]
                for m in profile[engine]:
                    n=m[k]
                    seq.append(dict(p=n.p[i,h].tolist(),q=n.q[i,h].tolist(),reach=n.reach[i,h]))
                assert len(seq)==len(steps)
                return seq
            label='-'.join([g.cfg['id'],k,str(i),g.H[s][h]])
            yield dict(id=label,board=board,post=profile['ts'][-1][k].post[i,h].tolist(),seat=['IP','OOP'][s],hand=g.H[s][h],history=hist,
                       pot=g.P+sum(z),actions=menu,ts=snapshots('ts'),os=snapshots('os'))

def compare(g,detail,n):
    wts=np.zeros((1+g.L,4))
    for k,(s,d,z,menu,hist) in g.menu.items():
        t,o=[detail[e][n][k] for e in ('ts','os')]
        r=np.minimum(t.reach,o.reach)
        wts[d]+=np.array([r.sum(),((abs(t.p-o.p).sum(2)*.5)*r).sum(),
                          ((abs(t.q-o.q)*(t.p+o.p)/2).sum(2)*r).sum(),
                          (abs((t.p*t.q).sum(2)-(o.p*o.q).sum(2))*r).sum()])
    def cross(left,right):
        x={k:detail[left if s==0 else right][n][k].p for k,(s,*_) in g.menu.items()}
        return audit(g,x,False)[0]['ip']
    assert (wts[:,0]>0).all()
    return dict(tv=(wts[:,1]/wts[:,0]).tolist(),absQ=(wts[:,2]/wts[:,0]).tolist(),
                absV=(wts[:,3]/wts[:,0]).tolist(),tsIP_osOOP=cross('ts','os'),osIP_tsOOP=cross('os','ts'))

def export_case(key,steps=None,all_boards=False):
    g=Layout(SCENARIOS[key]);steps=steps or g.cfg['steps']
    item={k:v for k,v in g.cfg.items() if k not in ('sizes','raise','steps')}
    item.update(bets=g.cfg['sizes'],raises=[[x] for x in g.cfg['raise']],pairs=len(g.pairs),steps=steps,
                linear=[],dcfr=[],os=[],infosets=g.infos())
    path=Path('out')/key
    old=path/('v13_'+str(steps[-1])+'.npz')
    if old.is_file():
        item['old']=audit(g,load(g,old),False)[0]
    lp=path/'lp.json'
    if lp.is_file():
        item['lp']=json.loads(lp.read_text())
        item['lp']['nash']=abs(item['lp']['nash'])
    records={name:[] for name in ('linear','dcfr','os')}
    for n in steps:
        for name in records:
            v=checkpoint(g,'ts' if name=='linear' else name,n)
            result,rec=audit(g,v)
            records[name].append(rec)
            item[name].append(result)
        print(key,n,'linear / dcfr / OS, %',*(item[e][-1]['pct'] for e in records),flush=True)
    # Keep every candidate on a single trajectory. Never choose per decision
    # or per checkpoint. An exact tie resolves to linear CFR+.
    best=min(('linear','dcfr'),key=lambda e:item[e][-1]['nash'])
    public=None if all_boards else {'2c7h','2c9h','2c5s','2cQd','2c8h','9h7h','9hAs','5s2c','Js4d','8hTs','7sQs',
            'AdQc','Qd7d','9sKd','Ac7h','Kc5s','ThJc','7h7d','8h8d','6d6c','4cTs','3h9h','Kh7c','3cJd'}
    exported={}
    for name in ('linear','dcfr'):
        profile={'ts':records[name],'os':records['os']}
        out=dict(item,tsEngine=name,ts=item[name],metrics=[compare(g,profile,i) for i in range(len(steps))])
        out['spots']=list(rows(g,g.menu,profile,steps,public))
        exported[name]=out
    exported['best']=exported[best]
    print(key,'chosen',best,'spots',len(exported[best]['spots']),flush=True)
    return exported
def main():
    a=argparse.ArgumentParser()
    a.add_argument('--keys',nargs='+',default=list(SCENARIOS))
    a.add_argument('--steps',nargs='+',type=int)
    a.add_argument('--prefix',default='train')
    a.add_argument('--all-boards',action='store_true')
    args=a.parse_args()
    results=[export_case(key,args.steps,args.all_boards) for key in args.keys]
    for label,ending in [('linear',''),('dcfr','-dcfr'),('best','-best')]:
        path=Path(args.prefix+ending+'.json')
        temp=path.with_suffix('.tmp')
        temp.write_text(json.dumps([r[label] for r in results],ensure_ascii=False,separators=(',',':'),allow_nan=False),encoding='utf8')
        os.replace(temp,path)
if __name__=='__main__':main()
