"""Original Pocket flop. Compare raw TexasSolver exports with unmerged OpenSpiel.

First run "python game.py 0 401" in this directory to generate full_401.npz.
Then "python verify.py ../raw14/result.json --previous ../raw13/result.json".
Optional --replay accepts the independent CFRplus32_401_4.npz fixed-game file.
The default also checks both solvers with OpenSpiel's native expected_returns
and nash_conv on the full EFG. --array-only skips this expensive third pass.
"""
from argparse import ArgumentParser
from pathlib import Path
import hashlib, json
import numpy as np
from eval_tree import audit, decode, load, native, constants, TREE, H, idx


def profile(v):
    summary, table = audit(v)
    selected = {}
    for k, h, extra in [('t2', 0, ''), ('t00', 1, 'Qd'), ('t000002', 0, '2c 7h')]:
        g = table[k]
        i = idx(extra)
        selected[k] = dict(hand=H[g.s][h], extra=extra, menu=g.menu,
                           p=g.p[i,h].tolist(), Q=g.q[i,h].tolist(),
                           V=g.v[i,h], reach=g.reach[i,h])
    return dict(arrayAudit=summary, selected=selected), table


def differences(a, b):
    out = []
    for st in range(3):
        mass = tv = dv = dq = 0.
        for k, x in a.items():
            if x.d != st:
                continue
            y = b[k]
            r = np.minimum(x.reach, y.reach)
            mass += r.sum()
            tv += (r*np.abs(x.p-y.p).sum(axis=-1)/2).sum()
            dv += (r*np.abs(x.v-y.v)).sum()
            dq += (r*((x.p+y.p)*np.abs(x.q-y.q)/2).sum(axis=-1)).sum()
        out.append(dict(tvPP=tv*100/mass, absV=dv/mass, absQ=dq/mass))
    return out


def main():
    p = ArgumentParser(description=__doc__)
    p.add_argument('current', type=Path)
    p.add_argument('--previous', type=Path)
    p.add_argument('--replay', type=Path)
    p.add_argument('--array-only', action='store_true')
    p.add_argument('--out', default='flop-regression-14.json', type=Path)
    args = p.parse_args()
    targets = [('ts14', args.current)]
    if args.previous:
        targets.append(('ts13', args.previous))
    out = dict(board='Qh 8s 6s', pot=120, stack=150, iterations=401, privateHands=H)
    out['os'], ref = profile(load('full_401'))
    for tag, file in targets:
        dump = decode(file)
        out['raw'+tag[-2:]+'SHA256'] = hashlib.sha256(file.read_bytes()).hexdigest()
        np.savez_compressed(tag, **dump)
        out[tag], table = profile(dump)
        out[tag+'vsOS'] = differences(table, ref)
        if tag == 'ts14' and args.replay:
            replay = load(args.replay.with_suffix(''))
            ok = constants()[1]
            delta = np.concatenate([np.abs(dump[k]-replay[k])[ok[d].any(axis=2-s)].reshape(-1)
                                    for k, (s,d,z,menu) in TREE.items()])
            assert delta.size==932328
            out['replay14'] = dict(entries=int(delta.size), maxAbs=delta.max(), meanAbs=delta.mean())
        del table, dump
    del ref
    if not args.array_only:
        checks = [(tag, tag) for tag, _ in targets] + [('os', 'full_401')]
        native([k for _, k in checks])
        for tag, k in checks:
            out[tag]['pyspiel'] = json.loads(Path(f'native_{k}.json').read_bytes())
    args.out.write_text(json.dumps(out, indent=2, allow_nan=False)+'\n')


if __name__ == '__main__':
    main()
