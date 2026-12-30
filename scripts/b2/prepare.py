"""B2 preflight. Two uncompressed small-deck checks and independent early-weight accumulation."""
import argparse
import platform
import shutil
import subprocess
import sys
from pathlib import Path

import numpy as np

from scripts.b1.baseline import FULL, ROOT, check_input, digest, read, require, root_values
from scripts.b1.verify import EVIDENCE, check_path_totals
from scripts.proof18.bindings import joint
from .build import FLAGS, build
from .common import Job, SMALL, STEPS, KEEP, locked_inputs

CUT, END = 400, 800


def compare_direct(folder, direct, mixed):
    # Re-expand each physical deal and recompute the active player's realization
    # along its entire prefix. The tested recovery uses representative boards.
    meta = read(folder/'meta.json')
    with np.load(folder/'map.npz', allow_pickle=False) as z:
        maps = dict(z)
    shape = meta['shape']
    menu = dict(zip(meta['keys'], meta['public'], strict=True))

    def expand(path):
        views = {}
        with path.open('rb') as stream:
            for k, (seat, street, _, moves, _) in menu.items():
                h, n, a = shape[seat], meta['classes'][street], len(moves)
                buf = np.fromfile(stream, '<f8', n*a*h).reshape(n, a, h).transpose(0, 2, 1)
                views[k] = buf[maps[f'id{street}'][:, None], maps[f'hand{seat}'][maps[f'perm{street}']]]
            require(not stream.read(1), 'excess policy data')
        return views

    tables = list(map(expand, [mixed, direct, folder/f'os{CUT}.bin', folder/f'os{END}.bin']))
    share = (1-KEEP)*CUT*(CUT+1)/(END*(END+1))
    rows = [dict(actions=0, realization=0., mix=0., conditional=0., above1e5=0.) for _ in range(3)]
    for k, (seat, d, _, moves, _) in menu.items():
        ids, perm = maps[f'id{d}'], maps[f'perm{d}']
        valid = (ids[:, None] >= 0) & maps[f'valid{seat}{d}'][ids[:, None], maps[f'hand{seat}'][perm]]
        seq = []
        index = np.arange(52**d)
        for table in tables:
            reach = np.ones_like(valid, dtype=float)
            for pos in range(1, len(k)):
                actor, street, *_ = menu[k[:pos]]
                if actor == seat:
                    reach *= table[k[:pos]][index//(52**(d-street)), :, int(k[pos])]
            seq.append((reach[:, :, None]*table[k])[valid])
        diff = abs(tables[0][k]-tables[1][k])[valid]
        row = rows[d]
        row['actions'] += diff.size
        for key, error in [('realization', abs(seq[0]-seq[1])),
                           ('mix', abs(share*seq[2]+(1-share)*seq[0]-seq[3])),
                           ('conditional', diff), ('above1e5', diff[seq[1].sum(1) >= 1e-5])]:
            require(np.isfinite(error).all(), 'small nonfinite')
            row[key] = max(row[key], float(error.max(initial=0.)))
    for row in rows:
        require(max(row['realization'], row['mix']) < 1e-10 and row['above1e5'] < 1e-8, 'direct mismatch')
    return rows


def small(job, depth, count):
    folder = job.path/f'small{depth}'
    binary = job.path/'bin'
    tag = str(depth)
    job.run('trace'+tag, binary/'trace', folder)
    dc = read(job.run('dc'+tag, sys.executable, FULL/'proof/verify_dcfr.py', folder))
    require([x['t'] for x in dc['records']] == [1, 2, 3, 4] and
            all(sum(x['n']) == count and max(x['maxRemaining']) <= 1e-9 for x in dc['records']), 'small DCFR')
    job.run('linear'+tag, binary/'plus', folder, *STEPS, CUT, END)
    dest = job.path/f'spiel{tag}.json'
    job.run('spiel'+tag, sys.executable, FULL/'reference/small.py', folder, dest, *STEPS)
    native = read(dest)
    require(native['pairs'] == 6 and native['case'] == read(folder/'case.json') and
            [r['step'] for r in native['records']] == STEPS and
            all(sum(x['n'] for x in r['policyByStreet']) == count for r in native['records']) and
            all(r['passed'] for r in native['records'][:2]), 'OpenSpiel initial comparison')
    for engine in ['ts', 'os']:
        stem = folder/f'{engine}4'
        policy = stem.with_suffix('.bin')
        job.run(f'{engine}4check{tag}', binary/'ev', folder, policy, policy, stem)
        root = check_path_totals(stem.with_suffix('.txt'), read(folder/'meta.json'), joint(read(folder/'case.json')).sum())
        old = read(EVIDENCE/f'b1-{tag}-{engine}/manifest.json')['small4']
        require(max(abs(root[k]-old[k]) for k in ('ip','mass','lower','upper','nash')) < 1e-7, 'small B1 root')
    control = job.path/f'direct{tag}'
    control.mkdir()
    shutil.copyfile(folder/'public.bin', control/'public.bin')
    job.run('direct'+tag, binary/'direct', control, END)
    mixed = folder/'early800.bin'
    job.run('recover'+tag, sys.executable, FULL/'late17.py', folder, CUT, END, mixed, '--keep', KEEP)
    stats = compare_direct(folder, control/f'os{END}.bin', mixed)
    require(sum(r['actions'] for r in stats) == count, 'small coverage')
    return dict(dc=dc['records'], native=native['records'], version=native['version'], direct=stats,
                hashes={p.name: digest(p) for p in folder.glob('*.bin')}, control=digest(control/f'os{END}.bin'))


def prepare(path):
    job = Job(path, create=True)
    m = job.data
    m.update(system=platform.platform(), arch=platform.machine(), python=platform.python_version(),
             compiler=subprocess.check_output(['clang++','--version'], text=True).splitlines()[0],
             flags=FLAGS, numpy=np.__version__, head=subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip())
    job.save()
    job.run('proof', 'make', 'proof')
    job.run('prepare', sys.executable, FULL/'prepare17.py', path, 'small100', 'small200', '200')
    m['inputs'] = locked_inputs(path)
    require(check_input(path/'200', 200) == 639042320, 'policy size')
    m['binaries'] = build(path/'bin')
    m['small'] = {}
    job.save()
    for depth, count in SMALL.items():
        m['small'][str(depth)] = small(job, depth, count)
        job.save()
    require(locked_inputs(path) == m['inputs'], 'input drift')
    m['status'] = 'ready'
    job.save()
    print('Small and input gates passed', flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('job', type=Path)
    prepare(parser.parse_args().job.resolve())
