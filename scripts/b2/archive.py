"""Inspect the full local binary archive. Only the compact report is suitable for Git."""
import argparse
import shutil
from pathlib import Path

import numpy as np

from scripts.b1.baseline import digest, read, require, write
from scripts.b1.verify import inputs
from .validation import NAMES, review
from .realization import check_weighted


def check_arrays(folder, name, meta, maps):
    """Stream the strategy and all flop/turn rows in public-node order."""
    lines = (folder/(name+'.txt')).read_text().splitlines()[1:]
    total = row_count = 0
    worst = mass_error = 0.
    mult = [np.bincount(maps[f'id{d}'][maps[f'id{d}'] >= 0]) for d in (0, 1)]
    with (folder/(name+'.bin')).open('rb') as policy, (folder/(name+'.rows')).open('rb') as rows:
        for node, line in zip(meta['public'], lines, strict=True):
            actor, d, _, moves, _ = node
            n, a, h = meta['classes'][d], len(moves), meta['shape'][actor]
            p = np.fromfile(policy, '<f8', n*a*h).reshape(n, a, h)
            require(np.isfinite(p).all() and p.min() >= 0 and p.max() <= 1+1e-12, 'invalid policy')
            worst = max(worst, float(abs(p.sum(axis=1)-1).max()))
            total += p.size
            if d == 2:
                continue
            table = np.fromfile(rows, '<f8', n*h*(1+2*a)).reshape(n,h,1+2*a)
            row_count += table.size
            require(np.isfinite(table).all() and np.array_equal(p.transpose(0,2,1), table[:,:,1:a+1]),
                    'unaligned action table '+name)
            reach = table[:,:,0]
            require(reach.min() >= 0 and not reach[~maps[f'valid{actor}{d}']].any(), 'blocked hand')
            target = np.asarray(line.split(), dtype=float)
            weighted = reach * mult[d][:,None]
            mass_error = max(mass_error, abs(float(weighted.sum()-target[0])),
                             float(abs(np.einsum('nh,nah->a', weighted, p)-target[4::5]).max()))
    require(total*8 == 639042320 and row_count*8 == 22590960 and
            (folder/(name+'.bin')).stat().st_size == total*8 and
            (folder/(name+'.rows')).stat().st_size == row_count*8, 'archive length')
    require(worst < 1e-12 and mass_error < 1e-9, 'normalization or action mass')
    return dict(probabilities=total, rowValues=row_count, maxMassError=mass_error, maxSumError=worst)


def audit(path):
    m = read(path/'job.json')
    folder = path/'200'
    require(inputs(folder) == m['inputs']['200'], 'local tree mismatch')
    report = review(m, folder)
    meta = read(folder/'meta.json')
    with np.load(folder/'map.npz', allow_pickle=False) as raw:
        maps = dict(raw)
    report['binaryAudit'] = {}
    for key in NAMES:
        for ext in ('.bin','.rows'):
            require(digest(folder/(key+ext)) == m['profiles'][key]['digests'][ext], 'archive digest '+key+ext)
        report['binaryAudit'][key] = check_arrays(folder, key, meta, maps)
        if key.startswith('early'):
            report['binaryAudit'][key]['realization'] = check_weighted(folder, int(key[5:]), meta, maps)
        print(key, 'verified', flush=True)
    report['manifest'] = digest(path/'job.json')
    return report


def export(path, dest):
    report = audit(path)
    dest.mkdir(parents=True, exist_ok=False)
    shutil.copyfile(path/'job.json', dest/'job.json')
    for name, spec in read(path/'job.json')['profiles'].items():
        for ext in spec['digests']:
            if ext in ('.txt', '.json', '.mixture.json'):
                shutil.copyfile(path/'200'/(name+ext), dest/(name+ext))
    write(dest/'report.json', report)
    print('Report SHA-256', digest(dest/'report.json'))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('job', type=Path)
    parser.add_argument('--export', type=Path, help='new compact report directory')
    args = parser.parse_args()
    if args.export:
        export(args.job, args.export)
    else:
        print('Full archive OK. Global candidate:', audit(args.job)['candidate'])
