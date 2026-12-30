"""Review every reported flop action, including those withheld from training."""
from pathlib import Path
import json, csv, collections, math

def action_table(folder):
    from strict15 import refine
    refine(folder)
    game, = json.loads((folder/'train15.json').read_text())
    with (folder/'nodes15.csv').open() as f:
        nodes={(int(r['step']),r['id']):r for r in csv.DictReader(f)}
    stages=[]
    rows=[]
    changes=collections.Counter()
    for i,t in enumerate(game['steps']):
        grouped=collections.defaultdict(list)
        for q in game['spots']:
            check=nodes[t,q['id']]
            status=q['status'] if i==len(game['steps'])-1 else ''
            ts,os=q['ts'][i],q['os'][i]
            name=' '.join(q['history']) or 'root'
            grouped[name].append((check,ts,os))
            for j,action in enumerate(q['actions']):
                item=dict(step=t,seat=q['seat'],hand=q['hand'],history=name,action=action,legacyLevel=check['level'],finalLevel=status,
                        pot=q['pot'],tsP=ts['p'][j],osP=os['p'][j],tsQ=ts['q'][j],osQ=os['q'][j],
                        tsLoss=max(ts['q'])-ts['q'][j],osLoss=max(os['q'])-os['q'][j],
                        dP_pp=100*(ts['p'][j]-os['p'][j]),dQ=ts['q'][j]-os['q'][j])
                rows.append(item)
            if i==len(game['steps'])-1:
                changes[(nodes[400,q['id']]['level'],check['level'])]+=1
        for path,items in grouped.items():
            tw=sum(x['reach'] for r,x,y in items)
            ow=sum(y['reach'] for r,x,y in items)
            weights=[min(x['reach'],y['reach']) for r,x,y in items]
            def delta():return sum(w*float(u[0]['crossTV']) for w,u in zip(weights,items))/sum(weights) if sum(weights)>0 else None
            a=delta()
            stages.append(dict(step=t,history=path,hands=len(items),legacyPassed=sum(r['level']=='pass' for r,x,y in items),
                               tsReach=tw,osReach=ow,crossTV_pp=None if a is None else 100*a,
                               maxTimeQ_pct=100*max(float(r['dq']) for r,x,y in items),
                               maxCrossQ_pct=100*max(float(r['crossDQ']) for r,x,y in items)))
    assert len(nodes)==len(game['steps'])*36 and len(stages)==6*len(game['steps'])
    assert all(abs(r['tsReach']-1)<1.e-12 and abs(r['osReach']-1)<1.e-12 for r in stages if r['history']=='root')
    for name,data in [('actions15',rows),('lines15',stages)]:
        with (folder/f'{name}.csv').open('w',newline='') as f:
            writer=csv.DictWriter(f,fieldnames=list(data[0]))
            writer.writeheader();writer.writerows(data)
    for step in game['steps']:
        g=[r for r in stages if r['step']==step]
        print(step,'passed',sum(r['legacyPassed'] for r in g),{r['history']:r['legacyPassed'] for r in g})
    print('Transitions from 400',dict(changes))
if __name__=='__main__':action_table(Path(__file__).resolve().parent)
