"""Verify the retained B1 run. This tool cannot generate, replace or approve a quiz."""
import math
import os
import re
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

from scripts.proof18.archive import MANIFEST
from scripts.proof18.bindings import joint
from .baseline import FLAGS, PLUS, STEPS, FULL, ROOT, check_input, digest, read, require, root_values

EVIDENCE = ROOT / 'docs/evidence/b1'
COMMIT = 'f81101994b740272ce1638b88f7b61246e500419'
RUN_LOCK = '449bed4daa33117a979d675fdec3e851ed36ded404ca98dd3f01b685158fc568'
TEXAS = '02c8021ee1307c18aa1e76b772c6ae1451601bc6'
INPUTS = ('case.json', 'meta.json', 'public.bin', 'map.npz')


def inputs(folder):
    return {k: digest(folder/k) for k in INPUTS}


def verify_plan(m, depth, engine, game_list):
    plan = STEPS[depth]
    names = {e: e + str(v[-1]) for e, v in plan.items()}
    require(m['format'] == 'pocket.b1.v1' and m['status'] == 'evaluated' and m['commit'] == COMMIT
            and m['solverBaseline'] == MANIFEST and (m['depth'], m['engine']) == (depth, engine),
            'source or status')
    require(m['flags'] == (FLAGS if engine == 'ts' else PLUS) and m['evaluatorFlags'] == FLAGS
            and m['compiler'].endswith('13.3.0') and m['threads'] == 4 and m['python'].startswith('3.12.')
            and 'open-spiel==2.0.2' in m['versions'], 'execution environment')
    require(m['average'] == ('own-reach * t^2' if engine == 'ts' else 'own-reach * t'), 'averaging')
    require(m['checkpointPlan'] == plan and m['selected'] == plan[engine][-3:] and m['parents'] == names
            and set(m['profiles']) == {engine+str(n) for n in plan[engine]}, 'checkpoint plan')
    main, turn, river = [g for g in game_list if g['depth'] == depth]
    require(main['id'] == f'D{depth}' and main['steps'] == plan['ts'][-3:] and main['osSteps'] == plan['os'][-3:]
            and not main.get('osWeight'), 'historical main checkpoints')
    for g in (turn, river):
        require(g['parent'] == names['ts'] and g['alternate']['parent'] == names['os'], 'historical parent')
    # Names identify the recipe only. No B1 trajectory may replace a historical parent by name.
    return names[engine]


def check_path_totals(file, meta, mass):
    root = root_values(file)
    require(abs(mass-root['mass']) < 1e-7, 'blocked deal mass')
    rows = file.read_text().splitlines()[1:]
    sums = [[[] for _ in range(3)] for _ in range(2)]
    for path, (seat, street, _, actions, _), line in zip(meta['keys'], meta['public'], rows, strict=True):
        values = list(map(float, line.split()))
        require(len(values) == 4 + 5*len(actions) and all(map(math.isfinite, values))
                and values[2] >= 0 and abs(math.fsum(values[4::5])-values[0]) < 1e-9,
                'public action rows ' + path)
        if path == 't':
            require(abs(values[0]-1) < 1e-9 and abs(values[3]+root['ip']-90) < 1e-9, 'zero sum')
        sums[seat][street].append(values[2])
    for i, gain in enumerate((root['upper']-root['ip'], root['ip']-root['lower'])):
        totals = [math.fsum(street) for street in sums[i]]
        require(abs(math.fsum(totals)-gain) < 1e-10
                and all(abs(v-w) < 1e-10 for v, w in zip(totals, root['gains'][i], strict=True)), 'seat/street')
    return root


def check_agreement(data, root, depth):
    detail = data['individual'].values()
    require(data['checked'] == sum(r['actions'] for r in detail) == {100: 10274, 200: 12250}[depth]
            and data['threeStreet'] == {k:root[k] for k in ('ip','lower','upper','nash')}
            and abs(data['flopOnly']['ip']-root['ip']) == data['rootEVdiff'] < 1e-7
            and 0 <= data['flopOnly']['flopNash'] < root['nash'] + 1e-8, 'native continuation')
    for field in ('maxQ', 'maxProb', 'maxReach'):
        require(max(r[field] for r in detail) == data['maxAbs'][field] < 1e-7, 'native ' + field)


def check_files(folder, manifest, names, selected):
    expected = {k+'.txt' for k in names} | {k+'.json' for k in selected} | {'agreement.json'}
    require(manifest['files'] == {f: digest(folder/f) for f in expected}, 'output digest')


def check_full(folder, regenerated, depth, engine, games):
    m = read(folder/'manifest.json')
    last = verify_plan(m, depth, engine, games)
    require(m['inputs'] == inputs(regenerated) and m['policyBytes'] == check_input(regenerated, depth),
            'regenerated inputs')
    meta = read(regenerated/'meta.json')
    mass = joint(read(regenerated/'case.json')).sum()
    row_bytes = sum(meta['classes'][d]*meta['shape'][s]*(1+2*len(a))*8
                    for s,d,_,a,_ in meta['public'] if d < 2)
    selected = [engine+str(n) for n in m['selected']]
    check_files(folder, m, m['profiles'], selected)
    archive = FULL/'data'/str(depth)
    same = []
    for name, profile in m['profiles'].items():
        root = check_path_totals(folder/(name+'.txt'), meta, mass)
        require(profile == dict(root, digests=profile['digests'], rowBytes=row_bytes)
                and profile['digests']['.txt'] == m['files'][name+'.txt']
                and all(re.fullmatch('[0-9a-f]{64}', profile['digests'][k]) for k in ('.rows','.bin')),
                'profile ' + name)
        if name in selected:
            data = read(folder/(name+'.json'))
            require(data['root'] == {k:root[k] for k in ('ip','lower','upper','nash','gains')}, 'analysis')
            same.append(digest(archive/'public'/(name+'.txt')) == m['files'][name+'.txt'])
    final = m['profiles'][last]
    check_agreement(read(folder/'agreement.json'), final, depth)
    matches_policy = final['digests']['.bin'] == read(archive/'ref'/last/'cut.json')['sha256']
    # Regression assertions describe this one recorded run. Never use them to
    # select an iteration in a new run or to replace the actual grading rules.
    expected_match = (depth, engine) != (100, 'ts')
    require(same == [expected_match]*3 and matches_policy == expected_match, 'v1.7 comparison')
    require(final['passesGlobalOnly'] == ((depth, engine) != (200, 'os')), 'B1 global status')
    print(f"{depth} BB {last} {final['ratio']:.9%} global={final['passesGlobalOnly']} "
          f"v1.7 public={sum(same)}/3 policy={matches_policy}")
    return len(m['profiles'])


def check_small(summary, temp):
    require(summary['source'] == COMMIT and summary['texasCommit'] == TEXAS and summary['threads'] == 1
            and len(summary['patches']) == 5 and summary['dcfrFlags'].split() == FLAGS
            and summary['nativeBuild'] == digest(FULL.parent/'texas_console.mk'), 'small source')
    for name, sha in summary['patches'].items():
        require(digest(FULL.parent/name) == sha, 'patch ' + name)
    for depth, count in [('100', 1889712), ('200', 3478783)]:
        small = summary['small'][depth]
        native = summary['nativeInputs'][depth]
        require(small['inputs'] == inputs(temp/('small'+depth)) and native['nativeRangeOrderValid']
                and native['nativeFloat32WeightsValid'] and native['menu'] == (198 if depth=='100' else 322)
                and native['legalPairs'] == (44996 if depth=='100' else 48904), 'small inputs')
        for n, row in zip([1,2,3,4], small['dcfr']['records'], strict=True):
            require(row['t'] == n and sum(row['n']) == count, 'dense DCFR')
        for n, row, tx in zip([1,2,4], small['binary32Replay'], small['texasComparison'], strict=True):
            require(n == row['n'] == tx['n'] and row['count'] == count and row['nonzero'] == 0
                    and row['nativeSha256'] == tx['nativeBinary']
                    and small['checkpoints'][f'ts{n}.bin'] == tx['tsBinary'], 'native TexasSolver')
        for step, row in zip([1,2,4,10,20,50,100], small['openSpiel'], strict=True):
            require(step == row['step'] and sum(r['n'] for r in row['policyByStreet']) == count,
                    'native OpenSpiel')
        require([r['step'] for r in small['openSpiel'] if r['passed']] == small['openSpielMatchingSteps'],
                'small labels')
        print(depth, 'BB small OpenSpiel matching steps', small['openSpielMatchingSteps'])


def verify():
    require(__debug__ and sys.version_info[:2] == (3,12), 'Python 3.12 with assertions required')
    require(digest(EVIDENCE/'run.json') == RUN_LOCK, 'B1 manifest digest')
    run = read(EVIDENCE/'run.json')
    require(run['source'] == COMMIT, 'B1 source commit')
    for name, sha in run['digests'].items():
        require(digest(ROOT/name) == sha, 'B1 run lock ' + name)
    games = read(ROOT/'app/src/evData17.json')
    with TemporaryDirectory(prefix='pocket-b1-') as directory:
        temp = Path(directory)
        subprocess.run([sys.executable, '-B', FULL/'prepare17.py', temp, 'small100','small200','100','200'],
                       check=True, env=dict(os.environ, OPENBLAS_NUM_THREADS='1', OMP_NUM_THREADS='1'))
        check_small(read(EVIDENCE/'b1-small/summary.json'), temp)
        total = sum(check_full(EVIDENCE/f'b1-{d}-{e}', temp/str(d), d, e, games) for d in STEPS for e in STEPS[d])
        require(total == 20, 'incomplete run')
        print('OK B1', total, 'evaluated checkpoints. Research only.')


if __name__ == '__main__':
    verify()
