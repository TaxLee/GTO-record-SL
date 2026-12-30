"""Bounded, serial execution and provenance for the registered 200 BB experiment."""
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

from scripts.b1.baseline import FULL, ROOT, digest, read, require, write
from scripts.b1.verify import EVIDENCE, inputs
from .build import HERE

DC = [450, 600, 800]
LINEAR = [400, 800, 1000, 1200, 1600, 2000, 2400]
WEIGHTED = LINEAR[1:]
KEEP = 0.05
PLAN = dict(ts=DC, os=LINEAR, early=WEIGHTED)
STEPS = [1, 2, 4, 10, 20, 50, 100]
SMALL = {100: 1889712, 200: 3478783}
GIB = 1 << 30
LIMIT = 5400


def locked_inputs(job):
    small = read(EVIDENCE/'b1-small/summary.json')['small']
    result = {f'small{d}': small[str(d)]['inputs'] for d in SMALL}
    result['200'] = read(EVIDENCE/'b1-200-os/manifest.json')['inputs']
    require(result['200'] == read(EVIDENCE/'b1-200-ts/manifest.json')['inputs'], 'B1 engine inputs')
    for name, expected in result.items():
        require(inputs(job/name) == expected, f'input mismatch {name}')
    return result


def source_hashes():
    return {str(p.relative_to(ROOT)): digest(p) for p in [
        HERE/'common.py', HERE/'build.py', HERE/'turns.h', HERE/'prepare.py',
        FULL/'dcfr.cpp', FULL/'plus17.cpp', FULL/'evaluate17.cpp', FULL/'late17.py',
        FULL/'prepare17.py', FULL/'proof/trace_dcfr.cpp', FULL/'proof/verify_dcfr.py',
        FULL/'reference/small.py', FULL/'inspect17.py', EVIDENCE/'run.json']}


class Job:
    def __init__(self, folder, create=False):
        require(__debug__ and sys.version_info[:2] == (3, 12) and sys.platform == 'darwin', 'macOS Python 3.12')
        self.path = folder.resolve()
        require(not self.path.is_relative_to(ROOT), 'choose an external run directory')
        self.manifest = self.path/'job.json'
        if create:
            self.path.mkdir()
            require(shutil.disk_usage(self.path).free >= 48*GIB, 'need at least 48 GiB free')
            (self.path/'logs').mkdir()
            self.data = dict(start=time.time(), status='preflight', limits=dict(seconds=LIMIT, threads=4, GiB=8),
                             plan=PLAN, keep=KEEP, sources=source_hashes(), timings={})
            self.save()
        else:
            self.data = read(self.manifest)
        self.check_budget()

    def check_budget(self):
        require(0 <= time.time()-self.data['start'] < LIMIT, '90 min limit')
        require(shutil.disk_usage(self.path).free > 12*GIB, 'working disk reserve')

    def save(self):
        write(self.manifest, self.data)

    def run(self, label, *args):
        self.check_budget()
        require(label not in self.data['timings'], 'attempted reuse: '+label)
        log = self.path/'logs'/label
        env = {k: v for k, v in os.environ.items() if not k.startswith(('POCKET_', 'PYTHONOPTIMIZE'))}
        env.update(OPENBLAS_NUM_THREADS='1', OMP_NUM_THREADS='1', VECLIB_MAXIMUM_THREADS='1',
                   MKL_NUM_THREADS='1', PYTHONDONTWRITEBYTECODE='1', POCKET_SOLVER=str(FULL.parent))
        print(label, flush=True)
        start = time.monotonic()
        with log.with_suffix('.out').open('xb') as out, log.with_suffix('.err').open('xb') as err:
            with subprocess.Popen(list(map(str, args)), cwd=ROOT, env=env, stdout=out, stderr=err) as p:
                try:
                    while True:
                        pid, status, usage = os.wait4(p.pid, os.WNOHANG)
                        if pid:
                            p.returncode = os.waitstatus_to_exitcode(status)
                            break
                        self.check_budget()
                        time.sleep(.15)
                except BaseException:
                    p.kill()
                    raise
        stats = dict(seconds=round(time.monotonic()-start, 3), peakBytes=usage.ru_maxrss,
                     cpuSeconds=round(usage.ru_utime+usage.ru_stime, 3), exit=p.returncode)
        self.data['timings'][label] = stats
        self.save()
        require(p.returncode == 0 and usage.ru_maxrss <= 8*GIB, f'{label}: {stats}')
        return log.with_suffix('.out')
