"""Run two original trajectories from iteration one, then recover the registered control."""
import argparse
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

import numpy as np

from scripts.b1.baseline import FULL, ROOT, digest, read, require
from scripts.b1.verify import EVIDENCE, check_path_totals
from scripts.proof18.bindings import joint
from .common import DC, GIB, KEEP, LINEAR, PLAN, SMALL, WEIGHTED, Job, locked_inputs, source_hashes


def check_preflight(job):
    m = job.data
    require(m['status'] == 'ready' and m['sources'] == source_hashes(), 'stale or reused preflight')
    require(m['plan'] == PLAN and m['keep'] == KEEP and m['inputs'] == locked_inputs(job.path), 'changed plan')
    require(shutil.disk_usage(job.path).free >= 36*GIB, 'working disk budget')
    for name, pair in m['binaries'].items():
        require(digest(job.path/'bin'/name) == pair['binary'], 'binary changed '+name)
    for depth, count in SMALL.items():
        r = m['small'][str(depth)]
        old = read(EVIDENCE/'b1-small/summary.json')['small'][str(depth)]
        require([x['step'] for x in r['native'] if x['passed']] == old['openSpielMatchingSteps'], 'native drift')
        cold = read(job.path/'logs'/f'dc{depth}.out')['above1eMinus9']
        require([(q['path'], q['combos']) for q in cold] ==
                [(q['path'], q['combos']) for q in old['dcfr']['above1eMinus9']] and
                all(max(q['maxRegretDense'], q['maxRegretReplay']) < 1e-12 for q in cold), 'dense drift')
        r['cold'] = cold
        require(sum(q['actions'] for q in r['direct']) == count and
                all(max(q['mix'], q['realization']) < 1e-10 and q['above1e5'] < 1e-8 for q in r['direct']),
                'recovery failed')
    require({p.name for p in (job.path/'200').iterdir()} == set(m['inputs']['200']), 'unexpected files')


def evaluate(job, name, meta, mass, parents=None):
    folder = job.path/'200'
    binfile = folder/(name+'.bin')
    require(binfile.stat().st_size == 639042320, 'incomplete policy')
    sha = digest(binfile)
    job.run('ev'+name, job.path/'bin/ev', folder, binfile, binfile, folder/name)
    rowfile = folder/(name+'.rows')
    require(rowfile.stat().st_size == 22590960 and
            np.isfinite(np.memmap(rowfile, dtype='<f8', mode='r')).all(), 'bad action rows')
    values = check_path_totals(folder/(name+'.txt'), meta, mass)
    values['digests'] = {ext: digest(folder/(name+ext)) for ext in ('.bin','.txt','.rows')}
    require(values['digests']['.bin'] == sha, 'policy mutated')
    if parents:
        values['parents'] = parents
        values['digests']['.mixture.json'] = digest(folder/(name+'.mixture.json'))
    else:
        old = read(EVIDENCE/f'b1-200-{name[:2]}/manifest.json')['profiles'].get(name)
        if old:
            values['baseline'] = dict(nashDelta=values['nash']-old['nash'], ipDelta=values['ip']-old['ip'],
                                      same={k:v == old['digests'][k] for k,v in values['digests'].items()})
    job.data['profiles'][name] = values
    job.save()
    print(name, f"{values['ratio']:.9%}", values.get('baseline',''), flush=True)


def solve(path, cpu):
    job = Job(path)
    check_preflight(job)
    folder = path/'200'
    meta = read(folder/'meta.json')
    mass = joint(read(folder/'case.json')).sum()
    flags = subprocess.run(['clang++','-mcpu=native','-###','-x','c++','-c','/dev/null'],
                           capture_output=True, text=True, check=True).stderr
    m = job.data
    m.update(cpu=cpu, target=re.findall(r'"-target-(?:cpu|feature)" "([^"]+)"', flags),
             runner=digest(Path(__file__)), profiles={}, runId=path.name,
             solverHead=subprocess.check_output(['git','rev-parse','HEAD'], cwd=ROOT, text=True).strip())
    try:
        for engine, binary, steps in [('ts','dcfr',DC), ('os','plus',LINEAR)]:
            m['status'] = 'solving-'+engine
            job.save()
            require(locked_inputs(path) == m['inputs'], 'input drift')
            job.run('solve'+engine, path/'bin'/binary, folder, *steps)
            require(locked_inputs(path) == m['inputs'], 'input drift')
            for step in steps:
                evaluate(job, engine+str(step), meta, mass)
        m['status'] = 'recovering'
        job.save()
        for step in WEIGHTED:
            name = 'early'+str(step)
            parents = {k: m['profiles'][k]['digests']['.bin'] for k in ['os400', 'os'+str(step)]}
            for k, sha in parents.items():
                require(digest(folder/(k+'.bin')) == sha, 'trajectory drift')
            job.run('recover'+name, sys.executable, FULL/'late17.py', folder, LINEAR[0], step,
                    folder/(name+'.bin'), '--keep', KEEP)
            evaluate(job, name, meta, mass, parents)
        require(locked_inputs(path) == m['inputs'] and len(m['profiles']) == 16, 'coverage')
        job.run('inspect', sys.executable, FULL/'inspect17.py', folder, *m['profiles'])
        for k, profile in m['profiles'].items():
            profile['digests']['.json'] = digest(folder/(k+'.json'))
        require(source_hashes() == m['sources'] and m['runner'] == digest(Path(__file__)), 'source drift')
        m['status'] = 'evaluated'
        m['elapsedSeconds'] = round(time.time()-m['start'],3)
    except BaseException:
        m['status'] = 'incomplete'
        raise
    finally:
        job.save()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('job', type=Path)
    parser.add_argument('--cpu', required=True)
    args = parser.parse_args()
    solve(args.job.resolve(), args.cpu)
