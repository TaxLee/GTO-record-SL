# 同一棵三街树的局部收敛复核

沿用 Pocket 1.4 的 flopQ。Q♥ 8♠ 6♠，初始池 120、每人剩 180、每街可下注半池或加注至全下，合法私牌配对 30 组等权，各枚举 45 × 44 个转河顺序。双方各 6 组具体手牌，不使用新版位置权重。保持原树是为了单独识别迭代次数的影响。所有数字只适用于这棵树。

## 训练准入和历史对照

admission15.json、strict15.csv 与 train15.json 的 status、reviewed 字段按 1.5 实际准入规则计算。每个节点同时检查最近三个时点，要求两引擎所有相邻时点的 TV 不超过 3 个百分点，最大行动 EV 变化不超过当前池的 1%，最大行动损失变化不超过当前池的 0.5%。末期跨引擎差异受同样限值约束。两引擎三期的 6 个快照对每个动作是否处于 0.5% 计分容差内必须完全一致。每个快照最低到达率为 0.001%，两引擎末期的全局误差上限均为 0.10%。首次有三个长程检查点为 1600 轮，最终筛查采用 800、1600、3200 轮。

为了比较单独延长迭代的效果，nodes15.csv、screen15.json、lines15.csv 和 actions15.csv 中带 legacy 的字段保留较宽松的 1.4 规则。这些结果不决定 1.5 是否计分。

## 文件与指标

- train15.json 包含全部 36 个翻牌决策，按 400、800、1600、3200 轮记录。p 为行动频率，q 为从本节点开始的行动期望净收益，reach 含底牌、发牌和历史行动。post 为终轮 DCFR 对方条件范围。baseline14 保留旧版本的对照。
- nodes15.csv 逐手报告各次检查时的可信度。tv、dq 分别为两引擎跨相邻检查点频率总变差、最大行动收益差占当前底池的比例，取两引擎的较大值。crossTV、crossDQ 比较同轮两套策略。gap 为两者较大的 NashConv 占起始底池的比例，reach 为两引擎最近两次检查点的最低到达概率。数值均按小数保存。
- screen15.json 按 1.4 规则统计全体 36 个候选的检查结果。最低到达率 0.001%，全局误差上限 0.10%，跨期和跨求解器的 TV 上限 3 个百分点，行动 EV 最大偏差上限为当前池的 1%。任一行动在两引擎下对 0.5% 容差判断不一致，同样不计分。400 轮的前一期沿用 120 轮。
- out 内的 NPZ 为两套长程平均策略。训练时没有私牌或后续公共牌抽样。后续两街只保留整街差异统计，各节点按两策略自对局到达概率的较小者加权。不同策略诱导不同对手后验，故行动收益与混合节点收益可以存在差异。
- out/os-checks.json 与 out/dcfr-checks.json 记录各自回归、全局误差与根收益。未合并树含 289,368 个信息集。所有策略先还原至完整信息集，再计算最佳回应。固定同一信息集的行动必须先对隐藏对手手牌的收益加权汇总，之后才取最大值。

## 运行

需要同一 solver 目录下的 wide，含 1.4 的 layout.py、score.py、solve_os.py、export.py、scenarios.json、metrics.json 和 out/flopQ 内的原生 40、120、400 轮 DCFR 与 OpenSpiel 策略。若单独提供复算包，先将 1.4 的 wide 放在 deep15 的同级目录。建议使用 Linux x86-64、Python 3.12。以下命令在 deep15 中执行。

```sh
export PYTHONPATH=../wide
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
python -m pip install -r ../wide/requirements.txt
python verify15.py
```

下面的命令从头重算。程序只针对上述固定树，不能用于任意范围。新快照写入 rebuilt，参考结果保留。Python 的断言应用默认启用，禁止使用 -O。

```sh
mkdir -p cache rebuilt
g++ -O3 -std=c++17 -ffp-contract=off dense15.cpp -o dense15
python extract15.py
./dense15 cache/game.bin cache/os 40 120 400 800 1600 2400 2800 3200
python check15.py --out rebuilt
g++ -O3 -march=native -std=c++17 -ffp-contract=off replay_dcfr.cpp -o replay_dcfr
python prep_dcfr.py
./replay_dcfr cache/ts.bin cache/dcfr 40 120 400 800 1600 3200
python compare_dcfr.py --out rebuilt
python build15.py --tsdir rebuilt --osdir rebuilt --dest rebuilt
```

## 实现边界

OpenSpiel 端从 pyspiel.load_efg_game 创建的游戏逐节点读出真实的行动顺序、机会概率、信息集与终局收益。分支合并方式沿用 1.4 的等价公共牌分组。只将不再有玩家决策的纯机会后缀预先求值。C++ 数组循环实施与 OpenSpiel 2.0.2 交替 CFR+ 相同的递推，包括同一信息集上按原遍历次序累积正负遗憾、更新后截零，以及线性加权平均。终轮平均策略重新交给 pyspiel.expected_returns 和 pyspiel.nash_conv 复核，并与未合并树独立递归对照。

TexasSolver 端采用 Pocket 1.4 调整版 DCFR 的固定树数值重放。按原牌序、阻断和牌力排序计算收益。Treys 独立提供牌力顺序。以单精度累计遗憾，正值折扣为 t^1.5 / (t^1.5 + 1)，非正值折扣为 0.5。更新策略之前按 t² 与自身到达率乘积用双精度累计，导出时先转单精度再按行归一化。每轮先更新 IP，再更新 OOP。保留全部合法发牌。

这两条长程轨迹由专门的加速程序计算。使用 1.4 原生 40、120、400 轮参考策略对照每一项合法行动概率，每轮每个引擎共 605,256 项。观察到的回归一致性只适用于这些已比较的检查点和配置。不同编译器、浮点收缩或求和顺序可能改变长程轨迹，不能据此断言整个局部策略唯一。

## 行动明细

执行 python detail15.py 可从 train15.json 和 nodes15.csv 重建下列两张表。

- actions15.csv 每一行对应一个动作。dP_pp 为 DCFR 频率减 OpenSpiel 频率，单位为百分点。dQ 为相同方向的行动 EV 之差，单位为筹码。Loss 是该策略下最高行动 EV 减当前动作 EV。finalLevel 只在最后一个检查点列出 1.5 的结论。观察题保留数值，但不可作为判分依据。
- lines15.csv 按翻牌行动历史汇总 6 手在旧规则下的检查结果。表中的 tsReach 和 osReach 分别为该历史所有行动手牌无条件到达率之和，crossTV_pp 按每手到达率较小者加权，单位为百分点，maxTimeQ_pct 和 maxCrossQ_pct 是 6 手中最大的跨期和跨求解器行动 EV 变化占当前池的百分比。root 为首动，x 为过牌，b60 为下注 60，r180 为本次投入 180 全下。

