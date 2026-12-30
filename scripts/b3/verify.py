"""Independent, portable checks on the released subset and the retained rejection ledger."""
import gzip
import json
from collections import Counter

from scripts.b1.baseline import FULL, ROOT, digest, read, require
from scripts.b2.verify import verify as verify_b2
from .select import STEPS, NAMES, check_replay, orbit, select15

EVIDENCE = ROOT/'docs/evidence/b3'
BANK = ROOT/'app/src/evData18.json'


def blocked(weights, hands, s):
    cards = {*s['board'], s['hand'][:2], s['hand'][2:]}
    require(all(0 <= w <= 1 for w in weights), 'range')
    values = [w if h[:2] not in cards and h[2:] not in cards else 0
              for h,w in zip(hands, weights, strict=True)]
    total = sum(values)
    require(total > 0, 'empty posterior')
    return [v/total for v in values]


def verify_game(game, proof, replay, job, reasons):
    case = read(FULL/'data/200/case.json')
    meta = read(FULL/'data/200/meta.json')
    menus = dict(zip(meta['keys'], meta['public'], strict=True))
    require(game['id'] == 'D200v18' and game['mode']=='depth' and game['metrics']==[replay['cross']]
            and game['steps']==STEPS['ts'] and game['osSteps']==STEPS['os']
            and proof['checkpoints']==NAMES and set(proof['paths'])==set(menus)
            and all(game[f]==case[f] for f in ('ip','oop','wip','woop','board','stack','pot','depth','scenario')),
            'game identity')
    for side in STEPS:
        for root, step in zip(game[side], STEPS[side], strict=True):
            source = job['profiles'][side+str(step)]
            require(root=={k:source[k] for k in root} and set(root)=={'ip','upper','lower','nash','gains'},
                    'checkpoint root')
    seen = {orbit(s['id'].split('-')[0], s['board'], s['hand'])
            for g in read(ROOT/'app/src/evData17.json') if g['id']=='D200' for s in g['spots']}
    selected = set()
    for s in game['spots']:
        k, b, hand = s['id'].split('-')
        actor,d,paid,moves,hist = menus[k]
        side = ['ip','oop'][actor]
        require(hand==s['hand'] and hand in game[side] and s['seat']==side.upper()
                and s['pot']==game['pot']+sum(paid) and s['actions']==moves and s['history']==hist
                and len(s['board'])==3+d and s['board'][:3]==game['board']
                and len(set(s['board']+[hand[:2],hand[2:]]))==5+d, 'menu or blockers')
        key = orbit(k, s['board'], hand)
        require(key not in seen, 'duplicate')
        seen.add(key)
        require(all(len(s[t])==3 for t in STEPS) and all(
            len(r['q'])==len(r['p'])==len(moves) and all(0 <= p <= 1 for p in r['p'])
            and abs(sum(r['p'])-1)<1e-10 and 0 <= r['reach'] <= 1
            and all(-756 <= q <= s['pot']+756 for q in r['q']) for t in STEPS for r in s[t]),
            'action evidence')
        post = ''.join(s['board'])+':'+'/'.join(hist)
        hands = game['oop' if actor==0 else 'ip']
        a, bpost = [blocked(src['basePost'][post], hands, s) for src in (game,proof['alternate'])]
        tv = sum(abs(x-y) for x,y in zip(a,bpost,strict=True))/2
        require(abs(tv-s['opponentTV']) < 1e-12 and tv <= .10+1e-10 and
                select15.judge(game,s)==s['status']=='pass', 'admission')
        selected.add((k,int(b),game[side].index(hand)))
    total = [Counter() for _ in range(3)]
    authorized = set()
    for k, (actor,d,_,_,_) in menus.items():
        node = proof['paths'][k]
        require(node['seat']==game['seats'][actor] and node['street']==d+3, 'path')
        total[d].update(node['counts'])
        if d==2:
            require(0 <= node['upper'] < 1e-5-1e-10 and set(node['counts'])=={'low'}, 'river')
        else:
            require(len(reasons[k])==[1,23][d], 'board table')
            for b,row in enumerate(reasons[k]):
                require(len(row)==meta['shape'][actor] and set(row)<={*range(9),255}, 'private table')
                authorized.update((k,b,i) for i,v in enumerate(row) if v==0)
    require(selected == authorized and len(selected)==len(game['spots']), 'released decisions')
    require(total==game['reviewed']['streets'] and [sum(s[label] for label in proof['labels'][:6])
            for s in total]==game['counts']==[4410,1013320,114413040], 'totals')
    return len(selected)


def verify():
    job, report = verify_b2()
    files = [BANK, BANK.with_name("analysis18.json"), *[EVIDENCE/name for name in ('proof.json','reasons.gz','replay.json')]]
    require({path.name:digest(path) for path in files}==read(EVIDENCE/'digests.json'), 'B3 digests')
    replay = read(EVIDENCE/'replay.json')
    check_replay(replay, job, report['manifest'])
    game, = read(BANK)
    panel = read(BANK.with_name('analysis18.json'))
    require(panel['id'] == game['id'] and panel['total'] == game['infosets'] and
            panel['ref'] == [dict(checked=r['agreement']['checked'], error=r['agreement']['maxAbs']['maxQ'])
                             for r in replay['native'].values()], 'displayed evidence')
    for side in STEPS:
        require([v['n'] for v in panel[side]] == STEPS[side] and
                [v['root'] for v in panel[side]] == game[side], 'displayed checkpoints')
    with gzip.open(EVIDENCE/'reasons.gz') as f:
        return verify_game(game,read(EVIDENCE/'proof.json'),replay,job,json.load(f))


if __name__ == '__main__':
    print('B3 OK', verify(), 'released decisions')
