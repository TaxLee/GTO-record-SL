"""Independently evaluate Pocket compact strategies on all legal public runouts.

python -m pip install numpy treys==0.1.8
python check_profile.py ../public/flop.json ../public/turn.json

Pure strategy evaluation. No optimization loop and no TexasSolver dependency.
For each hero hand, take max only after summing over hidden opponent cards.
"""
import argparse
import base64
from functools import lru_cache
from itertools import permutations, product
import json
from math import floor
from pathlib import Path

import numpy as np
from treys import Card, Evaluator

from pocket_tree import validate

DECK = [r+s for s in "shcd" for r in "AKQJT98765432"]
EVAL = Evaluator()


def require(ok, message):
    if not ok:
        raise ValueError(message)


def runouts(q):
    """Construct [visible runout, IP hand, OOP hand] showdown and legality arrays."""
    board = q['board']
    hands = [q['ip'], q['oop']]
    left = 5 - len(board)
    shape = (52**left, len(hands[0]), len(hands[1]))
    win = {left: np.zeros(shape)}
    live = {left: np.zeros(shape, dtype=bool)}

    @lru_cache(None)
    def score(h, extra):
        return EVAL.evaluate([Card.new(h[:2]), Card.new(h[2:])],
                             [Card.new(c) for c in board + list(extra)])

    for i, j in product(range(shape[1]), range(shape[2])):
        a, b = hands[0][i], hands[1][j]
        dead = set(board + [a[:2], a[2:], b[:2], b[2:]])
        if len(dead) < len(board)+4:
            continue
        pool = [k for k, c in enumerate(DECK) if c not in dead]
        for cards in permutations(pool, left):
            idx = 0
            for k in cards:
                idx = 52*idx + k
            t = tuple(sorted(DECK[k] for k in cards))
            x, y = score(a, t), score(b, t)
            win[left][idx, i, j] = (x < y) - (x > y)
            live[left][idx, i, j] = True
    # For all-in terminals, integrate over the actual deck conditional on the deal.
    for depth in range(left-1, -1, -1):
        width = 52 - len(board) - depth - 4
        view = (52**depth, 52, *shape[1:])
        counts = live[depth+1].reshape(view).sum(axis=1)
        require(np.all((counts == 0) | (counts == width)), "Wrong card mass")
        live[depth] = counts > 0
        win[depth] = win[depth+1].reshape(view).sum(axis=1) / width
    return win, live


def evaluate(profile):
    require(profile['format'] == 'pocket.tree.1', 'Unsupported game')
    q = profile['request']
    validate(q)
    pot, stack, left = q['pot'], q['stack'], 5-len(q['board'])
    hands = [q['ip'], q['oop']]
    win, live = runouts(q)
    pairs = int(live[0].sum())
    used = set()

    @lru_cache(None)
    def strategy(key, seat, depth, actions):
        owner, menu, d, encoded = profile['nodes'][key]
        require((owner, tuple(menu), d) == (seat, actions, depth), 'Wrong menu at '+key)
        used.add(key)
        raw = np.frombuffer(base64.b64decode(encoded, validate=True), dtype='<u2')
        cdf = raw.reshape(52**depth, len(hands[seat]), len(actions)-1).astype(float)
        p = np.diff(cdf, prepend=0., append=65535., axis=2)/65535.
        require(p.min() >= 0, 'Invalid CDF at '+key)
        return p

    def response(hero):
        sign = 1 if hero == 0 else -1

        def decision(key, seat, paid, depth, bets, reach):
            high = max(paid)
            due = high - paid[seat]
            menu = ['c'] if due else ['x']
            if bets < 4:
                sizes = q['raises'] if due else q['bets']
                for pct in sizes:
                    extra = floor(float(np.float32(pct))/100 * (pot+2*high) + 0.5)
                    amount = min(stack-paid[seat], due+extra)
                    label = ('r' if due else 'b') + str(amount)
                    if amount > due and label not in menu:
                        menu.append(label)
            if due:
                menu.append('f')
            mix = strategy(key, seat, depth, tuple(menu))
            values = []
            for k, action in enumerate(menu):
                path = key + str(k)
                w = reach
                if seat != hero:
                    w = reach * np.expand_dims(mix[..., k], axis=hero+1)
                if action == 'f':
                    score = (1 if seat != hero else -1) * (pot/2 + paid[seat])
                    data = score * live[depth]
                elif action == 'c' or (action == 'x' and seat == 0):
                    if depth == left or high == stack:
                        data = sign * (pot/2 + high) * win[depth]
                    else:
                        nxt = decision(path, 1, [high, high], depth+1, 0, np.repeat(w, 52, axis=0))
                        width = 52 - len(q['board']) - depth - 4
                        values.append(nxt.reshape(52**depth, 52, -1, 2).sum(axis=1) / width)
                        continue
                else:
                    new = paid.copy()
                    if action != 'x':
                        new[seat] += int(action[1:])
                    values.append(decision(path, 1-seat, new, depth, bets+(action != 'x'), w))
                    continue
                # Fold/showdown payoffs. Collapse the unobserved hand before taking max.
                v = (data*w).sum(axis=2-hero)
                values.append(np.stack([v, v], axis=-1))
            if seat != hero:
                return np.sum(values, axis=0)
            children = np.stack(values, axis=-1)
            current = (children[..., 0, :]*mix).sum(axis=-1)
            best = children[..., 1, :].max(axis=-1)
            return np.stack([current, best], axis=-1)

        root = decision('t', 1, [0, 0], 0, 0, live[0].astype(float))
        ev, br = root.sum(axis=(0, 1)) / pairs
        require(br + 1e-8 >= ev, 'Negative unilateral improvement')
        return dict(ev=float(ev), bestReply=float(br), gain=float(br-ev))

    ip, oop = response(0), response(1)
    require(set(profile['nodes']) == used, 'Unexpected public paths')
    require(abs(ip['ev'] + oop['ev']) < 1e-8, 'EVs do not sum to zero')
    gap = ip['gain'] + oop['gain']
    return dict(board=q['board'], publicPaths=len(used), deals=pairs,
                orderedRunoutsPerDeal=int(live[left].sum())//pairs,
                ip=ip, oop=oop, nashConv=gap, nashConvPct=100*gap/pot,
                solverReportedPct=profile.get('reportedGap'))


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('files', nargs='+')
    print(json.dumps([evaluate(json.loads(Path(f).read_text(encoding='utf-8')))
                      for f in p.parse_args().files], indent=2, allow_nan=False))
