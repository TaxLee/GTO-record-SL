# 原 2×2 预设的策略对照

legacy-variants.json 使用三组单次下注河牌、原转河和原三街题。各组比较使用相同的迭代次数与行动菜单。linear_pct 为正式线性 CFR+ 的 NashConv 占底池百分比，dcfr_pct 为二次时间权重 DCFR 的同项指标，open_pct 为 OpenSpiel CFR+ 的自对局指标。两套 TexasSolver 候选按原始导出归一后重新评分。lower_nash 字段仅比较两套 TexasSolver 候选，绝对差小于 1e−12 个百分点显示 tie。它是对照结果，不指定站点当前使用的策略。

legacy-consistency.json 将三个 C++ 变体的 401 轮原生三街导出逐项对照此前三街验证包中的独立重放。比较的是相同信息集按行动概率和归一化后的数值，共 932,328 项。aq_call 是翻牌前位直接下注 90 时，后位持 A♠Q♠ 的跟注概率。三种方式在这个节点上的跟注概率均显著低于此前 LP 给出的约 75.32%。该结果不应用于精确频率判分。

要复现前者，可分别用两套原生程序运行 river fixtures 和完整转牌、翻牌命令。河牌参考 pocket_texas.py 的 `--fixtures` 和 `--audit`。转牌在 check_turn.py 中输入两份原始导出并设置 `--steps 2001`，输出键 upstream 和 adjusted 按输入文件次序解释。翻牌在 flop_check/verify.py 中提供两份 raw dump，以相同策略树评估两方单独改用最佳回应的增益。使用 flop_check/game.py 的未合并模式求解 401 轮完整树，对照 OpenSpiel 自对局。

要复现后者，在此前数据包的 audit-ts 目录独立副本中，线性版直接取 CFRplus32_401_4.npz。对于两套二次版本，先将 dcfr_replay.cpp 中的 `w[3][a][h]+=t*double(old[a][h])*preReach[h];` 改为 `w[3][a][h]+=t*double(t)*double(old[a][h])*preReach[h];`。仍使用 `g++ -std=c++17 -O3 -ffp-contract=off`。二次 CFR+ 添加 `-DCFR_PLUS`，二次 DCFR 不添加该选项。分别执行 401 轮。用 verify.py 的 decode 函数读取 mode 4，并根据前次验证包 TREE、constants 的合法牌面掩码，仅比较合法底牌、公共牌和行动。该独立重放只适用于原 2×2 固定翻牌。
