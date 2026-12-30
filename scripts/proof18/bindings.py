"""Join the 1.7 teaching export to the archived public tree and per-hand evidence."""

import csv
import io
import runpy
from pathlib import Path

import numpy as np

from .archive import Archive, MANIFEST, compare, require
from .river import evaluate


BASELINE = runpy.run_path(str(Path(__file__).resolve().parents[1] / "audit-v17.py"))
SIDES = ("ip", "oop")
ENGINES = ("ts", "os")
FLOP = ["Qs", "8s", "6s"]
TURN_REPS = [r + s for r in "AKQJT98765432" for s in "sh" if r + s not in FLOP]
LOCAL = {"T": ("turn", "t0110", FLOP + ["9h"]), "R": ("river", "t1010", FLOP + ["9h", "2d"])}


def joint(case):
    """Original deal measure, excluding both private-card collisions."""
    hands = [[{h[:2], h[2:]} for h in case[side]] for side in SIDES]
    legal = np.array([[a.isdisjoint(b) for b in hands[1]] for a in hands[0]])
    return np.outer(case["wip"], case["woop"]) * legal


def check_case(game, case, primary=True):
    for field in ("id", "depth", "board", "stack", "pot", *SIDES):
        require(game[field] == case[field], f"{game['id']} {field} 与原始输入不符")
    require(game["seats"] == ["UTG", "BB"] and game["tsEngine"] == "dcfr", "座位或算法不符")
    require(game["bets"] == case["sizes"] and game["raises"] == [[x] for x in case["raise"]],
            f"{game['id']} 下注菜单不符")
    if primary:
        for key in ("wip", "woop"):
            compare(game[key], case[key], f"{game['id']} {key} 权重")
    require(np.count_nonzero(joint(case)) == game["pairs"], f"{game['id']} 合法配对数不符")


def local_menu(menu, prefix):
    """Project the parent menu onto the starting street, retaining the original row order."""
    _, street, base, _, history = menu[prefix]
    return {"t" + path[len(prefix):]: (seat, [x - y for x, y in zip(paid, base, strict=True)],
                                      moves, actions[len(history):])
            for path, (seat, d, paid, moves, actions) in menu.items()
            if path.startswith(prefix) and d == street}


def decision(game, spot, menu):
    path = spot["id"].split("-")[0]
    require(path in menu, f"{spot['id']} 路径不存在")
    seat, paid, actions, history = menu[path]
    hand = spot["hand"]
    label = f"{game['id']}-{spot['id']}"
    require(spot["seat"] == SIDES[seat].upper() and spot["actions"] == actions
            and spot["history"] == history and spot["pot"] == game["pot"] + sum(paid),
            f"{label} 行动、历史、位置或底池不符")
    require(hand in game[SIDES[seat]] and not {hand[:2], hand[2:]} & set(spot["board"]),
            f"{label} 私牌无效")
    if game["mode"] == "resolve":
        require(spot["id"] == f"{path}-{hand}" and spot["board"] == game["board"], f"{label} 条件身份不符")
    return path, game[SIDES[seat]].index(hand)


def weights(case, menu, policies, path, board):
    """Each seat carries its own realization probabilities. Chance is handled separately."""
    result = [np.array(case["w" + side]) for side in SIDES]
    for i in range(1, len(path)):
        key = path[:i]
        side = menu[key][0]
        result[side] *= policies[key][:, int(path[i])]
    for idx, side in enumerate(SIDES):
        result[idx] *= [not {h[:2], h[2:]} & set(board) for h in case[side]]
    return result


def check_snapshot(actual, row, label, ev_tol=0, reach_tol=0):
    n = len(actual["p"])
    compare(actual["reach"], row[0], label + " reach", reach_tol)
    compare(actual["p"], row[1:n + 1], label + " p")
    compare(actual["q"], row[n + 1:], label + " EV", ev_tol)


def posterior_key(spot):
    return "".join(spot["board"]) + ":" + "/".join(spot["history"])


def check_root(actual, expected, label):
    for key in ("ip", "lower", "upper", "nash", "gains"):
        compare(actual[key], expected[key], f"{label} {key}", 1e-8)


def record(game, spot, path, index):
    # metrics checks each pair of adjacent checkpoints, both final profiles, both
    # parent ranges, the threshold classification and the historical pass label.
    metrics = BASELINE["metrics"](game, spot)
    return dict(game=game["id"], spot=spot["id"], path=path, hand=spot["hand"], handIndex=index,
                actions=spot["actions"], status=spot["status"], graded=metrics is not None,
                bound=[], missing=[])


class Main:
    def __init__(self, archive, game):
        self.archive = archive
        self.base = f"solver/full17/data/{game['depth']}"
        self.case = case = archive.json(f"{self.base}/case.json")
        check_case(game, case)
        require(game["mode"] == "depth" and game["scenario"] == case["scenario"]
                and game["board"] == FLOP and not game.get("osWeight"), "主树场景或平均方案不符")
        self.mass = joint(case).sum()
        meta = archive.json(f"{self.base}/meta.json")
        self.menu = dict(zip(meta["keys"], meta["public"], strict=True))
        self.decisions = {k: (s, z, a, h) for k, (s, _, z, a, h) in self.menu.items()}
        self.names, self.rows, self.policies, self.policy_ids = {}, {}, {}, {}
        analysis = archive.json(f"{self.base}/main/analysis.json")
        for engine, steps in (("ts", game["steps"]), ("os", game["osSteps"])):
            require(steps == [r["n"] for r in analysis[engine]]
                    and game[engine] == [r["root"] for r in analysis[engine]],
                    f"{game['id']} {engine} 检查点或策略根错配")
            self.names[engine] = [f"{engine}{n}" for n in steps]
            last = self.names[engine][-1]
            folder = f"{self.base}/ref/{last}"
            cut = archive.json(f"{folder}/cut.json")
            require(cut["source"] == last + ".bin" and cut["case"] == case, f"{last} 固定续局来源不符")
            self.policy_ids[last] = cut["sha256"]
            rows = self.rows[engine] = archive.arrays(f"{folder}/flop.npz")
            native = archive.arrays(f"{folder}/native.npz")
            self.policies[engine] = {}
            for path, block in rows.items():
                n = len(self.menu[path][3])
                self.policies[engine][path] = block[:, 1:n + 1]
                compare(block[:, 0], native[path + "_reach"], f"{last} {path} 原生到达", 1e-10)
                compare(block[:, n + 1:], native[path + "_q"], f"{last} {path} 原生 EV", 1e-7)

    def bind(self, game, spot):
        path, index = decision(game, spot, self.decisions)
        seat, street, *_ = self.menu[path]
        board = spot["board"]
        require(street in (0, 1) and len(board) == street + 3 and board[:3] == FLOP, "主树公牌错误")
        rep = TURN_REPS.index(board[-1]) if street else 0
        require(spot["id"] == f"{path}-{rep}-{spot['hand']}", f"{spot['id']} 公牌索引或私牌错误")
        item = record(game, spot, path, index)
        for engine in ENGINES:
            for i, profile in enumerate(self.names[engine]):
                if street == 0 and i == 2:
                    check_snapshot(spot[engine][i], self.rows[engine][path][index], f"{profile} {spot['id']}")
                    item["bound"].append(f"{self.base}/ref/{profile}/flop.npz")
                else:
                    item["missing"].append(profile)
        # The archive can reconstruct flop histories and arrival at the turn,
        # but not further actions on a main-tree turn.
        available = all(path[:i] in self.rows["ts"] for i in range(1, len(path)))
        if available:
            posts = []
            for e in ENGINES:
                w = weights(self.case, self.menu, self.policies[e], path, board)
                opp = w[1 - seat]
                if e == "ts":
                    compare(game["basePost"][posterior_key(spot)], opp, spot["id"] + " 对手权重", 1e-12)
                hand = {spot["hand"][:2], spot["hand"][2:]}
                opp *= [hand.isdisjoint((h[:2], h[2:])) for h in self.case[SIDES[1 - seat]]]
                reach = w[seat][index] * opp.sum() / self.mass / (45 if street else 1)
                compare(spot[e][-1]["reach"], reach, spot["id"] + " 到达率", 1e-11)
                posts.append(opp / opp.sum())
            compare(spot["opponentTV"], np.abs(posts[0] - posts[1]).sum() / 2, "后验 TV", 1e-10)
        item["posteriorVerified"] = available
        return item


def check_parent(main, game, case, engine, prefix, board):
    """Validate the provenance and reconstruct both turn priors from the final flop policies."""
    expected = main.names[engine][-1]
    source = game if engine == "ts" else game["alternate"]
    check_case(game, case, primary=engine == "ts")
    _, _, paid, _, history = main.menu[prefix]
    require(game["mode"] == "resolve" and game["origin"] == int(main.names["ts"][-1][2:])
            and source["parent"] == case["source"] == expected and source["parentReach"] == case["parentReach"]
            and 0 < case["parentReach"] <= 1 and game["steps"] == case["steps"] == [500, 1000, 2000]
            and game["originHistory"] == case["originHistory"] == history and case["board"] == board
            and case["pot"] == main.case["pot"] + sum(paid) and case["stack"] == main.case["stack"] - paid[0],
            f"{game['id']} {engine} 条件起点或父策略错配")
    for side in SIDES:
        hands = [h for h in main.case[side] if not {h[:2], h[2:]} & set(board)]
        require(case[side] == hands, f"{expected} 扣除公牌后的私牌顺序不符")
    if len(board) == 4:
        w = weights(main.case, main.menu, main.policies[engine], prefix, board)
        reach = (np.outer(*w) * (joint(main.case) > 0)).sum() / main.mass / 45
        compare(case["parentReach"], reach, expected + " 转牌起点概率", 1e-14)
        for side, values in zip(SIDES, w, strict=True):
            compare(case["w" + side], values[values > 0] / values.max(), expected + " 条件权重", 1e-12)
    # The river's parent turn policies were not delivered. Its case.json weights
    # are immutable inputs, not independently reconstructed parent policies.
    return joint(case)


def turn_rows(archive, folder, case, menu, name, root):
    """The turn adapter emits only the initial street, in menu order."""
    raw = np.frombuffer(archive.bytes(f"{folder}/{name}.rows"), dtype="<f8")
    rows = {}
    start = 0
    for key, (side, _, actions, _) in menu.items():
        count, width = len(case[SIDES[side]]), 1 + 2 * len(actions)
        stop = start + count * width
        rows[key] = raw[start:stop].reshape(count, width)
        start = stop
    require(start == raw.size and np.isfinite(raw).all(), f"{folder}/{name}.rows 维度或数值异常")
    head = archive.bytes(f"{folder}/{name}.txt").splitlines()[0].split()
    compare([root[k] for k in ("ip", "lower", "upper", "nash")], list(map(float, head[:4])), name)
    compare(root["gains"], np.array(head[5:], dtype=float).reshape(2, 3), name + " 分街贡献")
    return rows


def bind_local(main, game):
    street, prefix, board = LOCAL[game["id"][0]]
    menu = local_menu(main.menu, prefix)
    archive = main.archive
    base = f"{main.base}/{street}"
    gate = csv.DictReader(io.StringIO(archive.bytes(f"{base}/gate.csv").decode("utf-8")))
    gates = {r["id"]: r for r in gate}
    items = []
    for spot in game["spots"]:
        path, index = decision(game, spot, menu)
        item = record(game, spot, path, index)
        row = gates[spot["id"]]
        require(row["result"] == spot["status"] and row["seat"] == spot["seat"] and row["hand"] == spot["hand"],
                f"{spot['id']} 条件准入记录不符")
        compare([float(row[k]) for k in ("absTS", "absOS", "reachTS", "reachOS")],
                [r["reach"] for r in spot["original"]] + [spot[e][-1]["reach"] for e in ENGINES],
                spot["id"] + " 绝对或条件到达率")
        item.update(parentPath=prefix, parentWeightsRebuilt=street == "turn", parents=[])
        items.append(item)

    distributions = []
    for i, parent in enumerate(ENGINES):
        folder = f"{base}/{parent}"
        case = archive.json(f"{folder}/case.json")
        mass = check_parent(main, game, case, parent, prefix, board)
        distributions.append(mass / mass.sum())
        group = game if i == 0 else game["alternate"]
        if street == "turn":
            absolute = archive.arrays(f"{folder}/absolute.npz")
            matrix = archive.json(f"{folder}/matrix.json")
            check_root(game["before"][i], matrix["inherited"]["score"], folder + " 继承策略")
        else:
            root, absolute = evaluate(case, menu, archive.arrays(f"{folder}/inherited.npz"))
            check_root(game["before"][i], root, folder + " 继承策略")
            for block in absolute.values():
                block[:, 0] *= case["parentReach"]
        inherited_file = "absolute.npz" if street == "turn" else "inherited.npz"
        for item, spot in zip(items, game["spots"], strict=True):
            inherited = absolute[item["path"]][item["handIndex"]]
            check_snapshot(spot["original"][i], inherited, spot["id"] + " 继承策略", 1e-8, 1e-15)
            item["parents"].append(dict(profile=case["source"], case=f"{folder}/case.json",
                                        inherited=f"{folder}/{inherited_file}"))

        for engine in ENGINES:
            for j, (step, root) in enumerate(zip(case["steps"], group[engine], strict=True)):
                if street == "turn":
                    name = engine + str(step)
                    file = f"{folder}/{name}.rows"
                    rows = turn_rows(archive, folder, case, menu, name, root)
                    check_root(root, matrix[name]["score"], file)
                else:
                    tag = "dcfr_" if engine == "ts" else "os"
                    file = f"{folder}/{tag}{step}.npz"
                    calculated, rows = evaluate(case, menu, archive.arrays(file))
                    check_root(root, calculated, file)
                for item, spot in zip(items, game["spots"], strict=True):
                    track = spot if i == 0 else spot["alt"]
                    snap = track[engine][j]
                    path = item["path"]
                    row = rows[path][item["handIndex"]]
                    # Turn rows are directly copied. Only river recomputation involves rounding.
                    check_snapshot(snap, row, f"{file} {spot['id']}",
                                   ev_tol=1e-8 if street == "river" else 0,
                                   reach_tol=1e-13 if street == "river" else 0)
                    item["bound"].append(file)
                if parent == engine == "ts" and step == case["steps"][-1]:
                    policies = {k: rows[k][:, 1:1 + len(m[2])] for k, m in menu.items()}
                    for item, spot in zip(items, game["spots"], strict=True):
                        path = item["path"]
                        w = weights(case, menu, policies, path, board)
                        compare(game["basePost"][posterior_key(spot)], w[1 - menu[path][0]],
                                spot["id"] + " 对手后验基数", 1e-12)
    compare(game["jointTV"], abs(distributions[0] - distributions[1]).sum() / 2, "双父范围 TV", 1e-12)
    return items


def verify_games(archive, games):
    """Verify loaded objects. The release entry point also checks the bank file's digest."""
    expected = BASELINE["EXPECTED"]
    require([g["id"] for g in games] == list(expected), "题组身份或顺序不符")
    items, policy_ids = [], {}
    main = None
    for game in games:
        try:
            if game["id"].startswith("D"):
                main = Main(archive, game)
                policy_ids[game["id"]] = main.policy_ids
                group = [main.bind(game, spot) for spot in game["spots"]]
            else:
                require(main is not None and main.case["depth"] == game["depth"], "父树深度错配")
                group = bind_local(main, game)
            passed = sum(item["graded"] for item in group)
            require(len({item["spot"] for item in group}) == len(group)
                    and (passed, len(group) - passed) == expected[game["id"]], "题号重复或基准计数变化")
            items.extend(group)
        except (ValueError, KeyError, IndexError, TypeError) as error:
            raise ValueError(f"{game['id']} 证据异常 {error}") from error
    bound = {"flop": 0, "turn": 0, "river": 0}
    for item in items:
        kind = item["game"][0]
        bound[LOCAL[kind][0] if kind in LOCAL else "flop"] += len(item["bound"])
    graded = sum(item["graded"] for item in items)
    return dict(graded=graded, observations=len(items) - graded, bound=bound,
                missingMainRows=sum(len(item["missing"]) for item in items), items=items,
                archivedProfileIds=policy_ids, fileDigests=archive.used, manifest=MANIFEST)


def verify():
    archive = Archive()
    # Freeze the shipped calculator inputs as well as every generation of
    # training data. The old handoff manifest is itself pinned in archive.py.
    for key in archive.expected:
        if key.startswith("solver/") or (key.startswith("src/") and key.endswith(".json")):
            archive.bytes(key)
    return verify_games(archive, archive.json("src/evData17.json"))
