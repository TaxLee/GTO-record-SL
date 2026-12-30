"""Pocket river adapter tests. Run next to pocket_texas.py and pocket_openspiel.py."""
from copy import deepcopy
import json
from pathlib import Path
import unittest

import pocket_texas as texas


def node(player, labels, rows, children=None):
    data = dict(node_type='action_node', player=player, actions=labels,
                strategy=dict(actions=list(labels), strategy=rows))
    if children:
        data['childrens'] = children
    return data


def ideal_tree():
    # Analytic half-pot fixture with reversed combo order, card order and actions.
    catch = node(1, ['FOLD', 'CALL'], {'QdKd': [1/3, 2/3]})
    bet = node(0, ['BET 140.000000', 'CHECK'], {'TsJs': [1/3, 2/3], 'QsAs': [1, 0]},
               {'BET 140.000000': catch})
    return node(1, ['CHECK'], {'KdQd': [1]}, {'CHECK': bet})


class Adapter(unittest.TestCase):
    def setUp(self):
        self.q = texas.reference.example(140)
        self.tree = ideal_tree()

    def test_cli(self):
        c = texas.commands(self.q, 6000, 'tree0.json')
        self.assertEqual(c.count('set_bet_sizes'), 1)
        self.assertIn('set_bet_sizes ip,river,bet,50\n', c)
        self.assertLess(c.index('set_pot'), c.index('set_effective_stack'))
        self.assertIn('set_print_interval 5999\n', c)

    def test_bad_input(self):
        for d in [dict(oop=['8s8d']), dict(ip=['AsQs','QsAs']), dict(bet=861),
                  dict(ip=['AsQs\nstart_solve']), dict(pot=9_000_000),
                  dict(ip=['AsQs'], oop=['AsKd']), dict(board=['Ac']*5)]:
            with self.subTest(d=d), self.assertRaises(ValueError):
                texas.commands({**self.q, **d}, 6000, 'tree0.json')
        with self.assertRaises(ValueError):
            texas.commands(self.q, 6000, '../tree0.json')
        with self.assertRaises(ValueError):
            texas.commands(self.q, 1, 'tree0.json')

    def test_blind_boundary(self):
        for pot in [1, 2]:
            q = dict(self.q, pot=pot, bet=pot)
            p, _, b = texas.parameters(q)
            self.assertGreater(p, 2)
            self.assertEqual(p, b)

    def test_hand_and_action_order(self):
        r = texas.parse(self.q, self.tree, 6000)
        self.assertEqual(r['ipBet'], [1, 1/3])
        self.assertEqual(r['oopCall'], [2/3])
        self.assertAlmostEqual(r['nashConv'], 0)

    def test_unexpected_tree(self):
        for key, value in [('player', 0), ('actions', ['CHECK', 'BET 140.000000'])]:
            with self.subTest(key=key), self.assertRaises(ValueError):
                texas.parse(self.q, {**self.tree, key:value}, 6000)
        with self.assertRaises(ValueError):
            texas.parse(dict(self.q, bet=141), self.tree, 6000)
        after = self.tree['childrens']['CHECK']
        after['strategy']['actions'].reverse()
        with self.assertRaises(ValueError):
            texas.parse(self.q, self.tree, 6000)

    def test_malformed_profile(self):
        for bad in [[1, 0.8], [float('nan'), 0], [True, 0], [2, -1], [0.5]]:
            tree = deepcopy(self.tree)
            tree['childrens']['CHECK']['strategy']['strategy']['TsJs'] = bad
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                texas.parse(self.q, tree, 6000)

    def test_polar_analytic(self):
        for bet in [140, 280, 420]:
            q = dict(self.q, bet=bet)
            bluff = bet / (280+bet)
            call = 280 / (280+bet)
            self.assertAlmostEqual(texas.nash_conv(q, [1, bluff], [call]), 0)
            self.assertGreater(texas.nash_conv(q, [1, bluff], [call/2]), 0)

    def test_card_removal(self):
        q = dict(self.q, pot=101, bet=33, effectiveStack=85,
                 ip=['QsAs','JsTs','KdQc'], oop=['KdQd','8d8c'])
        self.assertEqual(len(texas.reference.nodes(q)), 5)
        s = texas.reference.solve(q, 600)
        self.assertAlmostEqual(texas.nash_conv(q, s['ipBet'], s['oopCall']), s['nashConv'])

    def test_saved_runs(self):
        folder = Path(__file__).resolve().parent
        if not (folder / 'texasSolver.json').exists():
            folder = folder.parent / 'src'
        for name in ['texasSolver.json', 'texasAdjusted.json']:
            runs = json.loads((folder / name).read_text(encoding='utf-8'))
            self.assertEqual([r['request']['bet'] for r in runs], [140, 280, 420])
            for r in runs:
                self.assertEqual(r['iterations'], 6000)
                self.assertAlmostEqual(r['nashConv'], texas.nash_conv(
                    r['request'], r['ipBet'], r['oopCall']))
                audit = texas.compare(r)
                if name == 'texasAdjusted.json':
                    self.assertLess(audit['maxFrequencyDeltaPP'], 0.02)
                    self.assertLess(audit['texasNashConvPct'], 0.01)


if __name__ == '__main__':
    unittest.main()
