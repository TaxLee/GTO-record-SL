"""Sensitivity analysis of early average weights. No changes to the CFR+ trajectory.
Use positive, reduced early weights for a second independently evaluated policy.
"""
from inspect17 import *
import subprocess,shutil
from local17 import select15,snap

def compare(z,s):
    # Only a veto. Never substitutes an unqualified baseline for the scoring profile.
    for tag in ('ts','os'):
        if select15.judge(z,{**s,'ts':s[tag],'os':s['standard']})!='pass':
            return 'averaging'
    return 'pass'
def supplement(folder,standard,out):
    # The input IDs always refer to checkpoints at 800/1000/1200.
    out=Path(out); c=Case(standard)
    z=read(out/'main/scenarios.json')
    hist=[View(c,'os'+str(n),raw=n==z['osSteps'][-1]) for n in z['osSteps']]
    z['standardRoots']=[v.root for v in hist]
    z['osWeight']={'through':400,'multiplier':.05}
    for q in z['spots']:
        k,b,h=q['id'].split('-')
        side=c.menu[k][0];i=c.H[side].index(h)
        q['standard']=[snap(v.rows[k][int(b),i]) for v in hist]
        if q['status']=='pass':q['status']=compare(z,q)
    assert z['standardRoots'][-1]['nash']>z['pot']*.001
    assert max(z[k][-1]['nash'] for k in ('ts','os'))<=z['pot']*.001
    save(out/'main/scenarios.json',z)
    print('confirmed',Counter(s['status'] for s in z['spots']),flush=True)
if __name__=='__main__':
    folder,raw,out=map(Path,sys.argv[1:])
    supplement(folder,raw,out)
