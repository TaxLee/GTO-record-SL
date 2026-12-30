"""Apply the v1.5 three-checkpoint admission rule separately from the unchanged v1.4 diagnostic."""
from pathlib import Path
import csv,json
from collections import Counter

def screen(spot,game,i):
    t,o=spot['ts'],spot['os']
    window=[track[i-2:i+1] for track in [t,o]]
    assert all(len(seq)==3 for seq in window)
    def losses(row):
        q=row['q']
        return [max(q)-v for v in q]
    def dist(a,b):
        return (sum(abs(p-q) for p,q in zip(a['p'],b['p']))/2,
                max(abs(p-q) for p,q in zip(a['q'],b['q']))/spot['pot'],
                max(abs(p-q) for p,q in zip(losses(a),losses(b)))/spot['pot'])
    gap=max(game[engine][i]['nash'] for engine in ('ts','os'))/game['pot']
    reach=min(row['reach'] for seq in window for row in seq)
    tv,dq,dl=map(max,zip(*(dist(a,b) for seq in window for a,b in zip(seq,seq[1:]))))
    xtv,xq,xl=dist(t[i],o[i])
    tol=1e-10
    allowed=lambda row: [u<=spot['pot']*.005+tol for u in losses(row)]
    if reach<.00001-tol:level='low'
    elif gap>.001+tol:level='gap'
    elif tv>.03+tol or dq>.01+tol or dl>.005+tol:level='unstable'
    elif xtv>.03+tol or xq>.01+tol or xl>.005+tol:level='conflict'
    elif any(allowed(row)!=allowed(t[i]) for seq in window for row in seq):level='border'
    else:level='pass'
    return dict(level=level,gap=gap,reach=reach,tv=tv,dq=dq,lossDrift=dl,crossTV=xtv,crossDQ=xq,crossLoss=xl)

def refine(folder):
    path=folder/'train15.json'
    (g,)=json.loads(path.read_text())
    strict={}
    data=[]
    for i,n in enumerate(g['steps']):
        if i<2:continue
        counts=Counter()
        for s in g['spots']:
            diag=screen(s,g,i)
            data.append(dict(step=n,id=s['id'],seat=s['seat'],hand=s['hand'],history=' '.join(s['history']) or 'root',**diag))
            counts[diag['level']]+=1
            if i==len(g['steps'])-1:s['status']=diag['level']
        strict[str(n)]=dict(counts)
    g['mode']='extended'
    g['reviewed']={'total':len(g['spots']),'passed':counts['pass']}
    with (folder/'strict15.csv').open('w',newline='') as f:
        writer=csv.DictWriter(f,list(data[0]));writer.writeheader();writer.writerows(data)
    (folder/'admission15.json').write_text(json.dumps(strict,indent=2))
    print('v1.5 admission',strict,flush=True)
    path.write_text(json.dumps([g],ensure_ascii=False,separators=(',',':'),allow_nan=False)+'\n')
    return strict

if __name__=='__main__':refine(Path(__file__).resolve().parent)
