"""Offline multi-street job runner. Python 3.10+, no network or Python dependencies.
python pocket_tree.py job.json tree.json --solver /path/to/console_solver
Use --resources PATH when the dictionary is not in a sibling resources directory.
The supplied solver patch is recommended. See the validation notes in Pocket.
"""
import argparse
import base64
import json
from itertools import product
import math
from pathlib import Path
import re
import struct
import subprocess
import tempfile

DECK = [r+s for s in "shcd" for r in "AKQJT98765432"]
STREETS = ["flop", "turn", "river"]


def require(ok, msg):
    if not ok:
        raise ValueError(msg)


def validate(q):
    require(q['format'] == 'pocket.tree.request.1', 'Invalid request')
    for key, lo, hi in [('pot', 10, 100000), ('stack', 1, 100000), ('steps', 5, 100000)]:
        require(type(q[key]) == int and lo <= q[key] <= hi, key)
    board = q['board']
    require(3 <= len(board) <= 5 and len(set(board)) == len(board) and all(c in DECK for c in board), 'Board')
    for key in ('ip', 'oop'):
        limit = {3:8,4:16,5:48}[len(board)]
        require(1 <= len(q[key]) <= limit, f'1 to {limit} combos per player')
        seen = set()
        for h in q[key]:
            require(re.fullmatch(r'([2-9TJQKA][shcd]){2}', h), 'Invalid hand')
            pair = frozenset([h[:2], h[2:]])
            require(len(pair) == 2 and pair not in seen and pair.isdisjoint(board), 'Repeated or blocked hand')
            seen.add(pair)
    for i, hands in enumerate([q['ip'], q['oop']]):
        for h in hands:
            require(any(not set([h[:2], h[2:]]).intersection([o[:2], o[2:]])
                        for o in [q['oop'], q['ip']][i]), 'No legal opponent')
    for key, lo in [('bets', 10), ('raises', 40)]:
        a = q[key]
        require((key == 'raises' or a) and len(a) <= 2 and a == sorted(set(a))
                and all(type(x) in (int, float) and lo <= x <= 200 for x in a), key)


def commands(q, threads):
    validate(q)
    lines = [f"set_pot {q['pot']}", f"set_effective_stack {q['stack']}",
             'set_board '+','.join(q['board']), 'set_range_ip '+','.join(q['ip']),
             'set_range_oop '+','.join(q['oop'])]
    streets = STREETS[len(q['board'])-3:]
    for st in streets:
        for seat in ['ip', 'oop']:
            for kind in ['bet', 'raise'] + (['donk'] if seat == 'oop' and st != streets[0] else []):
                sizes = q['raises' if kind == 'raise' else 'bets']
                if sizes:
                    lines.append(f"set_bet_sizes {seat},{st},{kind}," + ','.join(map(str, sizes)))
    lines.extend(['set_allin_threshold 1000', 'build_tree', f'set_thread_num {threads}', 'set_accuracy -1',
                  f"set_max_iteration {q['steps']}", f"set_print_interval {q['steps']-1}",
                  'set_use_isomorphism 0', 'start_solve', f'set_dump_rounds {len(streets)}',
                  'dump_result result.json'])
    return '\n'.join(lines)+'\n'


def compact(q, src, log):
    # Each action path is shared across all public card outcomes. Probabilities
    # use little-endian uint16 cumulative mass, omitting the final 100% boundary.
    validate(q)
    nodes = {}
    hands = [q['ip'], q['oop']]
    dead = [set([i[:2], i[2:], o[:2], o[2:]]+q['board']) for i, o in product(*hands)]
    dead = [s for s in dead if len(s) == len(q['board'])+4]

    def visit(node, path, extra, index):
        if not node:
            return
        if node['node_type'] == 'chance_node':
            for j, card in enumerate(DECK):
                if card in extra or not any(d.isdisjoint(extra+(card,)) for d in dead):
                    continue
                sub = node.get('dealcards', {}).get(card)
                if node.get('dealcards'):
                    require(sub, 'Incomplete chance branch')
                if sub:
                    visit(sub, path, extra+(card,), index*52+j)
            return
        seat = node['player']
        actions = [a.split()[0][0].lower() if a != 'CALL' else 'c' for a in node['actions']]
        actions = ['x' if a == 'CHECK' else t+(str(int(float(a.split()[1]))) if ' ' in a else '')
                   for a, t in zip(node['actions'], actions)]
        stride = (len(actions)-1)*2
        n = len(hands[seat])
        if path not in nodes:
            nodes[path] = [seat, actions, len(extra), bytearray(52**len(extra)*n*stride)]
        record = nodes[path]
        require(record[:3] == [seat, actions, len(extra)], 'Card-dependent action sizes')
        require(node['strategy']['actions'] == node['actions'], 'Strategy action mismatch')
        strategy = node['strategy']['strategy']
        for j, h in enumerate(hands[seat]):
            if any(c in h for c in extra):
                continue
            probs = strategy.get(h, strategy.get(h[2:]+h[:2]))
            require(probs and len(probs) == len(actions) and abs(sum(probs)-1)<1e-5
                    and all(0 <= p <= 1 for p in probs), 'Invalid strategy')
            offset = (index*n+j)*stride
            x = 0
            for k, p in enumerate(probs[:-1]):
                x += p
                struct.pack_into('<H', record[3], offset + 2*k, min(65535, round(x*65535)))
        for k, a in enumerate(node['actions']):
            visit(node.get('childrens', {}).get(a), path+str(k), extra, index)

    visit(src, 't', (), 0)
    for record in nodes.values():
        record[-1] = base64.b64encode(record[-1]).decode('ascii')
    require(log['iteration'] == q['steps']-1 and math.isfinite(log['exploitibility']), 'Incomplete run')
    return dict(format='pocket.tree.1', request=q, reportedGap=2*log['exploitibility'], nodes=nodes)


def example(flop):
    return dict(format='pocket.tree.request.1', board=['Qh','8s','6s'] + ([] if flop else ['2c']),
                pot=120, stack=150 if flop else 300, ip=['AsQs','JsTs'], oop=['KdQd','8d8c'],
                bets=[33.333333,75], raises=[40,80], steps=401 if flop else 2001)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('request', help='job.json, flop or turn')
    parser.add_argument('output')
    parser.add_argument('--solver', type=Path, required=True)
    parser.add_argument('--resources', type=Path)
    parser.add_argument('--threads', type=int, choices=range(1, 17), default=2)
    args = parser.parse_args()
    job = (example(args.request == 'flop') if args.request in ('turn', 'flop')
           else json.loads(Path(args.request).read_text(encoding='utf-8')))
    solver = args.solver.resolve()
    resources = args.resources.resolve() if args.resources else solver.parent/'resources'
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp)
        (work/'in.txt').write_bytes(commands(job, args.threads).encode('ascii'))
        subprocess.run([str(solver), '-i', 'in.txt', '-r', str(resources)], cwd=tmp, check=True)
        info = json.loads((work/'tmp_log.txt').read_text().splitlines()[-1])
        tree = compact(job, json.loads((work/'result.json').read_bytes()), info)
        Path(args.output).write_text(json.dumps(tree, separators=(',', ':')), encoding='utf-8')
