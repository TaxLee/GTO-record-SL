"""Run from the checkout root with python -B -m scripts.proof18 [--json]."""

import argparse
import json

from . import verify


def main():
    parser = argparse.ArgumentParser(description="只读核对 Pocket v1.7 新增题目的原始证据")
    parser.add_argument("--json", action="store_true", help="按题输出证据文件、行索引和未交付项")
    args = parser.parse_args()
    report = verify()
    if args.json:
        print(json.dumps(report, ensure_ascii=False, allow_nan=False, indent=2))
        return
    print(f"锁定 {len(report['fileDigests'])} 个历史求解文件与客户端输入")
    print(f"v1.7 已核对 {report['graded']} 道计分、{report['observations']} 道观察")
    bound = report["bound"]
    print(f"主树末轮翻牌 {bound['flop']} 份，条件转牌 {bound['turn']} 份，条件河牌 {bound['river']} 份")
    print(f"主树早期翻牌和全部转牌共 {report['missingMainRows']} 份逐手原始行未交付，仅能复核导出快照。")
    print("条件转牌父范围已重建。条件河牌使用已存范围，缺少父树转牌策略，无法独立重建。")
    print("未重跑全树。策略文件身份来自交接时的摘要，未重新计算缺失的全树二进制摘要。")


if __name__ == "__main__":
    main()
