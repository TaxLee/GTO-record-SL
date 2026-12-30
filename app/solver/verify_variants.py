"""Independent short-horizon regression for the Pocket 1.4 TexasSolver patches.

No Python dependencies. A 3x2 river fixture has one private-card collision,
two opening sizes, raises and a re-raise. Compare all 1, 2, 5, 13-round
decision distributions to independently enumerated alternating CFR+ or DCFR. Use --mode dcfr or --mode quadratic for optional contrasts.
"""
from argparse import ArgumentParser
from pathlib import Path
from tempfile import TemporaryDirectory
import subprocess, json

HANDS = (('AsQs', 'JsTs', 'AdKd'), ('KdQd', '8d8c'))
# Qh 8s 6s 2c 7h. AQ beats KQ. Sets win. AdKd conflicts with KdQd.
IP_SIGN = ((1, -1), (-1, -1), (None, -1))
STEPS = (1, 2, 5, 13)
SETUP = """set_pot 120
set_effective_stack 150
set_board Qh,8s,6s,2c,7h
set_range_ip AsQs,JsTs,AdKd
set_range_oop KdQd,8d8c
set_bet_sizes ip,river,bet,33.333333,75
set_bet_sizes ip,river,raise,40,80
set_bet_sizes oop,river,bet,33.333333,75
set_bet_sizes oop,river,raise,40,80
set_allin_threshold 1000
set_thread_num 1
set_accuracy -1
set_use_isomorphism 0
set_print_interval 1
set_dump_rounds 1
"""

def probs(values):
    s = sum(values)
    return [v/s if s else 1/len(values) for v in values]


def action_menu(me, other):
    # All prices below are chips *added*, not total bets.
    if me == other:
        return ('CHECK', 'BET 40', 'BET 90')
    return {
        (0, 40): ('CALL', 'RAISE 120', 'RAISE 150', 'FOLD'),
        (0, 90): ('CALL', 'RAISE 150', 'FOLD'),
        (40, 120): ('CALL', 'RAISE 110', 'FOLD'),
        (0, 150): ('CALL', 'FOLD'), (40, 150): ('CALL', 'FOLD'),
        (90, 150): ('CALL', 'FOLD'), (120, 150): ('CALL', 'FOLD')
    }[me, other]


OPTIONS = {
    'linear': ('CFR+', 1), 'quadratic': ('CFR+', 2), 'dcfr': ('DCFR', 2)
}


def reference(mode='linear'):
    algorithm, exponent = OPTIONS[mode]
    regret, numerator = {}, {}
    def visit(actor, path, paid, reach):
        h = HANDS[actor]
        menu = action_menu(paid[actor], paid[1-actor])
        state = regret.setdefault(path, [[0.]*len(menu) for _ in h])
        p = [probs([max(x, 0.) for x in row]) for row in state]
        children = []
        for a, choice in enumerate(menu):
            take = paid.copy()
            next_reach = reach.copy()
            next_reach[actor] = [row[a]*r for row, r in zip(p, reach[actor])]
            if choice == 'FOLD' or choice == 'CALL' or (choice == 'CHECK' and actor == 0):
                fold = choice == 'FOLD'
                stake = 60 + (paid[actor] if fold else max(paid))
                terminal = []
                for i, row in enumerate(IP_SIGN):
                    terminal.append([0. if outcome is None else stake * (
                        (1 if actor == 1 else -1) if fold else outcome) for outcome in row])
                children.append(terminal)
            else:
                if choice != 'CHECK':
                    take[actor] += int(choice.split()[1])
                children.append(visit(1-actor, path+(a,), take, next_reach))
        mean = [[sum(p[(i,j)[actor]][a]*child[i][j] for a, child in enumerate(children))
                 for j in range(2)] for i in range(3)]
        if hero == actor:
            avg = numerator.setdefault(path, [[0.]*len(menu) for _ in h])
            for i in range(len(h)):
                for a, child in enumerate(children):
                    avg[i][a] += (t ** exponent) * reach[hero][i] * p[i][a]
                    loss = 0.
                    for j, weight in enumerate(reach[1-hero]):
                        loss += weight * ((child[i][j]-mean[i][j]) if hero == 0 else
                                          (mean[j][i]-child[j][i]))
                    r = state[i][a] + loss
                    if algorithm == 'CFR+':
                        state[i][a] = max(0., r)
                    else:
                        state[i][a] = r * (t**1.5 / (t**1.5 + 1.) if r > 0. else 0.5)
        return mean
    for t in range(1, max(STEPS)+1):
        for hero in (0, 1):
            visit(1, (), [0, 0], [[1.]*3, [1.]*2])
        if t in STEPS:
            yield t, {key: [probs(row) for row in array] for key, array in numerator.items()}


def test(solver, resources, mode='linear'):
    algorithm, exponent = OPTIONS[mode]
    weight = 'linear' if exponent == 1 else 'quadratic'
    marker = f'Pocket 1.4 | {algorithm} | pre-update {weight} own reach'.encode('ascii')
    commands = SETUP + ''.join('build_tree\nset_max_iteration %d\nstart_solve\ndump_result r%d.json\n'%
                             (n,n) for n in STEPS)
    out = {}
    with TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        (tmp/'in.txt').write_bytes(commands.encode('ascii'))
        run = subprocess.run([str(solver.resolve()), '-i', 'in.txt', '-r', str(resources.resolve())],
                             cwd=tmp, capture_output=True, timeout=300, check=True)
        if run.stdout.count(marker) != len(STEPS):
            raise ValueError('Wrong solver or incomplete solve')
        for n, table in reference(mode):
            raw = json.loads((tmp/f'r{n}.json').read_bytes())
            errors = []
            for path, solution in table.items():
                cur = raw
                for a in path:
                    cur = cur['childrens'][cur['actions'][a]]
                who = 1-len(path)%2
                assert cur['player'] == who and len(cur['actions']) == len(solution[0])
                for hand, probs_ref in zip(HANDS[who], solution):
                    got = cur['strategy']['strategy'][hand]
                    assert abs(sum(got)-1.) < 1e-6
                    errors += [abs(x-y) for x,y in zip(got, probs_ref)]
            out[n] = dict(paths=len(table), probabilities=len(errors), maxAbs=max(errors))
            if not max(errors) < 1e-5:
                raise AssertionError(out)
    return out


if __name__ == '__main__':
    ap = ArgumentParser(description=__doc__)
    ap.add_argument('--solver', type=Path, required=True)
    ap.add_argument('--resources', type=Path)
    ap.add_argument('--mode', choices=tuple(OPTIONS), default='linear')
    args = ap.parse_args()
    print(json.dumps(test(args.solver, args.resources or args.solver.parent/'resources', args.mode), indent=2))
