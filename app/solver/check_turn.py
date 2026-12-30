"""Cross-check the fixed Pocket turn example. Read two raw TexasSolver dumps.
Usage: python check_turn.py unmodified.json adjusted.json [--steps 1000]
pip install open_spiel==2.0.2 treys==0.1.8

Map each engine's public actions to the same extensive form. Rebuild chance
and terminal values independently and give OpenSpiel no opponent card in
any information set. Also solve from scratch with OpenSpiel CFR+.
"""
import argparse
from functools import lru_cache
from itertools import product
import json
import pyspiel
from treys import Card, Evaluator

POT, STACK = 120, 300
BOARD = ('Qh', '8s', '6s', '2c')
HOLES = (('AsQs', 'JsTs'), ('KdQd', '8d8c'))
DEALS = list(product(*HOLES))
EVAL = Evaluator()
DECK = [r+s for r in '23456789TJQKA' for s in 'cdhs']


@lru_cache(None)
def result(pair, river):
    def rank(hand):
        return EVAL.evaluate([Card.new(hand[:2]), Card.new(hand[2:])],
                             list(map(Card.new, BOARD+(river,))))
    a, b = map(rank, pair)
    return int(a < b) - int(b < a)


def run(roots, iterations):
    index = [{}, {}]
    events = ['EFG 2 R "Pocket" { "IP" "OOP" }']
    profiles = [{} for _ in roots]

    def chance(n):
        labels = ' '.join(f'"c{i:02}" {1/n:.17g}' for i in range(n))
        events.append(f'c "" {len(events)} "" {{ {labels} }} 0')

    def terminal(value):
        events.append(f't "" {len(events)} "" {{ {value} {-value} }}')

    def play(ns, path, paid, river=None):
        n = ns[0]
        seat = n['player']
        actions = n['actions']
        hand = pair[seat]
        key = (hand, path)
        i = index[seat].setdefault(key, len(index[seat])+1)
        labels = ' '.join(f'"a{j}"' for j in range(len(actions)))
        events.append(f'p "" {seat+1} {i} "s{seat}_{i}" {{ {labels} }} 0')
        for j, node in enumerate(ns):
            assert node['player'] == seat and node['actions'] == actions
            p = node['strategy']['strategy'][hand]
            assert len(p) == len(actions) and abs(sum(p)-1) < 1e-5
            profiles[j][(seat, i)] = [x/sum(p) for x in p]
        for action in actions:
            money = list(paid)
            branch = path + (action,)
            if action == 'FOLD':
                terminal((2*seat-1)*(POT//2+money[seat]))
                continue
            if action == 'CALL' or (action == 'CHECK' and seat == 0):
                matched = max(money)
                if river:
                    terminal(result(pair, river)*(POT//2+matched))
                else:
                    valid = [c for c in DECK if c not in BOARD and all(c not in h for h in pair)]
                    assert len(valid) == 44
                    chance(44)
                    for c in valid:
                        if matched == STACK:
                            terminal(result(pair, c)*(POT//2+matched))
                        else:
                            play([x['childrens'][action]['dealcards'][c] for x in ns],
                                 branch+(c,), [matched]*2, c)
                continue
            if action != 'CHECK':
                money[seat] += int(float(action.split()[1]))
                assert money[1-seat] < money[seat] <= STACK
            play([x['childrens'][action] for x in ns], branch, money, river)

    chance(len(DEALS))
    for pair in DEALS:
        play(roots, (), [0, 0])
    game = pyspiel.load_efg_game('\n'.join(events)+'\n')
    tables = [{} for _ in roots]

    def link(state):
        if state.is_terminal():
            return
        if not state.is_chance_node():
            name = state.information_state_string()
            seat, number = map(int, name.rsplit('-s', 1)[-1].split('_'))
            for store, profile in zip(tables, profiles):
                store[name] = [(a, profile[seat, number][int(state.action_to_string(a)[1:])])
                               for a in state.legal_actions()]
        for a in state.legal_actions():
            link(state.child(a))

    link(game.new_initial_state())
    out = {'nodes': len(events)-1, 'infosets': len(tables[0]), 'openSteps': iterations}
    for key, table in zip(['upstream', 'adjusted'], tables):
        out[key] = 100*pyspiel.nash_conv(game, pyspiel.TabularPolicy(table))/POT
    solver = pyspiel.CFRPlusSolver(game)
    for _ in range(iterations):
        solver.evaluate_and_update_policy()
    avg = solver.average_policy()
    out['open'] = 100*pyspiel.nash_conv(game, avg)/POT
    out['root'] = {}
    for j in (0, 1):
        st = game.new_initial_state().child(j)
        p = avg.action_probabilities(st)
        out['root'][DEALS[j][1]] = [p[a] for a in sorted(p, key=st.action_to_string)]
    return out


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('trees', nargs=2)
    parser.add_argument('--steps', type=int, default=1000)
    args = parser.parse_args()
    print(json.dumps(run([json.load(open(f)) for f in args.trees], args.steps), indent=2))
