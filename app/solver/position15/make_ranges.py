"""Pocket 1.5, six-handed teaching priors, not equilibrium or population estimates.

Run directly to regenerate src/preflop15.json. All frequencies are percentages
per physical combo. A path is conditioned on the two active seats only, i.e.
no bunching from unknown folded cards. No rake or ante. See RANGES.md.
"""
import itertools
import json
from functools import lru_cache
from pathlib import Path

RANKS = 'AKQJT98765432'
SUITS = 'shcd'
SEATS = ('UTG','HJ','CO','BTN','SB','BB')
POST = ('SB','BB','UTG','HJ','CO','BTN')
DEPTHS = (40,100,200)
HANDS = [a+b if i==j else a+b+'s' if i<j else b+a+'o'
         for i,a in enumerate(RANKS) for j,b in enumerate(RANKS)]
# Ordered tiers determine the baseline frontier of the opening/continuing range.
# The groups are design choices; they are not a ranking of all-in equity.
TIERS = [
'AA KK QQ JJ TT AKs AQs AJs KQs AKo AQo',
'99 88 77 ATs KJs KTs QJs QTs JTs AJo KQo',
'66 55 A9s A8s A7s A5s A4s A3s A2s K9s Q9s J9s T9s 98s',
'44 A6s K8s K7s Q8s J8s T8s 87s 76s ATo KJo QJo',
'33 22 K6s K5s K4s K3s K2s Q7s Q6s T7s 97s 86s 65s 54s A9o KTo QTo JTo',
'Q5s Q4s Q3s J7s T6s 96s 85s 75s 64s A8o A7o A5o K9o Q9o J9o T9o',
'Q2s J6s J5s J4s T5s 74s 63s 53s 43s A6o A4o A3o A2o K8o K7o Q8o J8o T8o 98o',
'J3s J2s T4s T3s 95s 84s 73s 52s K6o K5o K4o Q7o J7o T7o 97o 87o 76o',
'T2s 94s 93s 83s 82s 72s 62s 42s 32s K3o K2o Q6o Q5o Q4o J6o T6o 96o 86o 75o 65o 54o',
'92s Q3o Q2o J5o J4o T5o 95o 85o 74o 64o 53o 43o',
]
G = {h:i for i,s in enumerate(TIERS) for h in s.split()}
assert len(G)==sum(len(t.split()) for t in TIERS) and set(G)<=set(HANDS)

def clip(p):
    return max(0,min(100,round(p)))

def gate(frontier, tier):
    return clip(50+70*(frontier-tier))

def actions(h,o,d,depth):
    """Return [open, flat, 3bet, call3, 4bet]. Folds are residuals per node."""
    tier = G.get(h,10)
    pair = len(h)==2
    suited = h.endswith('s')
    gap = RANKS.index(h[1])-RANKS.index(h[0])
    connector = suited and gap<=2 and h[0]!='A'
    wheel = h in ('A5s','A4s','A3s','A2s')
    deep = {40:-1,100:0,200:1}[depth]
    spec = (pair and tier>=1) or connector or wheel
    tilt = deep*(.42 if spec else .16 if suited else -.26 if not pair else 0)
    # Facing an unopened pot. No completing the SB in this model.
    of = (2.85,3.55,4.47,6.25,5.60)[o]
    op = gate(of+tilt,tier)
    # Response to an open. Positions not in the blinds still have players behind.
    bb,sb = d==5,d==4
    loose = [0,.17,.46,1,.90][o]
    ip3 = POST.index(SEATS[d])>POST.index(SEATS[o])
    frontier = (5.15+loose*2.30 if bb else 1.90+loose*1.85 if sb
                else 1.70+loose*2.0+(d-1)*.34)
    if o==4:frontier-=.55  # facing 3 BB from the SB
    defend = gate(frontier+tilt,tier)
    if h in ('AA','KK'): r=96 if bb else 100
    elif h in ('QQ','AKs','AKo'): r=85+10*loose
    elif h in ('JJ','AQs'):r=55+37*loose
    elif h in ('TT','AQo','AJs','KQs'):r=28+42*loose
    elif h in ('99','88','ATs','KJs','QJs','KQo','AJo'):r=12+23*loose
    elif wheel:r=(36 if h=='A5s' else 18)+12*loose
    elif connector:r=(10+8*loose) if tier<=5 else 5
    elif suited and h[0] in 'AKQ':r=8+10*loose
    else:r=2+5*loose if tier<=3 else 0
    r += deep*(3 if spec else -4 if tier<2 else 0)
    if sb:r=max(r,72-9*tier)
    if not sb and not bb and tier<3:r+=8
    if wheel: defend=max(defend,clip(r))
    if sb:defend=clip(defend*(1 if tier<2 else .72))
    three=min(defend,clip(r))
    flat=defend-three
    # Opener facing the 3-bet. A higher price tightens play; position mitigates it.
    frontier=1.42+2.08*loose+(.23 if not ip3 else -.18)
    cont=gate(frontier+tilt,tier)
    if h in ('AA','KK'):four=83-7*deep
    elif h in ('QQ','AKs','AKo'):four=52+25*loose-10*deep
    elif h in ('JJ','AQs'):four=15+19*loose-6*deep
    elif h in ('TT','AQo','AJs','KQs'):four=8+13*loose
    elif wheel:four=(23 if h=='A5s' else 10)+7*loose
    elif suited and h[0] in 'AK' and tier<5:four=6+5*loose
    else:four=0
    four=clip(four)
    call=max(0,cont-four)
    # Strategies are defined only where the opening path has positive mass.
    if not op:call=four=0
    return [op, flat, three, call, four]

@lru_cache(None)
def table(opener,defender,depth):
    o,d=SEATS.index(opener),SEATS.index(defender)
    if not (o<d and depth in DEPTHS):raise ValueError('invalid position pair or depth')
    return {h:actions(h,o,d,depth) for h in HANDS}

def combos(h):
    if len(h)==2:pairs=itertools.combinations(SUITS,2)
    elif h[2]=='s':pairs=zip(SUITS,SUITS)
    else:pairs=itertools.permutations(SUITS,2)
    return [h[0]+a+h[1]+b for a,b in pairs]

def ranges(opener,defender,depth,line='srp',board=()):
    """Positive per-combo path weights (IP, OOP), excluding board, before pair masking."""
    if line not in ('srp','3bet'):raise ValueError('invalid preflop line')
    if isinstance(board,str):board=[board[i:i+2] for i in range(0,len(board),2)]
    if len(set(board))!=len(board) or len(board)>5 or not set(board)<={r+s for r in RANKS for s in SUITS}:raise ValueError('invalid board')
    a,b={},{}
    for h,(op,flat,three,call,_) in table(opener,defender,depth).items():
        u,v=(op/100,flat/100) if line=='srp' else (op*call/10000,three/100)
        for c in combos(h):
            if c[:2] in board or c[2:] in board:continue
            if u:a[c]=u
            if v:b[c]=v
    return (a,b) if POST.index(opener)>POST.index(defender) else (b,a)

def generate():
    tables={f'{o}:{d}:{s}': list(table(o,d,s).values())
            for o,d in itertools.combinations(SEATS,2) for s in DEPTHS}
    return dict(hands=HANDS,actions=['open','flat','three','call','four'],tables=tables)

if __name__=='__main__':
    dst=Path(__file__).resolve().parents[2]/'src/preflop15.json'
    dst.write_text(json.dumps(generate(),separators=(',',':'))+'\n',encoding='utf8')
    print('45 position × depth tables written to',dst)
