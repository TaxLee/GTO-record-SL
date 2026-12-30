# Pocket 1.7 的原生 OpenSpiel 复核

分别核验小范围的逐轮策略，以及完整范围的行动收益。两者的验证对象不同。环境为 Linux、Python 3.12、OpenSpiel 2.0.2、NumPy 2.3.5、treys 0.1.8、eval7 0.1.11 和 g++。不要使用 python -O，检查依赖断言。运行前复制数据，避免覆盖已交付的结果。

## 完整范围，固定续局后的独立收益检查

保留 100 BB 或 200 BB 的完整翻前路径权重和原翻牌菜单。先固定某一份三街平均策略中的转牌和河牌动作，再在原生 OpenSpiel 中核验翻牌。两份策略分别冻结自己的后续行动。此验证对收益计算有约束，不能证明整个三街策略已收敛。

1. wagers.py 独立按本次投入建树，检查每个公开路径和支付。每一组合法底牌按双方原始范围权重之积归一化，不合并成等概率手牌。
2. freeze.py 和 panel.cpp 在 675 个有序转河代表上，逐底牌对从叶子反推给定后续策略的条件期望，保留所有行动。还原每一张物理公共牌时对双方私牌实施相同置换，并校验转牌策略在稳定子下相同。完整牌面从 49 × 48 个候选有序发牌中排除底牌阻断，每一对合法私牌均有 45 × 44 个合法转河。Treys 使用另一套牌力评价函数抽查若干底牌对，逐终局向前累计每个动作的到达权重，核对全部 1,980 个发牌下后续期望和概率守恒。
3. frozen.py 把上述私牌对收益矩阵放在翻牌 EFG 的末端。只有在翻牌策略满足花色对称、每一手牌对每个对手等价类的先验总质量和加权收益满足对称时，才允许合并非黑桃花色。audit.py 先独立对矩阵逐手计算，再用 pyspiel.expected_returns 和 pyspiel.nash_conv 复核翻牌起点价值和翻牌偏离收益。每一项行动价值从该行动的原生后继状态开始求期望，按原生机会概率和对手此前策略重建信息集。调用原生偏离时只能改变翻牌动作，三街 NashConv 应大于或等于此处的翻牌 NashConv。
4. compare_rows.py 逐项对照全三街独立评价程序输出的翻牌到达率、各动作概率与 EV，核验零和博弈上下界和偏离收益。相同策略的两种计算最大绝对差需低于 10⁻⁷ 筹码。该数值容差不适用于两种不同算法之间的策略差异。

已有本目录及某份计算结果中的 inputs.npz、case.json、cut.json、flop.npz、flop.json 时，从本目录运行以下命令即可重建原生 EFG 并核对已存翻牌数值。将环境变量设为具体结果文件夹的绝对路径。

```bash
export POCKET_CASE=/path/to/results/100/os400
python audit.py
python compare_rows.py
```

若从完整求解检查点重算，需先生成同一路径下的 case.json、map.npz、meta.json、策略文件和 evaluate17 对应的 .txt、.rows。命令中的深度和轮数按实际文件名替换。可选第三个参数为评价文件公共路径前缀。

```bash
bash check.sh /path/to/run17/100/os400.bin /path/to/results/100/os400
bash check.sh /path/to/run17/200/ts400.bin /path/to/results/200/ts400
```

cut.json 给出本次策略文件的摘要、独立抽查误差以及所有翻牌结束后存在转牌动作的公开路径。summary.json 记录原生 EFG 节点数、矩阵和原生结果。agreement.json 给出对全树评价结果的误差分解及逐路径最大误差。

## 小范围逐轮回归及限制

small100.json 和 small200.json 分别使用 3 × 4 组具体手牌，其中 6 对私牌互不冲突。原先验、加注尺寸与筹码上限保持不变。pyspiel.CFRPlusSolver 对合法私牌和终局支付均相同的后继信号作等价合并。每个检查点还原至完整物理牌序，逐个比较合法的行动概率。若测试策略不再满足原生 EFG 的公牌等价条件，其收益和完整三街最佳回应由未合并数组另算，记录为 unmerged audit。

|深度|每次核对行动数|通过 10⁻⁹ 一致性检验的已存轮次|第 100 轮原生 IP EV|第 100 轮公共树 IP EV|
|---|---:|---|---:|---:|
|100 BB|1,889,712|1、2、4|8.675276|8.593442|
|200 BB|3,478,783|1、2|11.092385|11.084945|

其他后期检查点有分歧。以 100 BB 例为例，BB 的 K♠4♠ 在翻转均过牌、5♠ 转牌与 A♥ 河牌时，只能遇到 J♠T♠。第 5 轮的两项反事实值相差约 3.55 × 10⁻¹⁵，正遗憾从零附近归一化可放大这个误差。第 6 轮此分支的平均策略开始与原生结果分离。trace100.txt 为该例的短程追踪。该记录指出一个已复现的分歧机制，未证明所有差异均由该机制导致。小树的不同结果不作为完整范围题目的直接答案，不据此声称逐轮等同。

小树复算需要 solver/position15 的 weighted_efg.py、weighted_score.py、sample.py、make_ranges.py，solver/wide 的 layout.py、scenarios.json，以及 solver/full16/spiel 的 expand16.py。先用本版的 prepare17.py 和公共树 CFR+ 程序生成 small100、small200 检查点，再从本目录执行下列命令。

```bash
python small.py /path/to/run17/small100 checked100.json 1 2 4 10 20 50 100
python small.py /path/to/run17/small200 checked200.json 1 2 4 10 20 50 100
```
