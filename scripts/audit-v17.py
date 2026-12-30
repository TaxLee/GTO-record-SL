"""只读复查 Pocket 1.7 保存的全树贡献与新增题库。仅需 Python 3.12 标准库。

从仓库根目录运行 python3.12 scripts/audit-v17.py。不会求解博弈或回写证据。
"""

import csv
import json
import math
from collections import defaultdict
from itertools import pairwise
from pathlib import Path


APP = Path(__file__).resolve().parents[1] / "app"
DATA = APP / "solver" / "full17" / "data"
SEATS = ("UTG", "BB")
ENGINES = ("ts", "os")
STREETS = ("翻牌", "转牌", "河牌")
# 仅锁定 1.7 新增题，历史题库和后续版本由各自的验收工具检查。
EXPECTED = {
    "D100": (120, 16), "T100": (32, 5), "R1009h2d": (32, 5),
    "D200": (0, 8), "T200": (32, 5), "R2009h2d": (32, 5),
}


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def close(a, b, label):
    # 仅用于核对浮点求和与已存摘要，计分门槛另行逐项比较。
    require(math.isclose(a, b, rel_tol=0, abs_tol=1e-10), f"{label} 数值不符 {a} / {b}")


def contributions(game):
    depth = game["depth"]
    data = DATA / str(depth)
    meta = read(data / "meta.json")
    analysis = read(data / "main/analysis.json")
    menu = dict(zip(meta["keys"], meta["public"], strict=True))
    require(len(menu) == analysis["paths"] and game["pot"] == 90, f"{depth} BB 场景不符")
    profiles = {}
    for engine, steps in (("ts", game["steps"]), ("os", game["osSteps"])):
        for n, root, source in zip(steps, game[engine], analysis[engine], strict=True):
            require(n == source["n"] and root == source["root"], f"{depth} BB {engine}{n} 根摘要不符")
            profiles[f"{engine}{n}"] = root
    require(len(profiles) == 6, f"{depth} BB 未提供两套各三期证据")

    # 每条公开路径的偏离贡献在每个合法动作行重复。先查行完整性，再按路径只计一次。
    nodes = defaultdict(dict)
    seen = defaultdict(set)
    with (data / "main/lines.csv").open(encoding="utf-8", newline="") as stream:
        for row in csv.DictReader(stream):
            name, path, move = row["profile"], row["path"], row["action"]
            key = (name, path)
            seat, street, paid, actions, history = menu[path]
            require(name in profiles and move in actions and move not in seen[key], f"{key} 动作异常 {move}")
            require(row["actor"] == SEATS[seat] and int(row["street"]) == street + 3
                    and row["history"] == "/".join(history) and int(row["pot"]) == 90 + sum(paid),
                    f"{key} 公开历史与菜单不符")
            value = float(row["best_response_contribution"])
            require(math.isfinite(value) and value >= 0 and nodes[name].setdefault(path, value) == value,
                    f"{key} 节点贡献非法或各动作行不一致")
            seen[key].add(move)
    print(f"\n{depth} BB  {sum(map(len, seen.values()))} 个动作行 → {len(seen)} 个策略与路径组合")
    print("策略      UTG 翻/转/河贡献（筹码）       BB 翻/转/河贡献（筹码）        NashConv / 起始池")
    for name, root in profiles.items():
        sums = [[[] for _ in STREETS] for _ in SEATS]
        for path, (seat, street, _, actions, _) in menu.items():
            require(seen[name, path] == set(actions), f"{depth} BB {name} {path} 缺动作")
            sums[seat][street].append(nodes[name][path])
        values = [[math.fsum(items) for items in row] for row in sums]
        for i, row in enumerate(values):
            for j, total in enumerate(row):
                close(total, root["gains"][i][j], f"{depth} BB {name} {SEATS[i]} {STREETS[j]}")
        nash = math.fsum(nodes[name].values())
        close(nash, root["nash"], f"{depth} BB {name} 贡献和")
        close(nash, root["upper"] - root["lower"], f"{depth} BB {name} 上下界差")
        columns = [" / ".join(f"{v:.6f}" for v in row) for row in values]
        print(f"{name:<8}  {columns[0]}   {columns[1]}   {nash / game['pot']:.6%}")
    if depth == 200:
        require(game["osSteps"] == [800, 1000, 1200], "200 BB OS 检查点不符")
        print("200 BB 原始线性平均的前三条偏离路径，括号内为占本期 NashConv 的比例")
        for step in game["osSteps"]:
            name = f"os{step}"
            total = profiles[name]["nash"]
            hot = sorted(nodes[name], key=nodes[name].get, reverse=True)[:3]
            for path in hot:
                seat, street, _, _, history = menu[path]
                v = nodes[name][path]
                print(f"  {name:<6} {path:<3} {SEATS[seat]:<3} {STREETS[street]} "
                      f"{'/'.join(history) or '根节点':<5} {v:.8f} 筹码 ({v / total:.4%})")


def metrics(game, spot):
    """独立计算两个引擎各自相邻期、末期跨引擎及同引擎跨父范围的差异。"""
    label = f"{game['id']} {spot['id']}"
    pot = spot["pot"]
    adjusted = game["mode"] == "resolve"
    groups = [(game, spot)]
    checks, snapshots, gaps = [], [], []
    if adjusted:
        groups.append((game["alternate"], spot["alt"]))
        checks.extend((spot[e][-1], spot["alt"][e][-1]) for e in ENGINES)
        original = spot["original"]
        require(len(original) == 2 and all(0 < x["reach"] < 1e-5 for x in original)
                and game["board"] == spot["board"], f"{label} 条件来源异常")
    for roots, evidence in groups:
        for e in ENGINES:
            track = evidence[e]
            require(len(track) == len(roots[e]) == 3, f"{label} 检查点不符")
            snapshots.extend(track)
            checks.extend(pairwise(track))
            gaps.append(roots[e][-1]["nash"] / game["pot"])
        checks.append((evidence["ts"][-1], evidence["os"][-1]))
    require(all(math.isfinite(gap) and gap >= 0 for gap in gaps), f"{label} 全局误差无效")
    for row in snapshots:
        require(len(row["p"]) == len(row["q"]) == len(spot["actions"])
                and all(0 <= p <= 1 for p in row["p"])
                and abs(math.fsum(row["p"]) - 1) < 1e-7
                and all(math.isfinite(q) for q in row["q"])
                and 0 < row["reach"] <= 1, f"{label} 快照无效")

    def losses(row):
        best = max(row["q"])
        return [(best - q) / pot for q in row["q"]]

    def delta(a, b):
        return [abs(x - y) for x, y in zip(a, b, strict=True)]

    flags = {tuple(x <= 0.005 for x in losses(row)) for row in snapshots}
    result = {
        "全局误差": max(gaps),
        "最小到达率": min(r["reach"] for r in snapshots),
        "行动频率 TV": max(math.fsum(delta(a["p"], b["p"])) / 2 for a, b in checks),
        "行动 EV 变化 / 当前池": max(max(delta(a["q"], b["q"])) / pot for a, b in checks),
        "行动损失变化 / 当前池": max(max(delta(losses(a), losses(b))) for a, b in checks),
    }
    if not adjusted:
        result["主树对手后验 TV"] = spot["opponentTV"]
    eligible = (len(flags) == 1 and result["全局误差"] <= 0.001 and result["最小到达率"] >= 1e-5
                and result["行动频率 TV"] <= 0.03 and result["行动 EV 变化 / 当前池"] <= 0.01
                and result["行动损失变化 / 当前池"] <= 0.005 and 0 <= result.get("主树对手后验 TV", 0) <= 0.1)
    require(eligible == (spot["status"] == "pass"), f"{label} 独立准入与标签不一致")
    return result if eligible else None


def main():
    bank = read(APP / "src/evData17.json")
    require(len(bank) == len(EXPECTED) and {g["id"] for g in bank} == EXPECTED.keys(), "v1.7 题组不符")
    accepted = []
    for game in bank:
        if game["mode"] == "depth":
            contributions(game)
        spots = game["spots"]
        require(len({s["id"] for s in spots}) == len(spots), f"{game['id']} 题号重复")
        passed = [row for s in spots if (row := metrics(game, s))]
        require((len(passed), len(spots) - len(passed)) == EXPECTED[game["id"]], f"{game['id']} 题量不符")
        accepted.extend(passed)
    print("\nv1.7 新增题复核通过，248 道计分，44 道观察。下列为计分题极值，除到达率外取最大值。")
    for key in accepted[0]:
        extreme = min if key == "最小到达率" else max
        value = extreme(r[key] for r in accepted if key in r)
        print(f"  {key}  {value:.8%}")


if __name__ == "__main__":
    main()
