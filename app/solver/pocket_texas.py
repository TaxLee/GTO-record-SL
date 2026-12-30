"""Offline Pocket river adapter. Keep pocket_openspiel.py next to this file.

python -m pip install open_spiel==2.0.2 treys==0.1.8
python pocket_texas.py request.json result.json --solver /path/to/console_solver
python pocket_texas.py --fixtures examples.json --solver /path/to/console_solver

TexasSolver runs as a separate process. --adjusted is a label for an already
modified executable, not a patch or a runtime change. Only accepts the Pocket
HU river tree with a forced OOP check, one IP bet size and no raises.
"""
import argparse
import json
import math
from pathlib import Path
import re
import subprocess
import sys
from tempfile import TemporaryDirectory

import pocket_openspiel as reference


def parameters(req):
    """Validate before emitting CLI lines, including the exact combo syntax."""
    reference.nodes(req)
    # At 1 or 2 chips the CLI's blind-specific branch changes the bet base.
    scale = 4 if req["pot"] < 3 else 1
    pot, stack, bet = (scale * req[k] for k in ("pot", "effectiveStack", "bet"))
    if pot + 2 * stack > 8_000_000:
        raise ValueError("Scale down the chip units first: TexasSolver uses float32.")
    return pot, stack, bet


def commands(req, rounds, name):
    if type(rounds) is not int or not 2 <= rounds <= 10_000_000:
        raise ValueError("Expected 2–10,000,000 iterations.")
    if not re.fullmatch(r"[A-Za-z0-9_]+\.json", name):
        raise ValueError("Unsafe dump filename")
    pot, stack, bet = parameters(req)
    # Disable automatic all-in substitution. The exact amount is checked again
    # against the action label in the produced tree, after CLI rounding.
    lines = [f"set_pot {pot}", f"set_effective_stack {stack}",
             "set_board " + ",".join(req["board"]),
             "set_range_ip " + ",".join(req["ip"]),
             "set_range_oop " + ",".join(req["oop"]),
             f"set_bet_sizes ip,river,bet,{100*bet/pot:.12g}",
             f"set_allin_threshold {max(1000, 2 + math.ceil(pot / stack))}",
             "build_tree", "set_thread_num 1", "set_accuracy -1",
             f"set_max_iteration {rounds}", f"set_print_interval {rounds-1}",
             "set_use_isomorphism 0", "start_solve", "set_dump_rounds 1",
             f"dump_result {name}"]
    return "\n".join(lines) + "\n"


def row(node, player, actions, combos, target):
    """Validate the whole action distribution and tolerate reversed card order."""
    labels = node["actions"]
    table = node["strategy"]
    if (node["node_type"] != "action_node" or node["player"] != player or
            sorted(labels) != sorted(actions) or labels != table["actions"]):
        raise ValueError("Unexpected player, action menu or ordering")
    def key(combo):
        return tuple(sorted((combo[:2], combo[2:])))
    rows = table["strategy"]
    by_pair = {key(c): p for c, p in rows.items()}
    if len(rows) != len(combos) or set(by_pair) != set(map(key, combos)):
        raise ValueError("Range does not match the requested combos")
    result = []
    for combo in combos:
        values = by_pair[key(combo)]
        if (not isinstance(values, list) or len(values) != len(labels) or
                any(type(p) not in (int, float) or not 0 <= p <= 1 for p in values) or
                abs(sum(values) - 1) > 1e-6):
            raise ValueError("Invalid TexasSolver action probabilities")
        result.append(values[labels.index(target)])
    return result


def nash_conv(req, ip, oop):
    """Joint best-response improvements in chips, over legal deals only."""
    pairs = reference.nodes(req)
    half, bet = req["pot"] / 2, req["bet"]
    ip_delta, oop_delta = [0.] * len(ip), [0.] * len(oop)
    for i, j, sign in pairs:
        called = sign * (half + bet)
        ip_delta[i] += (1 - oop[j]) * half + oop[j] * called - sign * half
        oop_delta[j] += ip[i] * (half - called)
    def regret(delta, policy):
        return sum(max(0, d) - p * d for d, p in zip(delta, policy))
    return (regret(ip_delta, ip) + regret(oop_delta, oop)) / len(pairs)


def parse(req, tree, rounds, adjusted=False):
    _, _, bet = parameters(req)
    row(tree, 1, ["CHECK"], req["oop"], "CHECK")
    if set(tree["childrens"]) != {"CHECK"}:
        raise ValueError("OOP must check")
    after = tree["childrens"]["CHECK"]
    (label,) = after["childrens"].keys()
    if not re.fullmatch(r"BET [0-9]+(?:[.]0+)?", label) or float(label[4:]) != bet:
        raise ValueError("TexasSolver changed the requested bet amount")
    facing = after["childrens"][label]
    if facing.get("childrens"):
        raise ValueError("Unexpected continuation")
    ip = row(after, 0, ["CHECK", label], req["ip"], label)
    oop = row(facing, 1, ["CALL", "FOLD"], req["oop"], "CALL")
    return dict(format="pocket.result.v1", request=req,
                engine="TexasSolver 调整版 / DCFR" if adjusted else "TexasSolver / DCFR",
                iterations=rounds, ipBet=ip, oopCall=oop, nashConv=nash_conv(req, ip, oop))


def compare(result):
    """Compute a second solution from the same request, never a fitted target."""
    req = result["request"]
    ref = reference.solve(req, result["iterations"])
    gap = nash_conv(req, ref["ipBet"], ref["oopCall"])
    if abs(gap - ref["nashConv"]) > 1e-7 * (req["pot"] + req["bet"]):
        raise ValueError("OpenSpiel NashConv differs from the direct calculation")
    delta = max(abs(p - q) for k in ("ipBet", "oopCall")
                for p, q in zip(result[k], ref[k]))
    return dict(openSpiel=ref, maxFrequencyDeltaPP=100*delta,
                texasNashConvPct=100*result["nashConv"]/req["pot"],
                openSpielNashConvPct=100*gap/req["pot"])


def run(requests, solver, resources=None, rounds=6000, adjusted=False):
    binary = Path(solver).expanduser().resolve(strict=True)
    assets = Path(resources).expanduser().resolve() if resources else binary.parent / "resources"
    if not (assets / "compairer" / "card5_dic_sorted.txt").is_file():
        raise FileNotFoundError("TexasSolver card dictionary missing. Set --resources.")
    names = [f"tree{i}.json" for i in range(len(requests))]
    script = "".join(commands(q, rounds, n) for q, n in zip(requests, names))
    with TemporaryDirectory(prefix="pocket_river_") as tmp:
        base = Path(tmp)
        (base / "input.txt").write_bytes(script.encode("ascii"))
        proc = subprocess.run([str(binary), "-i", "input.txt", "-r", str(assets)],
                              cwd=base, timeout=300, capture_output=True, check=False)
        report = (proc.stdout + proc.stderr).decode("utf-8", errors="replace")
        if (proc.returncode or "command not recognized" in report or
                len(re.findall(rf"^Iter: {rounds}\s*$", report, re.M)) != len(requests)):
            raise RuntimeError(f"TexasSolver did not finish the requested iterations. {report[-480:]}")
        results = [parse(q, json.loads((base / name).read_text(encoding="utf-8")), rounds, adjusted)
                   for q, name in zip(requests, names)]
        if "Pocket 1.4 | CFR+ | pre-update linear own reach" in report:
            for r in results:
                r["engine"] = "TexasSolver 1.4 / CFR+"
        if "Pocket 1.4 | DCFR | pre-update quadratic own reach" in report:
            for r in results:
                r["engine"] = "TexasSolver 1.4 / DCFR (reach)"
        return results


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", nargs="?", help="Pocket river request")
    parser.add_argument("output", help="Pocket result JSON")
    parser.add_argument("--solver", required=True, help="TexasSolver console executable")
    parser.add_argument("--resources", help="TexasSolver resources directory")
    parser.add_argument("--rounds", type=int, default=6000)
    parser.add_argument("--fixtures", action="store_true", help="Produce three example results")
    parser.add_argument("--adjusted", action="store_true", help="Label a locally modified solver")
    parser.add_argument("--audit", help="Optional separate OpenSpiel comparison JSON")
    args = parser.parse_args()
    if args.fixtures == bool(args.input):
        parser.error("Specify either input.json or --fixtures")
    if args.audit and Path(args.audit).resolve() == Path(args.output).resolve():
        parser.error("Give --audit a filename different from the solver result")
    reqs = ([reference.example(b) for b in (140, 280, 420)] if args.fixtures else
            [json.loads(Path(args.input).read_text(encoding="utf-8"))])
    out = run(reqs, args.solver, args.resources, args.rounds, args.adjusted)
    audits = [compare(r) for r in out]
    for r, a in zip(out, audits):
        print(f"Bet {r['request']['bet']} | NashConv / pot: TexasSolver "
              f"{a['texasNashConvPct']:.6f}%, OpenSpiel {a['openSpielNashConvPct']:.6f}% "
              f"| max frequency difference {a['maxFrequencyDeltaPP']:.6f} pp", file=sys.stderr)
    def write(path, data):
        payload = data if args.fixtures else data[0]
        Path(path).write_text(json.dumps(payload, indent=2, ensure_ascii=False,
                                         allow_nan=False) + "\n", encoding="utf-8")
    write(args.output, out)
    if args.audit:
        write(args.audit, audits)


if __name__ == "__main__":
    main()
