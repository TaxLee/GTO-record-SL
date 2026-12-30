"""Independent check of stored early-weighted policies against their two linear parents."""
from pathlib import Path

import numpy as np

from scripts.b1.baseline import require


def check_weighted(folder: Path, step, meta, maps):
    """Rebuild each own-action prefix from physical boards and hand permutations.

    The generator carries reach forward while descending the tree. Here every
    node starts from the root, using a physical deal for each representative.
    No normalized conditional probabilities are subtracted.
    """
    menu = dict(zip(meta['keys'], meta['public'], strict=True))
    reps, prefix = {}, {}
    for d, count in enumerate(meta['classes']):
        ids, perm = maps[f'id{d}'], maps[f'perm{d}']
        reps[d] = np.array([np.flatnonzero((ids == j) & (perm == 0))[0] for j in range(count)])
        for e in range(d):
            board = reps[d] // (52**(d-e))
            for s in (0,1):
                prefix[s,d,e] = (maps[f'id{e}'][board, None], maps[f'hand{s}'][maps[f'perm{e}'][board]])

    def load(name):
        data = np.memmap(folder/(name+'.bin'), dtype='<f8', mode='r')
        blocks, start = {}, 0
        for k,(s,d,_,a,_) in menu.items():
            shape = (meta['classes'][d], len(a), meta['shape'][s])
            end = start + int(np.prod(shape))
            blocks[k] = data[start:end].reshape(shape)
            start = end
        require(start == len(data), 'unexpected policy length')
        return blocks

    tables = [load('os400'), load(f'os{step}'), load(f'early{step}')]
    weight = .95*400*401/(step*(step+1))
    stats = [dict(actions=0, maxError=0.) for _ in range(3)]
    for k,(s,d,_,ac,_) in menu.items():
        valid = maps[f'valid{s}{d}']
        reach = [np.ones_like(valid,dtype=float) for _ in tables]
        for j in range(1,len(k)):
            actor,e,*_ = menu[k[:j]]
            if actor != s:
                continue
            for r, table in zip(reach, tables):
                values = table[k[:j]][:,int(k[j]),:]
                r *= values if d == e else values[prefix[s,d,e]]
        for a in range(len(ac)):
            early, total, restored = [r*t[k][:,a,:] for r,t in zip(reach,tables)]
            residual = abs(weight*early+(1-weight)*restored-total)
            peak = float(residual.max(where=valid,initial=0.))
            require(peak <= 1e-10, 'realization drift '+k)
            stats[d]['maxError'] = max(stats[d]['maxError'], peak)
        stats[d]['actions'] += int(valid.sum())*len(ac)
    return stats
