"""Offline Pocket v1.2 adapter. No access to any live table or remote service.

python -m pip install open_spiel==2.0.2 treys==0.1.8
python pocket_openspiel.py request.json result.json
python pocket_openspiel.py --fixtures reference.json

Heads up after OOP checks the river. IP checks back or bets one size.
OOP can only call or fold. No rake, raises or extra streets. Private hands
are equiprobable combos conditioned on no collisions. Payoffs are relative
to an equal share of the initial pot. Gap is NashConv in chip points.
"""
import argparse
from importlib.metadata import version
import json
from pathlib import Path
import re
import pyspiel
from treys import Card, Evaluator

GAME = 'NLHE-HU-river-check-bet-fold-call-v1'


def example(bet):
    return dict(format='pocket.solve.v1', game=GAME, board='Qh 8s 6s 2c 7h'.split(),
                pot=280, bet=bet, effectiveStack=860, ip=['AsQs', 'JsTs'], oop=['KdQd'])


def nodes(req):
    def cards(value):
        if not isinstance(value, str) or not re.fullmatch(r'([2-9TJQKA][shcd]){2}', value):
            raise ValueError('Invalid private cards')
        return [value[:2], value[2:]]

    if req.get('format') != 'pocket.solve.v1' or req.get('game') != GAME:
        raise ValueError('Unsupported format or game')
    if any(type(req[k]) is not int or not 0 < req[k] <= 10**9
           for k in ('pot', 'bet', 'effectiveStack')) or req['bet'] > req['effectiveStack']:
        raise ValueError('Invalid chip amounts')
    board = req['board']
    if (not isinstance(board, list) or len(set(board)) != 5 or len(board) != 5 or
            not all(re.fullmatch(r'[2-9TJQKA][shcd]', c) for c in board)):
        raise ValueError('Expected five board cards')
    ranges = []
    for role in ['ip', 'oop']:
        if not isinstance(req[role], list) or not 1 <= len(req[role]) <= 48:
            raise ValueError('Expected 1 to 48 combos per player')
        hands = [cards(c) for c in req[role]]
        if len(set(map(frozenset, hands))) != len(hands) or any(
                len(set(hand + board)) != 7 for hand in hands):
            raise ValueError('Duplicate or blocked private cards')
        ranges.append(hands)
    eval7 = Evaluator()
    scores = [[eval7.evaluate(list(map(Card.new, board)), list(map(Card.new, hand)))
               for hand in hands] for hands in ranges]
    deals = [(i, j, int(a < b) - int(a > b)) for i, a in enumerate(scores[0])
             for j, b in enumerate(scores[1]) if len(set(ranges[0][i] + ranges[1][j])) == 4]
    if any(len({d[k] for d in deals}) != len(ranges[k]) for k in (0, 1)):
        raise ValueError('Some combos have no legal opponent')
    return deals


def solve(req, iterations=6000):
    deals = nodes(req)
    half, bet = req['pot'] / 2, req['bet']
    choices = ' '.join(f'"d{k}" {1 / len(deals):.16f}' for k in range(len(deals)))
    tree = ['EFG 2 R "Pocket" { "IP" "OOP" }', 'c "deal" 1 "" { ' + choices + ' } 0']

    def terminal(payoff):
        return f't "" {len(tree)} "" {{ {payoff:.1f} {-payoff:.1f} }}'

    for i, j, sign in deals:
        # Reuse information sets across deals with the same own private cards.
        tree.append(f'p "" 1 {i+1} "IP{i}" {{ "check" "bet" }} 0')
        tree.append(terminal(half * sign))
        tree.append(f'p "" 2 {j+1} "OOP{j}" {{ "fold" "call" }} 0')
        tree.append(terminal(half))
        tree.append(terminal((half + bet) * sign))
    game = pyspiel.load_efg_game('\n'.join(tree) + '\n')
    engine = pyspiel.CFRPlusSolver(game)
    for _ in range(iterations):
        engine.evaluate_and_update_policy()
    policy = engine.average_policy()
    ip = [None] * len(req['ip'])
    oop = [None] * len(req['oop'])
    root = game.new_initial_state()
    for action, (i, j, _) in zip(root.legal_actions(), deals):
        player = root.child(action)
        bet_id = player.legal_actions()[1]
        response = player.child(bet_id)
        ip[i] = policy.action_probabilities(player)[bet_id]
        oop[j] = policy.action_probabilities(response)[response.legal_actions()[1]]
    return dict(format='pocket.result.v1', request=req, engine='OpenSpiel ' + version('open_spiel') + ' / CFR+',
                iterations=iterations, ipBet=ip, oopCall=oop, nashConv=pyspiel.nash_conv(game, policy))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('input', help='Pocket JSON request', nargs='?')
    parser.add_argument('output', help='JSON result')
    parser.add_argument('--fixtures', action='store_true')
    args = parser.parse_args()
    if args.fixtures:
        result = [solve(example(b)) for b in (140, 280, 420)]
    elif args.input:
        result = solve(json.loads(Path(args.input).read_text(encoding='utf-8')))
    else:
        parser.error('Supply request.json or --fixtures')
    Path(args.output).write_text(json.dumps(result, ensure_ascii=False, allow_nan=False, indent=2) + '\n',
                                 encoding='utf-8')
