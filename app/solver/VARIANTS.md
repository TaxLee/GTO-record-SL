# Pocket 1.4 训练轨迹对照

验证使用同一套精确组合、整数行动金额和预更新策略。每位玩家独立维护本方此前所有行动概率之积。训练和最佳回应均采用固定双方具体私牌后的发牌概率。

| 对照名称 | 遗憾递推 | 平均策略分子权重 | 构建 |
|---|---|---|---|
| linear | CFR+ | t × 本人到达率 | 在原始 console 02c8021 源码上应用 pocket-cfrplus.patch |
| quadratic | CFR+ | t² × 本人到达率 | 在 linear 源码副本上再应用 quadratic-control.patch |
| dcfr | DCFR | t² × 本人到达率 | 在另一份 linear 源码副本上再应用 pocket-dcfr-reach.patch |

t 从 1 开始，每轮先更新后位，再更新前位。后两个补丁分别针对 linear 源码，彼此互斥。三者的平均分子及归一化均用双精度，训练用单精度收益和遗憾。构建时为每个方案保留单独源码与可执行程序。每个版本沿用相同的 texas_console.mk、完整牌力字典和 AGPL-3.0 许可证。

CFR+ 将累计遗憾与本次反事实行动收益差之和截在零以上。DCFR 将两者相加后，正值乘以 t^1.5/(t^1.5 + 1)，非正值乘以 0.5。下一次行动概率只对正遗憾归一化。所有遗憾都不大于零时采取均匀分布。三种方式均用更新前实际采用的行为策略与相同时点到达率计算平均值，包含第一轮的均匀策略。DCFR 方案沿用原 1.3 的折扣递推，但改变了平均策略的权重及取值时点。

## 实现验证

使用 Python 3 执行 verify_variants.py。它独立构建包含阻断、加注及再加注的非对称河牌算例，无需安装依赖。三种更新方式的测试均用同样的输入和容差。每种方案从第 1、2、5、13 轮的原生导出中各取 95 项概率与双精度递归逐项比较。结果见 variant-smoke.json，误差用概率的小数形式表示。这是短程实现测试，不衡量均衡误差。独立的完整牌树最佳回应才用于比较最终策略。

```sh
python verify_variants.py --mode linear --solver ts14/console_solver
python verify_variants.py --mode quadratic --solver ts14-control/console_solver
python verify_variants.py --mode dcfr --solver ts14-dcfr/console_solver
```

在同一个固定的双人零和博弈中，可以使用相同轮数训练的各个候选策略，按逐一评估的 NashConv 比较。NashConv 反映该组合允许双方分别通过最佳回应多得多少筹码，数值受策略的平均权重、迭代轮数和行动树共同影响。选择候选时应保留整个牌树的一对完整策略。不同策略所形成的行动路径和对手后验不同，交叉替换局部动作后，原来的全局误差与条件 EV 均不再有效。即使全局误差较小，单个信息集的计分仍需检查其被访问的程度、行动收益差和迭代稳定性。
