"""B1 only. Rebuild one original trajectory in a new isolated directory; never resume by filename."""
import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[2]
FULL = ROOT / 'app/solver/full17'
FLAGS = ['-O3', '-std=c++17', '-march=native', '-mprefer-vector-width=512', '-ffp-contract=off', '-fopenmp']
PLUS = ['-std=c++17', '-Ofast', '-fno-fast-math', '-ffp-contract=off', '-march=native',
        '-mprefer-vector-width=512', '-fopenmp', '-funroll-loops']
STEPS = {100: {'ts': [150, 300, 450, 600], 'os': [200, 400, 600, 800, 1000]},
         200: {'ts': [150, 300, 450, 600, 800], 'os': [200, 400, 600, 800, 1000, 1200]}}


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def read(path):
    return json.loads(path.read_text())


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def write(path, data):
    tmp = path.with_suffix('.partial')
    tmp.write_text(json.dumps(data, indent=2, allow_nan=False) + '\n')
    tmp.replace(path)


def command(*args):
    return subprocess.check_output(args, text=True).strip()


def check_input(folder, depth):
    baseline = FULL / 'data' / str(depth)
    for file in ('case.json', 'meta.json'):
        require(read(folder / file) == read(baseline / file), 'changed ' + file)
    meta = read(folder / 'meta.json')
    require(meta['pairs'] == {100: 44996, 200: 48904}[depth] and
            len(meta['keys']) == {100: 198, 200: 322}[depth] and meta['classes'] == [1, 23, 675],
            'wrong tree')
    return sum(meta['classes'][d] * meta['shape'][s] * len(a) * 8 for s, d, _, a, _ in meta['public'])


def root_values(file):
    ip, lo, hi, gap, mass, *gains = map(float, file.read_text().splitlines()[0].split())
    require(len(gains) == 6 and all(math.isfinite(x) for x in [ip, lo, hi, gap, mass, *gains])
            and lo-1e-7 <= ip <= hi+1e-7 and mass > 0 and gap >= 0 and
            abs(hi-lo-gap) < 1e-7 and abs(math.fsum(gains)-gap) < 1e-7, 'invalid root ' + file.name)
    return dict(ip=ip, lower=lo, upper=hi, nash=gap, mass=mass, gains=[gains[:3], gains[3:]],
                ratio=gap/90, passesGlobalOnly=gap/90 <= .001)


def run(depth, engine, job):
    require(__debug__ and sys.version_info[:2] == (3, 12), 'Python 3.12 with assertions required')
    require(platform.system() == 'Linux' and platform.machine() == 'x86_64', 'Linux x86-64 required')
    job.mkdir(parents=True, exist_ok=False)
    report = job / 'report'
    report.mkdir()
    folder = job / str(depth)
    os.environ.update(OPENBLAS_NUM_THREADS='1', MKL_NUM_THREADS='1', OMP_NUM_THREADS=str(min(4, len(os.sched_getaffinity(0)))),
                      POCKET_SOLVER=str(FULL.parent), PYTHONDONTWRITEBYTECODE='1', OMP_DYNAMIC='FALSE')
    for key in ('PYTHONOPTIMIZE', 'POCKET_CASE', 'POCKET_RUNOUT', 'POCKET_SNAPSHOTS', 'POCKET_DEPTH'):
        os.environ.pop(key, None)
    spec = read(ROOT / 'app/handoff/baseline.json')['files']
    for name, sha in spec.items():
        if name.startswith('solver/'):
            require(digest(ROOT / 'app' / name) == sha, 'solver baseline drift ' + name)
    steps = STEPS[depth][engine]
    name = engine + str(steps[-1])
    code = 'dcfr.cpp' if engine == 'ts' else 'plus17.cpp'
    flags = FLAGS if engine == 'ts' else PLUS
    manifest = dict(format='pocket.b1.v1', commit=command('git', 'rev-parse', 'HEAD'),
                    cpu=next(x.split(':')[1].strip() for x in Path('/proc/cpuinfo').read_text().splitlines()
                             if x.startswith('model name')), compiler=command('g++', '--version').splitlines()[0],
                    threads=int(os.environ['OMP_NUM_THREADS']), python=sys.version, depth=depth, engine=engine,
                    versions=command(sys.executable, '-m', 'pip', 'freeze').splitlines(),
                    checkpointPlan=STEPS[depth], selected=steps[-3:],
                    parents={k:k+str(v[-1]) for k,v in STEPS[depth].items()},
                    average='own-reach * t^2' if engine=='ts' else 'own-reach * t',
                    solverBaseline=digest(ROOT / 'app/handoff/baseline.json'),
                    flags=flags, evaluatorFlags=FLAGS, timings={}, profiles={}, status='incomplete')
    def save():
        write(report/'manifest.json', manifest)

    def timed(label, *args):
        meter = job / (label + '.time')
        print('B1', depth, engine, label, flush=True)
        begin = time.monotonic()
        subprocess.run(['/usr/bin/time', '-f', '%M', '-o', meter, *map(str, args)], check=True)
        manifest['timings'][label] = dict(seconds=round(time.monotonic()-begin, 4),
                                          peakKiB=int(meter.read_text().strip()))
        save()

    timed('prepare', sys.executable, FULL/'prepare17.py', job, 'small'+str(depth), depth)
    size = check_input(folder, depth)
    inputs = ('case.json','meta.json','public.bin','map.npz')
    manifest['inputs'] = {k:digest(folder/k) for k in inputs}
    manifest['policyBytes'] = size
    manifest['availableBytes'] = shutil.disk_usage(job).free
    require(manifest['availableBytes'] > size*(len(steps)+1)+(1<<30), 'insufficient disk')
    timed('compile', 'g++', *flags, FULL/code, '-o', job/'solve')
    timed('compileEV', 'g++', *FLAGS, FULL/'evaluate17.cpp', '-o', job/'ev')
    manifest['binaries'] = {k:digest(job/k) for k in ('solve','ev')}
    small = job/('small'+str(depth))
    timed('small', job/'solve', small, 1, 2, 4)
    tiny = small/(engine+'4')
    timed('smallEV', job/'ev', small, str(tiny)+'.bin', str(tiny)+'.bin', tiny)
    manifest['small4'] = root_values(tiny.with_suffix('.txt'))
    timed('solve', job/'solve', folder, *steps)
    for n in steps:
        key = engine+str(n)
        policy = folder/(key+'.bin')
        require(policy.stat().st_size == size, 'bad checkpoint '+key)
        timed('evaluate'+str(n), job/'ev', folder, policy, policy, folder/key)
        values = root_values(folder/(key+'.txt'))
        values['digests'] = {ext:digest(folder/(key+ext)) for ext in ('.bin','.txt','.rows')}
        values['rowBytes'] = (folder/(key+'.rows')).stat().st_size
        manifest['profiles'][key] = values
        shutil.copyfile(folder/(key+'.txt'), report/(key+'.txt'))
        print(key, values['ratio'], flush=True)
        save()
    require(manifest['inputs'] == {k:digest(folder/k) for k in inputs}, 'input mutation')
    timed('inspect', sys.executable, FULL/'inspect17.py', folder, *(engine+str(n) for n in steps[-3:]))
    for n in steps[-3:]:
        key = engine+str(n)
        shutil.copyfile(folder/(key+'.json'), report/(key+'.json'))
    ref = job/'reference'
    shutil.copytree(FULL/'reference', ref, ignore=shutil.ignore_patterns('*.so','__pycache__'))
    timed('frozen', 'bash', ref/'check.sh', folder/(name+'.bin'), job/'native')
    result = read(job/'native/agreement.json')
    require(read(job/'native/cut.json')['sha256'] == manifest['profiles'][name]['digests']['.bin'], 'stale freeze')
    require(result['checked'] == {100:10274,200:12250}[depth] and max(result['maxAbs'].values())<1e-7,
            'frozen audit failed')
    shutil.copyfile(job/'native/agreement.json', report/'agreement.json')
    manifest.update(status='evaluated', files={p.name:digest(p) for p in report.iterdir() if p.name!='manifest.json'})
    save()
    print(json.dumps(manifest['timings']), flush=True)


if __name__ == '__main__':
    p=argparse.ArgumentParser()
    p.add_argument('depth', type=int, choices=STEPS)
    p.add_argument('engine', choices=['ts','os'])
    p.add_argument('job', type=Path)
    a=p.parse_args()
    run(a.depth, a.engine, a.job.resolve())
