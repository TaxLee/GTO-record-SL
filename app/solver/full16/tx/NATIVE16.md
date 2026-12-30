# Pocket 1.6 ｜ F40 三街 TexasSolver 数值重放与原生校验

本目录可以放在 `solver/` 下的任意子目录，以下命令从本目录执行。核心程序和补丁遵循 TexasSolver 上游的 AGPL-3.0，许可证见 `solver/TexasSolver-AGPL-3.0.txt`。本次变更日期为 2026-12-29。源码和原始牌力字典由使用者从上游取得。

## 模型

从 `solver/position15/cases.json` 取 U40 的全部手牌及权重，按文件顺序保留 IP 138 组和 OOP 272 组。Q♠ 8♠ 6♠，底池 90、有效后手 116，4 筹码为 1 BB。翻牌可首注 ⅓ 池、⅔ 池，加注 60%。转牌首注 ⅔ 池、河牌首注满池，两街加注满池，允许领先下注。加注先补跟再按补跟后底池计，筹码取整和全下上限与 `solver/wide/layout.py` 相同。权重沿用教学假设。该模型保留全部后续决策，与 U40 的转河固定过牌模型分别计量。

|街|不区分公共牌的行动路径数|合法信息集数|合法行动概率数|
|---|---:|---:|---:|
|翻牌|10|2,050|5,330|
|转牌|22|211,970|443,210|
|河牌|30|13,296,300|27,479,020|
|合计|62|13,510,320|27,927,560|

起始合法底牌配对 32,452，各配对有 45 × 44 种合法的有序转河。因为单张牌在 IP、OOP 底牌中最多分别出现 18、26 次，任意四张额外已知牌最多排除 72、104 手，双方任一合法持牌始终有相容对手。双方的对手权重需随行动、机会发牌和阻断更新。计算不采样，不合并花色。仅共享终局牌力相同的两个有序发牌的牌力值，策略和遗憾仍逐个有序发牌维护。

## 数值定义和核对范围

`replay16.cpp` 按 TexasSolver console 02c8021 加 Pocket 1.5 补丁后 DCFR 的求值与更新顺序专门实现这棵树。每轮先更新 IP，再更新 OOP。先把更新前策略按 t² 和该玩家先前行动到达率的乘积加入双精度累加器。对手权重和机会概率已进入反事实价值。当前遗憾加上本轮行动价值与节点价值之差后，正数乘 t^1.5 / (1 + t^1.5)，非正数乘 0.5。按正遗憾归一化，正遗憾总和为零时用均匀策略。保留单精度遗憾、发牌归并次序和同牌力时的排序次序。摊牌按牌力顺序扫描双方手牌，扣除与本方持牌冲突的权重，弃牌分支对相同两张底牌做重复扣除修正。

原生校验在完整 138 × 272 范围、完整三街菜单上执行。`pocket-native-snapshot.patch` 仅替换检查点的导出方法，直接读取原生 `getAverageStrategy()`，避免 JSON 舍入。第 1、2、4 轮各对比 62 条路径的行动人、街数、底牌数、行动名称与次序，以及全部 27,927,560 个合法单精度概率。三个检查点最大绝对差均为 0。另用交付源码单线程重放相同三轮，原始检查点与三线程解逐字节相同。证据在 `evidence/check*.json`、`evidence/native4.bin.txt`、`evidence/cmd.txt` 与 `evidence/native-excerpt.txt`。控制台的 exploitability 数字采用上游口径，不直接等同于两方最佳应对增益之和。长程结果由重放程序生成，短程逐项相符不能证明长程也逐位相同，更不能证明某个决策已收敛。

## 复算

参考环境为 Debian 13、GCC 14.2.0、Python 3.12、NumPy 2.3.5、treys 0.1.8、eval7 0.1.11。编译使用 x86-64、libstdc++、OpenMP，保留浮点求值次序，未开启 fast-math。建议至少 3 GiB 可用内存和 5 GiB 空间。每个原始检查点约 133 MiB，每个未压缩 NPZ 约 266 MiB。

```sh
python -m pip install numpy==2.3.5 treys==0.1.8 eval7==0.1.11
git clone --branch console https://github.com/bupticybee/TexasSolver.git ts16
git -C ts16 checkout 02c8021ee1307c18aa1e76b772c6ae1451601bc6
OMP_NUM_THREADS=3 bash rebuild16.sh ts16 50 100 200 400
python digest16.py --check 50 100 200 400
```

传给 `rebuild16.sh` 的目录必须是尚未打补丁、未编译的源码。脚本按顺序应用 `pocket-cfrplus.patch`、`pocket-dcfr-reach.patch`、`position15/pocket-weighted-flop.patch` 和本目录的导出补丁。明确取消 `POCKET_RUNOUT`，保持转河发牌与后续行动。检查点依次递增，均应大于 4，按需在 400 后追加 800、1600。脚本只生成本地文件。若已完成原生校验并保留编译产物，可单独重跑下列部分。

```sh
python setup16.py
python prep16.py
g++ -O3 -march=native -mprefer-vector-width=512 -ffp-contract=off -std=c++17 -fopenmp replay16.cpp -o replay16
OMP_NUM_THREADS=3 OMP_WAIT_POLICY=PASSIVE ./replay16 cache/input.bin cache/step 1 2 4 50 100 200 400
python export16.py --compare 1 2 4 --export 50 100 200 400
```

`cache/stepN.bin` 使用小端 float32，先按 `cache/menu.json` 的行动路径排序，再按公共牌索引、本方手牌、行动三维排列。内部保留了无效格，原生对照仅检查合法格。`out/dcfr_N.npz` 以路径为键，形状为 (52^d, 本方手牌数, 行动数)，d 为已发转河牌数。牌序从 A 到 2，每个点数依次为黑桃、红桃、梅花、方块。河牌索引为转牌编号乘 52 加河牌编号。非法格置零，其余格转换为 float64 并按行归一化，便于独立复算收益。可用 `--compressed` 压缩。

`digest16.py` 对原始文件计算 SHA-256，对 NPZ 按菜单次序拼接键下小端 float64 数组的 C 顺序字节再计算 SHA-256，兼容压缩与未压缩存档。不同编译器、排序实现及浮点优化可能改变结果。若复算摘要不同，先查短程逐项对照和输入摘要，不能忽略差异直接采用现成结论。
