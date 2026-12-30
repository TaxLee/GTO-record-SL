# Pocket 1.5 的原生 TexasSolver 求解

本目录使用 TexasSolver console 的 02c8021 版本及其上游牌力字典。源代码与字典需单独取得。本补丁沿用 AGPL-3.0。变更日期为 2026 年 12 月 29 日。以下相对路径假定当前工作目录为 solver/position15，上一层为 solver。建议在输出目录副本运行，以保留原始快照。

## 构建

```sh
git clone --branch console https://github.com/bupticybee/TexasSolver.git ts15
git -C ts15 checkout 02c8021ee1307c18aa1e76b772c6ae1451601bc6
git -C ts15 apply ../../pocket-cfrplus.patch
git -C ts15 apply ../../pocket-dcfr-reach.patch
git -C ts15 apply ../pocket-weighted-flop.patch
make -C ts15 -f ../../texas_console.mk -j2
python test_weighted.py --solver ts15/console_solver
python run_native.py --solver ts15/console_solver --cases cases.json --out native-out
```

测试环境为 Linux x86_64、GCC、Python 3.12、NumPy、Treys 0.1.8。运行程序时请为每个任务设置独立工作目录。驱动脚本为每个算例创建相应目录。用 `--keys U40` 可以单独计算一组，原生输出目录中同时保留未压缩的 stepN.json 和重排成统一接口的 dcfr_N.npz。每次重新求解将替换对应的旧输出。

## 范围和发牌

1. 传入的范围使用 `AsAh:0.1` 形式的具体底牌和权重。过滤公共牌阻断后仅保留正权重组合。修正上游无提示剔除不超过 0.005 的正权重组合的处理。默认不启用花色同构。
2. 对手此前选择的行动概率乘其初始范围权重，进入反事实更新。策略累计仍沿用 v1.4 DCFR 的轮次平方乘本人此前行动概率。初始本手权重是同一信息集内的正常数，在平均策略归一化时消去。对每个合法配对，根概率正比于两个权重相乘，统一在剔除冲突配对后归一化。
3. 仅在显式设置环境变量 POCKET_RUNOUT 时，启用翻牌结束后强制过牌或全下的精确计算。先检查所有发牌节点之后均只存在过牌、发牌和摊牌，如有真实选择则拒绝运行。四组案例的翻牌可过牌、下注、跟注、加注或弃牌，之后双方不能再下注。该限制影响翻牌均衡，不应把其结果作为开放三街模型的答案。
4. 取每一张合法转河无序组合，复用 TexasSolver 的牌力排序。逐对底牌排除冲突并累计胜负。每个合法配对必须有 C(45, 2) = 990 种结果，有序发牌下每种结果出现两次。令 W、T、L 分别为胜、和、负计数。文件 win_twice.csv 记录 2W+T，冲突项记作 −1。矩阵 eq.npy 的行对应 IP，列对应 OOP，合法项为 (2W+T) / 1980，冲突项仍为 −1。两种记录均沿用 cases.json 的具体手牌顺序。
5. 摊牌的中心化收益为该分支底池的一半乘 (W−L)/990。训练与最佳回应使用相同矩阵，原生训练保留单精度遗憾，矩阵乘积用双精度累计后转回单精度。控制台的 Total exploitability 为双方增益之和除以两倍初始池再乘 100。正式比较从未压缩的平均策略重新评估，不用控制台打印的有限精度数值。

## 检查点与独立验证

POCKET_SNAPSHOTS 为用空格分隔的正整数轮次。每次完成两位玩家的交替更新后写入快照。POCKET_DEPTH=1 只导出翻牌菜单。设为 3 可用于完整三街回归，此时必须取消 POCKET_RUNOUT。完整三街仍执行原有逐张发牌递归。

每个 npz 的键为 t 加已选行动从零开始的下标。数组维度为 1 × 本方具体手牌数 × 当前合法行动数，行动顺序见 menus.json。下注和加注金额是本次新增投入，包含加注时先补齐的部分。脚本会核对双方面对的全部底牌、行动次序、筹码及概率和，并对每一行做末位浮点归一化。

test_weighted.py 使用另一组三对二的非均匀样本，其中一手权重为 0.003，且一组底牌存在阻断。逐对用 Treys 重新枚举 990 种结果，对照原生矩阵。再由双精度 Python 递归独立计算后位先更新的策略轨迹，在第 1、2、5、13 轮逐项比较。见 weighted-smoke.json。该测试核对迭代实现，训练题的收敛性还须另行核对。

## 复核旧例与配对控制例

若要生成配对的 M40C 例，将 run_control.py 与 sample.py 放到 position15 同一目录，执行 `python run_control.py --solver ts15/console_solver --out native-out`。M40C 与 M40 使用相同的翻牌、位置范围、权重、后手和翻牌菜单。M40C 不允许后续下注，M40 保留后续决策。两者回答的问题不同，需要整棵树重新求解。

旧例为 1.4 中的 Q♥ 8♠ 6♠，6×6 具体底牌组合，初始底池 120，有效后手 180，采用等权完整三街树。若同时提供 native-legacy.txt、legacy_decode.py 和 compare_legacy.py，可按下列步骤复核早期两次完整树结果。native-legacy.txt 仅将原长程训练的上限截成 800 以节省复算时间，不改此前的更新或导出轨迹。

```sh
mkdir -p legacy
(cd legacy && env -u POCKET_RUNOUT POCKET_DEPTH=3 POCKET_SNAPSHOTS="400 800" ../ts15/console_solver -r ../ts15/resources -i ../native-legacy.txt)
PYTHONPATH=../wide python legacy_decode.py 400 800
PYTHONPATH=../wide python compare_legacy.py --native legacy/dcfr_400.npz --reference ../wide/out/flopQ/dcfr_400.npz
PYTHONPATH=../wide python compare_legacy.py --native legacy/dcfr_800.npz --reference ../deep15/out/dcfr_800.npz
```

如果使用原生检查点验证加速重放，请将 compare_legacy.py 的 `--reference` 指向对应同轮的重放 NPZ。两套求解器使用相同的、未合并的合法底牌与公共牌掩码，在每一信息集上对概率归一化后比较全部 605,256 项。
