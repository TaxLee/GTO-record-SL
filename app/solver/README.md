# Pocket 1.5 ｜ 到达权重与局部收敛

[算例、判据和复算指引](position15/README.md) 包含完整范围翻牌、指定组合三街及对照实验。[原树加深至 3,200 轮](deep15/README.md) 保留 1.4 的等权范围。

# Pocket 1.4 ｜ 多街求解与交叉验证

解压后保持目录结构。以下命令从 solver 目录运行。建议使用 Linux 和 Python 3.12。工具只用于双人无抽水、给定具体底牌与离散行动的模型。原程序、牌力字典和 Python 依赖单独安装。补丁沿用上游 AGPL v3，见 TexasSolver-AGPL-3.0.txt。

## 四个扩大范围的实验

| 起点 | 双方各自组合数 | 合法私牌配对 | 起始池 / 后手 | 检查点 |
|---|---:|---:|---:|---|
| Q♥ 8♠ 6♠ | 6 | 30 | 120 / 180 | 40、120、400 |
| K♦ 9♠ 5♠ 2♥ | 14 | 169 | 80 / 120 | 50、200、800 |
| A♣ 8♦ 3♠ 6♥ K♦ | 32 | 916 | 120 / 180 | 50、200、800、3200 |
| J♠ T♠ 4♦ 7♥ 2♠ | 36 | 1105 | 100 / 200 | 50、200、800、3200 |

四组是独立场景，不能把后一组视为前一组行动的自然后验。先剔除冲突手牌，然后让所有合法配对等权。行动后按对应策略更新范围。三街例每组私牌枚举 45 × 44 条有序转河发牌。完整三街指从翻牌起处理每个合法发牌和预设行动。底牌范围与尺度仍经过简化。

### 训练和复查

1. 线性 CFR+ 见 [CFRPLUS.md](CFRPLUS.md)。在新的原始 console 02c8021 上只应用 pocket-dcfr.patch 得到 1.3 基准。不同版本使用独立工作目录。
2. 在另一份已应用 pocket-cfrplus.patch 的源码上再应用 pocket-dcfr-reach.patch 得到 DCFR。二次加权 CFR+ 仅作控制实验，在单独的线性版本上改用 quadratic-control.patch。三种 1.4 更新及 380 项短程概率校验见 [VARIANTS.md](VARIANTS.md)。
3. 扩展场景见 [wide/README.md](wide/README.md)。比较同一轮数的线性 CFR+ 和二次加权 DCFR，用独立全树评估得到的末轮 NashConv 较小者作为整组训练策略，相等时用线性版本。不能拼接不同算法各自表现好的节点。四组均选到 DCFR，保留线性结果及对照文件。OpenSpiel 单独训练，用同一博弈评估，三街等价分支按发牌数加权并还原到全树。
4. 各组检查点、起始底牌、收录节点、对手后验、各行动频率与收益在 ../src/evData.json。重新生成候选后，回到包根目录执行下方命令，可与原样本对比。使用 Node.js 24，工具包仅需安装 tsx 作为 TypeScript 运行器。独立核对河牌的测试会根据七张牌力重算跟注和过牌摊牌的收益。

```sh
npm install --no-save tsx@4
node --import tsx tools/selectSpots.ts solver/wide/train-best.json regenerated.json
node --import tsx --test src/evPractice.test.ts
```

### 判分规则

全局误差指两人分别单方面改为最佳回应的收益增量之和（NashConv）除以起始底池。行动收益从作出当前决策前算起，仅扣除之后的投入。弃牌为零。根 EV 包括对起始池的分配，双方之和为该池。采用中心化收益的检查脚本需加半个起始池才能与页面根 EV 对照。

- 至少三个有效检查点。两引擎末轮全局误差均不超过 0.10%。两引擎末两个检查点的该手牌、发牌与行动联合到达概率均不低于 0.001%。
- 对末两期变化和末轮跨引擎差异，均要求动作频率总变差不超过 3 个百分点、单个动作 EV 最大差不超过当前池的 1%。总变差是各行动概率差的绝对值之和的一半。
- 任一动作在两引擎下分处容差两侧，或已有的线性规划行动界限被违反超过 3 个百分点，则该节点仅供观察。观察题不进入均分和重练。未通过数据完整性检查的节点不提供练习。
- 损失等于最高行动 EV 减所选行动 EV。主解损失不超过当前池的 0.5% 时得 100 分，超过部分每个百分点扣 4 分，扣至 0 分。保留一位小数，超出容差最高 99.9。阈值是教学取舍，无法保证局部均衡，也不评价长期混合比例。
- 完整题库的选择会兼顾牌面、街次、动作类型、手牌、路径和决策难度。入选比例不代表真实牌局中各场景的分布。自定义实验只有单引擎数据，不能计入上述分数。

## 原始双组合预设

## 先看一个例子

在 Pocket 的「复盘 → 多街实验室」选择「翻牌起算」。在 Q♥ 8♠ 6♠ 上，先猜 K♦Q♦ 的过牌频率，再点「对照策略」。沿过牌、过牌继续，选 2♣，比较各组合权重，再选择下一步。切换到「转牌起算」会重设范围与后手。

- 起始底池 120。前位 K♦Q♦、8♦8♣，后位 A♠Q♠、J♠T♠。四组合法配对等权。每街第一轮下注可选底池的 1/3 或 3/4。加注先补齐，再加补齐后底池的 40% 或 80%，累计最多三次加注。金额取整，超过有效后手则全下。双人，无抽水。
- 翻牌例双方后手 150，调整版运行 401 轮。每组底牌有 45 × 44 种有序发牌。转牌例从 Q♥ 8♠ 6♠ 2♣ 独立开始，双方后手 300，运行 2,001 轮。每组底牌有 44 种河牌。
- 所有合法发牌均被枚举。每个例子只含指定的底牌组合和行动尺度。罕见或不可达的分支无法单靠全局误差保证其局部频率可信。

## 导出、计算并读回

1. 在「自定义」中指定 3 至 5 张公共牌、正整数底池与有效后手、双方范围、下注和加注尺度、迭代数。按翻牌、转牌、河牌起算，每人分别支持 1 至 8、16、48 组带花色的组合，逗号分隔。单一确定组合会显著减少隐藏信息。
2. 若使用手机，点「本机求解多街 CFR+」。程序在工作线程运行，过大的任务会被拒绝。若使用桌面端，按 [CFRPLUS.md](CFRPLUS.md) 构建线性版本，导出 job.json。在 solver 目录运行下方命令。
3. 回到原参数，点「导入策略」载入 tree.json。程序会检查请求、行动和频率，独立重算双方最佳回应。请保留相同的组合顺序和迭代数。手机端单文件上限 24 MB。算力与内存限制也适用于导入验证。保存到本机的策略与账本分开，换设备前请另行导出。

```sh
python pocket_tree.py job.json tree.json --solver ts14/console_solver
python pocket_tree.py turn turn-compact.json --solver ts14/console_solver
python pocket_tree.py flop flop-compact.json --solver ts14/console_solver --threads 3
```

三条命令分别处理自定义、内置转牌、内置翻牌。未把字典放在默认位置时增加 `--resources /path/to/resources`。适配器仅需 Python 3.10 以上的标准库。默认两个线程。计算时间和原始输出大小会随范围、发牌数和可选动作迅速增加。河牌单尺度的专门接口是另一种文件格式，详见 [RIVER.md](RIVER.md)。

## 如何复核

在独立虚拟环境中安装依赖。以下命令先复核随包提供的两份压缩策略，无需编译求解器。

```sh
python -m pip install numpy treys==0.1.8 open_spiel==2.0.2
python check_profile.py ../public/flop.json ../public/turn.json
python -m unittest -v test_texas.py
```

check_profile.py 使用 Treys 判牌，按隐藏对手手牌的到达权重求和后，再在信息集内取最佳行动。1.4 的压缩结果见 profile-audit-14.json，旧文件 profile-audit.json 为 1.3 存档。网页的 16 位压缩策略与原始策略数值有小幅差别。

| 场景 | 1.3 | 1.4 线性 CFR+ | OpenSpiel 自求 |
|---|---:|---:|---:|
| 两组手牌，翻牌起 401 轮 | 0.139627% | 0.063828% | 0.058988% |
| 两组手牌，转牌起 2001 轮 | 0.072530% | 0.023138% | 0.021005% |

表中均为未压缩策略的 NashConv / 起始池。完整翻牌对照、原生最佳回应、LP 反例和轨迹见 [flop_check/README.md](flop_check/README.md) 和 flop-regression-14.json。转牌原生复查使用上游原版和 1.4 线性版，见 ../src/turnCheck14.json。旧版的 OpenSpiel 1500 轮结果另见 ../src/turnCheck.json。

```sh
mkdir -p raw-stock raw14
(cd raw-stock && ../ts-stock/console_solver -i ../turn.txt -r ../ts-stock/resources)
(cd raw14 && ../ts14/console_solver -i ../turn.txt -r ../ts14/resources)
python check_turn.py raw-stock/result.json raw14/result.json --steps 2001
```

河牌单尺度实验与上述四组训练树不同，见 [RIVER.md](RIVER.md)。不会自动上传账本或训练记录。
