"""Checks shared by the lightweight B2 audit and the local binary archive audit."""
import math
import re

from scripts.b1.baseline import FULL, ROOT, digest, read, require
from scripts.b1.verify import EVIDENCE as B1, RUN_LOCK as B1_LOCK, check_path_totals
from scripts.proof18.bindings import joint
from .common import GIB, KEEP, LIMIT, PLAN, SMALL, STEPS, WEIGHTED, source_hashes

NAMES = [engine+str(step) for engine, steps in PLAN.items() for step in steps]
DATA = FULL/'data/200'
FORMAT = 'pocket.b2.v1'
EVIDENCE = ROOT/'docs/evidence/b2'


def decision(values):
    # Pre-registered end points only. A passing global test never grades a hand.
    for name in ('ts800', 'os2400', 'early2400'):
        require(math.isfinite(values[name]) and values[name] >= 0, 'invalid gap')
    if values['ts800'] > .09:
        return None
    if values['os2400'] <= .09:
        return 'os'
    if values['early2400'] <= .09:
        return 'early'
    return None


def check_plan(m):
    require(m['status'] == 'evaluated' and m['plan'] == {
        'ts': [450, 600, 800], 'os': [400, 800, 1000, 1200, 1600, 2000, 2400],
        'early': [800, 1000, 1200, 1600, 2000, 2400]
    } and m['keep'] == .05 and set(m['profiles']) == set(NAMES), 'B2 checkpoint plan')
    require(m['sources'] == source_hashes() and m['runner'] == digest(ROOT/'scripts/b2/solve.py'),
            'solver source drift')
    require(digest(B1/'run.json') == B1_LOCK, 'B1 source')
    for f, sha in read(B1/'run.json')['digests'].items():
        require(digest(ROOT/f) == sha, 'B1 digest '+f)
    small = read(B1/'b1-small/summary.json')['small']
    require(set(m['small']) == {'100','200'} and set(m['inputs']) == {'small100','small200','200'}, 'scope')
    for depth, count in SMALL.items():
        a, b = m['small'][str(depth)], small[str(depth)]
        require(m['inputs'][f'small{depth}'] == b['inputs'], 'small input')
        require([r['step'] for r in a['native']] == STEPS and
                [r['step'] for r in a['native'] if r['passed']] == b['openSpielMatchingSteps'] and
                all(sum(s['n'] for s in r['policyByStreet']) == count for r in a['native']), 'native check')
        require([q['t'] for q in a['dc']] == [1, 2, 3, 4] and all(sum(q['n']) == count for q in a['dc']) and
                [(q['path'],q['combos']) for q in a['cold']] ==
                [(q['path'],q['combos']) for q in b['dcfr']['above1eMinus9']] and
                all(max(q['maxRegretDense'],q['maxRegretReplay']) < 1e-12 for q in a['cold']), 'DCFR check')
        require(len(a['direct']) == 3 and sum(q['actions'] for q in a['direct']) == count and
                all(0 <= q['realization'] < 1e-10 and 0 <= q['mix'] < 1e-10 and
                    0 <= q['above1e5'] < 1e-8 for q in a['direct']), 'direct accumulation')
    require(m['inputs']['200'] == read(B1/'b1-200-ts/manifest.json')['inputs'] ==
            read(B1/'b1-200-os/manifest.json')['inputs'], 'input drift')
    require(m['limits'] == dict(seconds=LIMIT, threads=4, GiB=8) and 0 < m['elapsedSeconds'] < LIMIT and
            all(s['exit'] == 0 and 0 < s['peakBytes'] <= 8*GIB for s in m['timings'].values()) and
            sum(s['cpuSeconds'] for s in m['timings'].values()) < 6*3600, 'budget')
    expected = {'solvets','solveos','inspect','proof','prepare'} | {'ev'+k for k in NAMES}
    expected.update('recoverearly'+str(s) for s in WEIGHTED)
    require(expected <= m['timings'].keys(), 'missing stage')
    require(m['cpu'] and m['target'] and m['flags'][-3:] == ['-fno-fast-math','-ffp-contract=off','-pthread']
            and set(m['binaries']) == {'trace','dcfr','plus','direct','ev'}, 'build record')
    for name, profile in m['profiles'].items():
        weighted = name.startswith('early')
        extensions = {'.bin','.txt','.rows','.json'} | ({'.mixture.json'} if weighted else set())
        require(set(profile['digests']) == extensions and all(
            re.fullmatch('[0-9a-f]{64}', h) for h in profile['digests'].values()), 'profile digests')
        if weighted:
            require(profile.get('parents') == {p:m['profiles'][p]['digests']['.bin']
                    for p in ('os400','os'+name[5:])}, 'wrong trajectory')
        else:
            require('parents' not in profile, 'unexpected parent')


def check_mixture(record, step, meta):
    total = step*(step+1)//2
    discount = (1-KEEP)*(400*401//2)
    require(step in WEIGHTED and record['first'] == 1 and record['cutAt'] == 400 and
            record['last'] == step and record['earlyCoefficient'] == KEEP and
            record['newWeight'] == total and record['oldWeight'] == discount and
            record['windowWeight'] == total-discount and record['nodes'] == 322 and
            record['zeroPolicy'] == 'uniform' and len(record['streets']) == 3, 'weight schedule')
    for street, row in enumerate(record['streets']):
        physical = sum((1,47,47*46)[street]*meta['shape'][s] for s,d,*_ in meta['public'] if d == street)
        require(row['physical'] == physical and 0 < row['legal'] <= physical and
                row['zero'] == row['negativeRoundoff'] == row['zeroActions'] == 0 and
                0 <= row['maxMassError'] <= 1e-9 and 0 <= row['maxMixError'] <= 1e-10, 'mixture control')


def path_summary(path, meta):
    # An actor's local BR contribution is already weighted by reach. Count it
    # exactly once, even when a path is split across actions in the row table.
    paths = {}
    rows = path.read_text().splitlines()[1:]
    for k, node, row in zip(meta['keys'], meta['public'], rows, strict=True):
        values = list(map(float,row.split()))
        require(k not in paths and 0 <= values[0] <= 1+1e-9 and
                all(v >= 0 for v in values[4::5]), 'reach or duplicate path')
        if k != 't':
            require(abs(values[0]-paths[k[:-1]]['actions'][int(k[-1])]) < 1e-9, 'child reach '+k)
        paths[k] = dict(seat=node[0], street=node[1], loss=values[2], actions=values[4::5])
    top = [max((k for k,x in paths.items() if x['street']==d), key=lambda k: paths[k]['loss']) for d in range(3)]
    return dict(tracked={k:paths[k]['loss'] for k in ['t','t0','t1']},
                top=[dict(key=k,seat=paths[k]['seat'],loss=paths[k]['loss']) for k in top])


def review(m, folder):
    check_plan(m)
    meta, case = read(DATA/'meta.json'), read(DATA/'case.json')
    for key in ('case.json', 'meta.json'):
        require(digest(DATA/key) == m['inputs']['200'][key], 'wrong tree')
    mass = float(joint(case).sum())
    require(case['pot'] == 90 and case['stack'] == 756 and meta['pairs'] == 48904 and
            meta['shape'] == [174,316] and len(set(meta['keys'])) == 322, 'tree dimensions')
    baseline = {k:v for engine in ('ts','os')
                for k,v in read(B1/f'b1-200-{engine}/manifest.json')['profiles'].items()}
    paths, gaps = {}, {}
    for name in NAMES:
        p = m['profiles'][name]
        for ext, sha in p['digests'].items():
            if ext not in ('.rows','.bin'):
                require(digest(folder/(name+ext)) == sha, 'output digest '+name+ext)
        file = folder/(name+'.txt')
        root = check_path_totals(file, meta, mass)
        require(all(p[k] == v for k,v in root.items()), 'root mismatch '+name)
        require(read(folder/(name+'.json'))['root'] == {k:root[k] for k in ('ip','lower','upper','nash','gains')},
                'analysis mismatch '+name)
        if name in baseline:
            old = baseline[name]
            compare = dict(nashDelta=p['nash']-old['nash'], ipDelta=p['ip']-old['ip'],
                           same={k:h == old['digests'][k] for k,h in p['digests'].items() if k in old['digests']})
            require(compare == p['baseline'], 'B1 comparison')
        if name.startswith('early'):
            check_mixture(read(folder/(name+'.mixture.json')), int(name[5:]), meta)
        paths[name] = path_summary(file, meta)
        gaps[name] = root['nash']
    return dict(format=FORMAT, candidate=decision(gaps), gate='global only', gradedAdded=0,
                pathCount=len(paths)*len(meta['keys']), paths=paths)
