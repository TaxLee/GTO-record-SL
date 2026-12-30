from make_ranges import ranges,POST
from pathlib import Path
import json
# amounts use 4 chips per big blind to keep the post-blind pot even.
SPEC=[
 ('U40','UTG','BB',40,'3bet','Qs8s6s',[33.333333,66.666667],60),
 ('C100','CO','BTN',100,'3bet','Kh7c7d',[25,75],60),
 ('H200','HJ','SB',200,'3bet','Ac9d4h',[33.333333,100],75),
 ('B100','BTN','BB',100,'srp','JsTs4s',[33.333333,75,125],60),
]
def scenario(key,op,df,depth,line,board,bets,raise_pct):
    x,y=ranges(op,df,depth,line,board)
    ip,oop=sorted((op,df),key=POST.index,reverse=True)
    raised=(3 if op=='SB' else 2.5) if line=='srp' else (8 if df==ip else 11)
    pot=2*raised+(.5 if 'SB' not in (ip,oop) else 0)+(1 if 'BB' not in (ip,oop) else 0)
    return dict(id=key,board=[board[i:i+2] for i in range(0,6,2)],pot=int(pot*4),stack=int((depth-raised)*4),ip=list(x),oop=list(y),wip=list(x.values()),woop=list(y.values()),sizes=[bets],**{'raise':[raise_pct]},steps=[250,500,1000,2000,3200],scenario=f'{op}:{df}:{depth}:{line}:{board}',seats=[ip,oop])
if __name__=='__main__':
    games=[scenario(*s) for s in SPEC]
    Path('cases.json').write_text(json.dumps(games,separators=(',',':'))+'\n')
    for c in games:print(c['id'],len(c['ip']),len(c['oop']),c['pot'],c['stack'],min(c['wip']),min(c['woop']))
