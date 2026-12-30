"""Recompute the control, screening trajectory and root-level comparison tables from audited candidate files."""
from pathlib import Path
import json, csv, sys, collections
from select15 import judge
def report(work,where):
    def read(k):
        r=json.loads((work/(k+'.json')).read_text())
        return r[0] if isinstance(r,list) else r
    with (where/'crosscheck.csv').open('w',newline='') as f, (where/'admission.csv').open('w',newline='') as h:
        w=csv.writer(f); z=csv.writer(h)
        w.writerow(['game','iterations','pot','stack','legalPairs','infosets','TS_IP','OS_IP','deltaIP','TS_NashConv_pct','OS_NashConv_pct','street','TV_pp','absQ','absV','TS_IP_OS_OOP','OS_IP_TS_OOP'])
        cols=['pass','gap','low','unstable','conflict','border']
        z.writerow(['game','iterations','candidates',*cols])
        for k in ['U40','C100','H200','B100','M40','M40C','deepQ']:
            g=read(k)
            for n,t in enumerate(g['steps'],1):
                a,b,m=[g[j][n-1] for j in ('ts','os','metrics')]
                for d,v in enumerate(m['tv']):
                    w.writerow([k,t,g['pot'],g['stack'],g['pairs'],g['infosets'],a['ip'],b['ip'],a['ip']-b['ip'],a['nash']*100/g['pot'],b['nash']*100/g['pot'],['flop','turn','river'][d],100*v,m['absQ'][d],m['absV'][d],m['tsIP_osOOP'],m['osIP_tsOOP']])
                if n<3: continue
                def prefix(r):
                    return dict(r,ts=r['ts'][:n],os=r['os'][:n])
                base=prefix(g)
                counts=collections.Counter(judge(base,prefix(s)) for s in g['spots'])
                z.writerow([k,t,len(g['spots']),*[counts[c] for c in cols]])
    with (where/'control.csv').open('w',newline='') as f:
        w=csv.writer(f)
        w.writerow(['game','hand','seat','line','action','pTS','pOS','qTS','qOS','reachTS','reachOS','diagnostic'])
        for key in ('M40C','M40'):
            g=read(key)
            for s in g['spots']:
                a,b=s['ts'][-1],s['os'][-1]
                for i,move in enumerate(s['actions']):
                    w.writerow([key,s['hand'],s['seat'],'/'.join(s['history']) or 'root',move,a['p'][i],b['p'][i],a['q'][i],b['q'][i],a['reach'],b['reach'],judge(g,s)])
if __name__=='__main__':report(Path(sys.argv[1]),Path(sys.argv[2]))
