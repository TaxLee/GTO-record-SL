"""在已固定的河牌范围上，逐席重评保存策略和信息集最佳回应。"""

import eval7
import numpy as np


def _distribution(case):
    board = case["board"]
    deck = {r + s for r in "AKQJT98765432" for s in "shcd"}
    if len(board) != 5 or len(set(board)) != 5 or not set(board) <= deck:
        raise ValueError("河牌公牌无效")
    ranks, masks, weights = [], [], []
    for key in ("ip", "oop"):
        hands = case[key]
        w = np.asarray(case["w" + key], dtype=float)
        if (not hands or w.shape != (len(hands),) or not np.isfinite(w).all()
                or np.any((w <= 0) | (w > 1))):
            raise ValueError(f"河牌 {key} 范围权重无效")
        seen, scores, bits = set(), [], []
        for hand in hands:
            pair = frozenset((hand[:2], hand[2:]))
            if len(pair) != 2 or not pair <= deck or pair in seen or pair.intersection(board):
                raise ValueError(f"河牌 {key} 私牌无效或冲突 {hand}")
            seen.add(pair)
            cards = [eval7.Card(c) for c in (*board, *pair)]
            bits.append(cards[-2].mask | cards[-1].mask)
            scores.append(eval7.evaluate(cards))
        masks.append(np.asarray(bits, dtype=np.uint64))
        ranks.append(np.array(scores))
        weights.append(w)
    legal = np.bitwise_and.outer(*masks) == 0
    mass = np.outer(*weights) * legal
    if any(np.any(mass.sum(axis=i) <= 0) for i in (0, 1)):
        raise ValueError("河牌存在无相容对手的手牌")
    return mass / mass.sum(), np.sign(np.subtract.outer(*ranks))


def _menu(case):
    """1.7 条件河牌仅有满池下注和补跟后满池加注，最多四次进攻。"""
    if case["sizes"] != [[100]] or case["raise"] != [100]:
        raise ValueError("河牌下注设置不符")
    nodes = {}

    def visit(key, seat, paid, history, raises):
        due = max(paid) - paid[seat]
        moves = ["c" if due else "x"]
        amount = min(case["stack"] - paid[seat], due + case["pot"] + 2 * max(paid))
        if amount > due and raises < 4:
            moves.append(("r" if due else "b") + str(amount))
        if due:
            moves.append("f")
        nodes[key] = (seat, paid, moves, history)
        for idx, move in enumerate(moves):
            if move in ("c", "f") or (move == "x" and seat == 0):
                continue
            after = paid.copy()
            if move != "x":
                after[seat] += amount
            visit(key + str(idx), 1 - seat, after, history + [move], raises + (move != "x"))

    visit("t", 1, [0, 0], [], 0)
    return nodes


def evaluate(case, menu, profile):
    """返回根摘要与各路径的 [条件到达, 行动概率..., 行动 EV...] 矩阵。"""
    nodes = _menu(case)
    if set(profile) != set(nodes) or set(menu) != set(nodes):
        raise ValueError("河牌策略路径与菜单不符")
    mass, sign = _distribution(case)
    for key, (seat, paid, moves, history) in nodes.items():
        s, z, a, h = menu[key]
        if (s, list(z), list(a), list(h)) != (seat, paid, moves, history):
            raise ValueError(f"河牌 {key} 行动、投入或历史不符")
        p = profile[key]
        if (p.shape != (1, mass.shape[seat], len(moves)) or p.dtype.kind != "f"
                or not np.isfinite(p).all() or np.any((p < 0) | (p > 1))
                or np.max(abs(p.sum(axis=2) - 1)) >= 1e-8):
            raise ValueError(f"河牌 {key} 策略形状或概率不符")

    half = case["pot"] / 2
    rows = {}

    def replay(hero):
        # 对手的手牌在选取最佳行动之前求和，避免泄露隐藏信息。
        joint = mass if hero == 0 else mass.T
        showdown = joint * (sign if hero == 0 else -sign.T)
        gain = 0.0

        def visit(key, own, opp):
            nonlocal gain
            actor, paid, moves, _ = nodes[key]
            policy = profile[key][0]
            mine = actor == hero
            values, responses = [], []
            for idx, move in enumerate(moves):
                child = key + str(idx)
                other = opp if mine else opp * policy[:, idx]
                if child in nodes:
                    value, best = visit(child, own * policy[:, idx] if mine else own, other)
                elif move == "f":
                    best = value = (joint @ other) * (half + paid[actor]) * (-1 if mine else 1)
                else:
                    best = value = (showdown @ other) * (half + max(paid))
                values.append(value)
                responses.append(best)
            if not mine:
                return np.sum(values, axis=0), np.sum(responses, axis=0)
            ev = np.column_stack(values)
            br = np.column_stack(responses)
            best = br.max(axis=1)
            gain += own @ (best - (policy * br).sum(axis=1))
            marginal = joint @ opp
            q = np.divide(ev, marginal[:, None], out=np.zeros_like(ev), where=marginal[:, None] > 0)
            q += half + paid[actor]
            if "f" in moves:
                fold = moves.index("f")
                if np.any(abs(q[marginal > 0, fold]) >= 1e-9):
                    raise ValueError(f"河牌 {key} 弃牌 EV 不为零")
                q[:, fold] = 0
            rows[key] = np.column_stack((own * marginal, policy, q))
            return (policy * ev).sum(axis=1), best

        ev, br = visit("t", np.ones(joint.shape[0]), np.ones(joint.shape[1]))
        if not (gain >= -1e-8 and abs(br.sum() - ev.sum() - gain) < 1e-8):
            raise ValueError("河牌最佳回应贡献不守恒")
        return float(ev.sum()), float(br.sum())

    ip, ip_br = replay(0)
    oop, oop_br = replay(1)
    if not (abs(ip + oop) < 1e-8 and abs(rows["t"][:, 0].sum() - 1) < 1e-10):
        raise ValueError("河牌价值或根概率不守恒")
    root = dict(ip=half + ip, oop=half + oop, lower=half - oop_br, upper=half + ip_br,
                nash=max(0.0, ip_br + oop_br), gains=[ip_br - ip, oop_br - oop])
    return root, rows
