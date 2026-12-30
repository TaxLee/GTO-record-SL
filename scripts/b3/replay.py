"""Re-evaluate the locked B2 checkpoints without writing to the archive."""
import argparse
import os
from pathlib import Path
import shutil
from subprocess import run
import sys
from tempfile import TemporaryDirectory

from scripts.b1.baseline import FULL, digest, read, require, write
from scripts.b1.verify import inputs
from scripts.b2.verify import verify
from scripts.b2.build import FLAGS

STEPS = {'ts': [450, 600, 800], 'os': [1600, 2000, 2400]}
NAMES = [side + str(step) for side, steps in STEPS.items() for step in steps]


def replay(job, dest):
    require(__debug__, 'assertions required')
    locked, results = verify()
    source = job.resolve() / '200'
    require(digest(source.parent/'job.json') == results['manifest'] and
            inputs(source) == locked['inputs']['200'] and results['candidate'] == 'os', 'wrong B2 archive')
    require(not dest.resolve().is_relative_to(source.parent), 'output inside B2')
    dest.mkdir(parents=True, exist_ok=False)
    sys.path.insert(0, str(FULL))
    import paired17
    with TemporaryDirectory() as tmp:
        work = Path(tmp)
        for f in ('public.bin', 'map.npz', 'meta.json', 'case.json'):
            (work/f).symlink_to(source/f)
        ev = work/'ev'
        run(['clang++', *FLAGS, FULL/'evaluate17.cpp', '-o', ev], check=True)
        for name in NAMES:
            policy = work/(name+'.bin')
            policy.symlink_to(source/policy.name)
            hashes = locked['profiles'][name]['digests']
            require(digest(policy) == hashes['.bin'], 'wrong policy '+name)
            run([ev, work, policy, policy, work/name], check=True)
            for ext in ('.rows', '.txt'):
                require(digest(work/(name+ext)) == hashes[ext] == digest(source/(name+ext)),
                        'changed best response or private EVs '+name)
            print(name, 'identical rows and best responses', flush=True)
        paired17.compile_pair(work/'pair')
        cross = paired17.cross(work, 'ts800', 'os2400', work/'pair', ev)
        ref = work/'reference'
        shutil.copytree(FULL/'reference', ref, ignore=shutil.ignore_patterns('*.so', '__pycache__'))
        run(['clang++', *FLAGS, '-fPIC', '-shared', ref/'panel.cpp', '-o', ref/'panel.so'], check=True)
        native = {}
        for name in ('ts800', 'os2400'):
            out = work/name
            for script, directory, args in [
                ('freeze', work, [work/(name+'.bin'), out]),
                ('audit', out, []), ('compare_rows', out, [work/name])
            ]:
                run([sys.executable, '-B', ref/(script+'.py'), *args], check=True,
                    env={**os.environ, 'POCKET_CASE': str(directory)})
            agreement = read(out/'agreement.json')
            summary = read(out/'summary.json')
            require(summary['profileSHA256'] == locked['profiles'][name]['digests']['.bin'] and
                    agreement['checked'] == 12250 and agreement['maxAbs']['maxQ'] < 1e-7, 'native check')
            native[name] = dict(agreement=agreement, summary=summary)
        write(dest/'replay.json', dict(manifest=results['manifest'], checkpoints=NAMES,
                                        cross=cross, native=native))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('job', type=Path)
    parser.add_argument('dest', type=Path)
    args = parser.parse_args()
    replay(args.job, args.dest)
