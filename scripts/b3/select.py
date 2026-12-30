"""Build a separate D200v18 bank. Keep all historical decisions and parents intact."""
import argparse
from collections import Counter
import gzip
from itertools import permutations
import json
from pathlib import Path
import sys

import numpy as np

from scripts.b1.baseline import FULL, ROOT, digest, read, require, write
from scripts.b1.verify import inputs
from scripts.b2.verify import verify
from .replay import NAMES, STEPS

sys.path.insert(0, str(FULL))
from main17 import analyze, Case, View, item, measure16, pack, post, save, select15, snap

SUITS = [str.maketrans('cdh', ''.join(p)) for p in permutations('cdh')]


def orbit(k, board, hand):
    return k, min((''.join(board).translate(p), *sorted([hand[:2].translate(p), hand[2:].translate(p)]))
                  for p in SUITS)


def check_replay(record, job, manifest):
    require(record['manifest'] == manifest and record['checkpoints'] == NAMES, 'wrong trace')
    for name in ('ts800', 'os2400'):
        spec = job['profiles'][name]
        evidence = record['native'][name]
        a, m = evidence['agreement'], evidence['summary']
        require(m['profileSHA256'] == spec['digests']['.bin'] and m['source'] == name+'.bin'
                and m['checks']['checkedActions'] == a['checked'] == 12250, 'native policy')
        require(all(a['threeStreet'][key] == spec[key] for key in ('ip','nash','lower','upper'))
                and 0 <= spec['nash'] <= .09, 'global bound')
        require(all(0 <= x < 1e-7 for x in [a['rootEVdiff'], *a['maxAbs'].values()]) and
                a['maxAbs']['maxQ'] == max(x['maxQ'] for x in a['individual'].values()), 'native EV')
    profiles = job['profiles']
    for ip, oop, key in [('ts800','os2400','tsIP_osOOP'), ('os2400','ts800','osIP_tsOOP')]:
        require(profiles[ip]['lower']-1e-8 <= record['cross'][key] <= profiles[oop]['upper']+1e-8, 'cross EV')
    for key in ('tv','absQ','absV'):
        x = record['cross'][key]
        require(len(x) == 3 and all(0 <= v <= (1 if key == 'tv' else 2000) for v in x), 'common reach')


def build(job, dest):
    require(__debug__, 'assertions required')
    locked, report = verify()
    replay = read(dest/'replay.json')
    check_replay(replay, locked, report['manifest'])
    source = job/'200'
    require(inputs(source) == locked['inputs']['200'], 'wrong inputs')
    for name in NAMES:
        for ext in ('.bin','.txt','.rows'):
            require(digest(source/(name+ext)) == locked['profiles'][name]['digests'][ext], 'source '+name+ext)
    c = Case(source)
    views = [View(c, name, raw=name in ('ts800','os2400')) for name in NAMES]
    game = pack(c.c, '200 BB · 主树计分（1.8）', 'depth', c.counts, len(c.g.pairs))
    game.update(id='D200v18', scenario=c.c['scenario'], steps=STEPS['ts'], osSteps=STEPS['os'],
                context='UTG 开至 2.5 BB，BB 再加到 11 BB，UTG 跟注。采用 200 BB 原始线性平均延长解，逐题复核六期策略。',
                ts=[v.root for v in views[:3]], os=[v.root for v in views[3:]], metrics=[replay['cross']])
    gap = max(views[i].root['nash'] for i in (2,5))/c.g.P
    seen = {orbit(s['id'].split('-')[0], s['board'], s['hand'])
            for g in read(ROOT/'app/src/evData17.json') if g['id']=='D200' for s in g['spots']}
    stages = [Counter() for _ in range(3)]
    paths, pool, rows = {}, [[], []], {}
    labels = measure16.LABELS
    for k, (actor, d, paid, moves, hist) in c.menu.items():
        valid = c.maps[f'valid{actor}{d}']
        counts = Counter()
        paths[k] = dict(seat=game['seats'][actor], street=d+3, counts=counts)
        if d == 2:
            # maxReach is the maximum private probability, not the public path mass.
            upper = min(v.stats[k]['maxReach'] for v in views)
            require(0 <= upper < 1e-5-1e-10, 'river needs full private rows')
            counts['low'] = int(c.mult[d]@valid.sum(axis=1))
            paths[k]['upper'] = upper
        else:
            raw = [v.rows[k] for v in views]
            grade = measure16.classify(raw, c.g.P+sum(paid), gap)
            weights = np.broadcast_to(c.mult[d][:,None], valid.shape)
            for j, label in enumerate(labels):
                counts[label] = int(weights[valid & (grade == j)].sum())
            # One primary exclusion reason for each canonical hand. A blocked hand has no decision.
            rows[k] = np.where(valid, grade, 255).astype('uint8')
            for b in np.flatnonzero(((grade == 0) & valid).any(axis=1)):
                board = c.board(d,b)
                indices = np.flatnonzero(valid[b] & (grade[b]==0))
                legal = (c.ok if actor==0 else c.ok.T)[indices]
                posteriors = []
                for v in (views[2], views[5]):
                    w = v.weights(k,board)
                    blocked = w[1-actor]*legal
                    total = blocked.sum(axis=1)
                    reach = w[actor][indices]*total/c.mass/c.g.ways[d]
                    require((total>0).all() and np.max(abs(reach-v.rows[k][b,indices,0])) < 1e-11, 'private reach')
                    posteriors.append(blocked/total[:,None])
                tvs = .5*abs(posteriors[0]-posteriors[1]).sum(axis=1)
                for i, tv in zip(indices, tvs, strict=True):
                    if tv > .10+1e-10:
                        counts['posterior'] += int(c.mult[d][b])
                        rows[k][b,i] = 6
                        continue
                    hand = c.H[actor][i]
                    reach = min(x[b,i,0] for x in raw)
                    q = views[2].rows[k][b,i,1+len(moves):]
                    pool[d].append((-float(reach), k, int(b), int(i), float(tv), orbit(k,board,hand),
                                    hand[0]+hand[2]+str(hand[1]==hand[3]), int(np.argmax(q))))
        stages[d].update(counts)
    used, proof = Counter(), {}
    for d, target in enumerate((48,72)):
        candidates = []
        for entry in sorted(pool[d]):
            _, k,b,i,_,key,_,_ = entry
            if key in seen:
                rows[k][b,i] = 7
            else:
                seen.add(key)
                rows[k][b,i] = 8
                candidates.append(entry)
                paths[k]['unique'] = paths[k].get('unique',0)+1
        def priority(entry):
            reach,k,b,_,_,_,h,j = entry
            return (2*used[k]+used[(k,j)]+3*used[h]+used[(d,b)], reach)
        for _ in range(min(len(candidates), target)):
            chosen = min(candidates, key=priority)
            candidates.remove(chosen)
            _,k,b,i,tv,_,h,j = chosen
            actor,_,paid,moves,hist = c.menu[k]
            board = c.board(d,b)
            q = item(f'{k}-{b}', board, c.H[actor][i], (actor,paid,moves,hist), c.g.P)
            q['ts'], q['os'] = [[snap(v.rows[k][b,i]) for v in track] for track in (views[:3], views[3:])]
            q['opponentTV'] = tv
            q['status'] = select15.judge(game,q)
            require(q['status']=='pass' and tv <= .10+1e-10, 'independent verdict')
            post(game,q,views[2].weights(k,board)[1-actor])
            post(proof.setdefault('alternate',{'basePost':{}}), q, views[5].weights(k,board)[1-actor])
            game['spots'].append(q)
            used.update([k,(d,b),h,(k,j)])
            paths[k]['selected'] = paths[k].get('selected',0)+1
            rows[k][b,i] = 0
    for d, stage in enumerate(stages):
        require(sum(stage[key] for key in labels) == c.counts[d], 'private hand totals')
    game['reviewed'] = dict(total=sum(c.counts), passed=sum(a['pass'] for a in stages), streets=stages)
    # The compact proof stores one byte per canonical hand for the first two streets.
    proof.update(paths=paths, labels=[*labels, 'posterior','duplicate','notSelected'], checkpoints=NAMES)
    with gzip.GzipFile(filename=str(dest/'reasons.gz'), mode='wb', mtime=0) as out:
        out.write(json.dumps({k:r.tolist() for k,r in rows.items()},separators=(',',':')).encode())
    write(dest/'proof.json', proof)
    panel = dict(id=game['id'], depth=200, combos=c.g.n, pairs=game['pairs'], total=game['infosets'],
                 paths=len(c.menu), ref=[dict(checked=a['agreement']['checked'], error=a['agreement']['maxAbs']['maxQ'])
                                         for a in replay['native'].values()])
    for side, track in zip(STEPS, [views[:3], views[3:]], strict=True):
        panel[side] = [dict(n=n, **analyze(v)) for n,v in zip(STEPS[side],track,strict=True)]
    save(dest/'analysis18.json', panel)
    save(dest/'evData18.json', [game])
    print('pre-screen', stages, 'selected', Counter(len(s['board']) for s in game['spots']))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('job', type=Path)
    parser.add_argument('dest', type=Path)
    args = parser.parse_args()
    build(args.job, args.dest)
