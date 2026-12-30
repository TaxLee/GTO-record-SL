# Pocket 1.4 的 TexasSolver 补丁与校验

本补丁适用于 [TexasSolver console 02c8021](https://github.com/bupticybee/TexasSolver/tree/02c8021ee1307c18aa1e76b772c6ae1451601bc6) 的原始源码，保留上游 AGPL-3.0 许可证，见 TexasSolver-AGPL-3.0.txt。变更日期为 2026-12-29。它是独立补丁，使用之前请确认工作树没有应用 1.3 补丁。

## 构建和识别

在包含本文件和 texas_console.mk 的目录执行以下命令。编译环境为 Linux、GCC 14.2、C++17 和 OpenMP。上游源码及牌力字典单独获取。

```sh
git clone --branch console https://github.com/bupticybee/TexasSolver.git ts14
git -C ts14 checkout 02c8021ee1307c18aa1e76b772c6ae1451601bc6
git -C ts14 apply --check ../pocket-cfrplus.patch
git -C ts14 apply ../pocket-cfrplus.patch
make -C ts14 -f ../texas_console.mk -j2
python verify_cfrplus.py --solver ts14/console_solver
```

补丁沿用命令行程序原有的 trainer 入口。程序中的 discounted_cfr 类名仍在，训练逻辑已更换。每次开始求解后会打印 `Pocket 1.4 | CFR+ | pre-update linear own reach`。测试使用标准 52 张牌、双人翻后、具体两张底牌的范围。设定 `set_use_isomorphism 0`、`set_accuracy -1`，不抽样，未启用预热，每个进程使用单独目录写入 tmp_log.txt。上游控制台的 Iter 从 1 开始，日志 iteration 从 0 开始。日志中的 exploitibility 为 NashConv 的一半占起始底池的百分数。独立复算以双方策略的最佳回应增益之和为准。

## 更新方程

每轮先更新后位，再用后位更新后的策略更新前位。设行动者为 i，信息集为 I，t 从 1 开始。

- 保留 1.3 发牌修复。每一对具体合法私牌的转牌概率为 1/45，河牌为 1/44。训练和最佳回应使用同一分母。
- 每次遍历同时传递两个向量。对手向量包含对手范围权重、对手此前行动概率和机会发牌概率，用于计算反事实行动收益。本人向量在根处为 1，仅在本人行动时按当前策略相乘。出现阻断本人的公共牌时，对应手牌的本人向量置零。对手与本人手牌数量可不同。
- 对每个公共发牌、历史、手牌和行动，按本次更新前的策略累加 `S(I,a) += t × reach_i(I) × π_i(I,a)`。导出时对同一信息集的 S 归一化。平均策略分子、归一化分母使用双精度。本人实现权重为零时仍要计算反事实遗憾。对累计分子全部为零的信息集，程序填入均匀分布以保持导出格式。不可达的填充行不得用于判分。
- 遗憾按 `R(I,a) = max(0, R(I,a) + Q_cf(I,a) − V_cf(I))` 更新。下一次行动概率与 R 成正比，全部为零时均分。遗憾、行动概率和递归收益沿用上游单精度结构。原先的正负折扣、历史折扣、更新后平均均已移除。

## 验证范围

verify_cfrplus.py 只需 Python 3，无需安装依赖。脚本独立枚举 Q♥ 8♠ 6♠ 2♣ 7♥ 河牌，后位 A♠Q♠、J♠T♠、A♦K♦，前位 K♦Q♦、8♦8♣。五组合法私牌配对，一组 K♦ 阻断。行动树包含两个下注尺度、加注与再加注。第 1、2、5、13 轮各检查 14 条路径上共 95 项概率。双精度独立递归相对原生单精度求解的最大绝对差应小于 0.00001。第一轮检查更新前平均，后续轮检查本人行动到达率与遗憾累积。这里的容差只用于短程实现回归，不是用户训练题的全局收敛标准。

完整翻牌和转牌预设分别使用 401 轮和 2,001 轮。两者起始底池均为 120，后手分别为 150 和 300。对原始平均策略独立复核，再将实际在网页使用的 16 位累积分布策略按原树复算。压缩会使概率及 NashConv 略有改变，原始导出误差与网页压缩后误差应分开报告。

```sh
python -m pip install numpy treys==0.1.8 open_spiel==2.0.2
python pocket_tree.py flop flop14.json --solver ts14/console_solver --threads 2
python pocket_tree.py turn turn14.json --solver ts14/console_solver --threads 2
python check_profile.py flop14.json turn14.json
```

固定迭代轮数不保证每个信息集已经收敛。尤其在很少发生的分支，单一行动频率可能对运算顺序敏感。对这些节点应同时检查局部行动收益、到达概率、跨轮次变化与另一求解器的偏差。
