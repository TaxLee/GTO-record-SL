# B2 本地复核与重算

本目录只研究 200 BB 原例。起点是 v1.7.1 上的 A/B1 提交 `bcd93ae`，计算代码提交 `ccee12f`。重算不修改历史文件、应用或题库。

## 核对存档

在仓库根目录配置好 Python 3.12 和求解依赖，运行 `make b2-check`。检查覆盖 B1 输入、计划、对照归属、16 个检查点的公开输出、上下界与两席逐街偏离收益、原平均优先规则和破坏性样本。这个命令只读取仓库内的材料，不启动求解。完整回归用 `make check`，它会重建本副本的 `app/dist/`。

[轻量证据](../../docs/evidence/b2/)保留运行清单、每期 322 行公开路径、分析结果、重构误差与外部二进制检查记录。每期第一行是根价值、下界、上界、NashConv、发牌总质量和两席各三街的贡献。后续行按 [meta.json](../../app/solver/full17/data/200/meta.json) 的顺序对应公开节点。每个节点的第三列是按到达率加权的偏离贡献，只计一次。

保有原始运行目录时，可用以下命令额外重读 16 份策略和逐手表。它会检查文件摘要、长度、概率、行动次序、阻断与到达质量，对六份减权策略再从根逐节点重建己方行动前缀并验算实现概率。该检查不重新求解，也不把缺失的逐手数据当成已验证。

```sh
python3.12 -B -m scripts.b2.archive "$JOB"
```

## 从头重算

运行目标为配备 Apple Clang 的 Apple 芯片 Mac。用现有 `app/solver/position15/requirements.txt` 配置 Python。需要至少 48 GiB 可用磁盘，运行前选好私有持久目录。单机串行，求解进程四个线程，90 分钟上限从预检开始。预算与停止条件见[原方案](../../docs/BUDGET-v1.8-B2.md)。以下命令会进行耗时的完整计算，仅在需要新运行时使用。

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 VECLIB_MAXIMUM_THREADS=1
export JOB="$HOME/Library/Application Support/Pocket/SolverRuns/B2-$(date +%Y%m%d-%H%M%S)"
mkdir -p "$(dirname "$JOB")"
python3.12 -B -m scripts.b2.prepare "$JOB"
python3.12 -B -m scripts.b2.solve "$JOB" --cpu "$(sysctl -n machdep.cpu.brand_string)"
python3.12 -B -m scripts.b2.archive "$JOB" --export "$JOB/report"
```

- `prepare` 只接受新目录。先复核历史证据，再重建 small100、small200、200 的四份输入并逐字节核对。Apple Clang 在临时副本中以三个 pthread 和调用线程并行处理独立转牌，结果按原顺序累加。原始源码、遗憾更新、收益和合法菜单不变。直接对照只改变平均累积式。
- 小树先后检验稠密 DCFR、原生 OpenSpiel 与第 4 轮的根结果。第 1 至 400 轮权重乘 0.05，第 401 轮起保持原编号。第 800 轮以直接累积作参照，遍历物理公牌并校验己方实现概率。
- `solve` 要求预检已通过、输入与程序摘要一致、目标目录没有历史策略。DCFR 从零运行至 800 轮，CFR+ 从零连续运行至 2,400 轮。每期用独立评价器计算三街最佳回应。减权策略只使用本次线性轨迹的第 400 轮和目标轮。任何中断都应保留未完成的现场，不能拼接不同运行。
- `archive --export` 只写新目录。新结果需独立审查和记录，不能覆盖本轮的验证锁。完整目录中的二进制不提交 Git。保留策略可以继续做独立评价，但平均策略本身无法恢复遗憾状态。
- 只有原平均未通过全局线而减权通过时，才将减权列作候选。全局判定不等于单题准入。后续逐手稳定性、同树互换对局与客户端复核属于 B3。
