"""Reconstruct all 36 initial decisions at each precision level. Full-tree values are never reweighted by filtering."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'wide'))
import json, csv, argparse, time
from collections import Counter
import numpy as np
import layout
from score import Layout, SCENARIOS, load, audit
from export import rows, compare

def mark(sp,model,i):
    t,o=sp['ts'],sp['os']
    def dist(a,b):
        tv=sum(abs(p-q) for p,q in zip(a['p'],b['p']))*.5
        dq=max(abs(p-q) for p,q in zip(a['q'],b['q']))/sp['pot']
        return tv,dq
    gap=max(model[name][i]['nash'] for name in ['ts','os'])/model['pot']
    reach=min(h[j]['reach'] for j in [i-1,i] for h in [t,o])
    tv,ev=np.maximum(dist(t[i-1],t[i]),dist(o[i-1],o[i]))
    ctv,cev=dist(t[i],o[i])
    tol=1.e-10
    def choices(x):
        q=x[i]['q']
        return [max(q)-v<=sp['pot']*.005+tol for v in q]
    if reach<.00001-tol:level='low'
    elif gap>.001+tol:level='gap'
    elif tv>.03+tol or ev>.01+tol:level='unstable'
    elif ctv>.03+tol or cev>.01+tol:level='conflict'
    elif choices(t)!=choices(o):level='border'
    else:level='pass'
    return dict(level=level,gap=gap,reach=reach,tv=tv,dq=ev,crossTV=ctv,crossDQ=cev)

def main(steps,dest,tsdir,osdir,wait):
    if steps[0]!=400 or len(steps)<2 or steps!=sorted(set(steps)):raise ValueError('Expected 400 and later checkpoints')
    w=Path(layout.__file__).resolve().parent
    ref=w/'out/flopQ'
    base=next(x for x in json.loads((w/'metrics.json').read_text()) if x['id']=='flopQ')
    g=Layout(SCENARIOS['flopQ'])
    assert g.infos()==289368 and len(g.pairs)==30
    result={k:base[k] for k in ['board','pot','stack','ip','oop','bets','raises','pairs','infosets']}
    result.update(id='deepQ',title='Q 高双黑桃面 · 加深迭代',tsEngine='dcfr',ts=[],os=[],steps=steps,metrics=[],
                  context='复核 1.4 的 BTN 对 BB 双方各 6 手范围。每手合法配对等权，每街可下半池或加注全下。保持原有位置、范围和行动树，仅增加迭代。')
    flopkeys=[k for k,v in g.menu.items() if v[1]==0]
    keep={}
    for i,n in enumerate([40,120]+steps):
        tsfile=(ref if n<=400 else tsdir)/f'dcfr_{n}.npz'
        osfile=(ref if n<=400 else osdir)/f'os{n}.npz'
        if wait:
            print('waiting for',tsfile,osfile,flush=True)
            while not tsfile.exists() or not osfile.exists():time.sleep(2.)
        profile={}
        for eng,f in [('ts',tsfile),('os',osfile)]:
            prof=load(g,f)
            score,detail=audit(g,prof)
            if n<=400:
                assert abs(score['ip']-base[eng][i]['ip'])<1e-10 and abs(score['nash']-base[eng][i]['nash'])<1e-10
            if n>=400:result[eng].append(score)
            profile[eng]=[detail]
            print(eng,n,score['ip'],score['pct'],flush=True)
        if n>=400:result['metrics'].append(base['metrics'][-1] if n==400 else compare(g,profile,0))
        for row in rows(g,flopkeys,profile,[n]):
            if row['id'] not in keep:keep[row['id']]=row
            else:
                item=keep[row['id']]
                for eng in ['ts','os']:item[eng].extend(row[eng])
                item['post']=row['post']
        del profile,detail,prof
    assert len(keep)==36
    all_scores={k:base[k][:2]+result[k] for k in ['ts','os']}
    all_scores['pot']=result['pot']
    labels=[];counts={};trace=[]
    for i,n in enumerate([40,120]+steps):
        if i<2:continue
        labels.append(n);ct=Counter()
        for key,row in keep.items():
            record=mark(row,all_scores,i)
            trace.append(dict(step=n,id=key,seat=row['seat'],hand=row['hand'],history=' '.join(row['history']) or 'root',**record))
            ct[record['level']]+=1
        counts[str(n)]=dict(ct)
        print('screen',n,ct,flush=True)
    assert counts['400'].get('pass')==4
    for row in keep.values():
        for eng in ['ts','os']:row[eng]=row[eng][2:]
    result['spots']=list(keep.values())
    result['dcfr']=result['ts']
    result['baseline14']={k:base[k] for k in ['steps','ts','os','metrics']}
    result['reviewed']=dict(total=36,passed=counts[str(steps[-1])].get('pass',0))
    dest.mkdir(parents=True,exist_ok=True)
    (dest/'train15.json').write_text(json.dumps([result],ensure_ascii=False,separators=(',',':'),allow_nan=False)+'\n')
    (dest/'screen15.json').write_text(json.dumps(counts,indent=2))
    with (dest/'nodes15.csv').open('w',newline='') as f:
        wr=csv.DictWriter(f,list(trace[0]));wr.writeheader();wr.writerows(trace)

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--tsdir',type=Path,default=Path('out'))
    p.add_argument('--osdir',type=Path,default=Path('out'))
    p.add_argument('--dest',type=Path,default=Path('.'))
    p.add_argument('--wait',action='store_true')
    p.add_argument('--steps',nargs='+',type=int,default=[400,800,1600,3200])
    a=p.parse_args();main(a.steps,a.dest,a.tsdir,a.osdir,a.wait)
    from detail15 import action_table
    action_table(a.dest)
