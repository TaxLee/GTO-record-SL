"""Require the selected main-tree examples to clear the original arithmetic as well.
The release audit uses the guarded CFR+ trajectory as primary cross-check.
"""
from deck16 import *
def check(deck,legacy):
    g=Game()
    game,river=deck
    old=[dict(np.load(legacy/f'os{n}.npz')) for n in game['steps']]
    oldgame={**game,'os':[read(legacy/f'os{n}.json') for n in game['steps']]}
    items={}
    denied=set()
    for s in game['spots']:
        if s['status']!='pass':continue
        k,b,h=s['id'].split('-')
        side,d,z,a,hist=g.menu[k]
        assert d<2
        i=g.H[side].index(h)
        row=lambda w:dict(q=w[k+'q'][int(b),i].tolist(),p=w[k+'p'][int(b),i].tolist(),reach=float(w[k+'r'][int(b),i]))
        other=[row(w) for w in old]
        oldresult=select15.judge(oldgame,{**s,'os':other})
        new_old=select15.judge(oldgame,{**s,'ts':s['os'],'os':other})
        if oldresult!='pass' or new_old!='pass':denied.add(s['id'])
        s['precision']=other
        if s['id'] in denied:s['status']='precision'
        items[s['id']]=dict(primaryVsLegacy=oldresult,guardedVsLegacy=new_old,legacy=other)
    game['precisionRoots']=oldgame['os']
    print('legacy arithmetic audit',len(items),'held back',sorted(denied),flush=True)
    return dict(roots=oldgame['os'],excluded=sorted(denied),items=items)
if __name__=='__main__':
    p=argparse.ArgumentParser()
    for q in ['input','legacy','report','output']:p.add_argument(q,type=Path)
    a=p.parse_args();deck=read(a.input)
    save(check(deck,a.legacy),a.report)
    save(deck,a.output)
