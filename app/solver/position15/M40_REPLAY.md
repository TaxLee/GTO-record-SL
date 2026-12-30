# M40 加权三街固定树重放

该程序只处理 sample.py 中 M40 的两个五手范围。所有组合和牌面、各街下注及加注尺度、双方到达权重均从 sample() 读入。预处理检查每个节点至多三个动作，并按 TexasSolver 的牌序与 Treys 牌力为每个转河牌序列编排终局收益计算。只对已经选出的两组范围归一化，不能代表未入选手牌的策略。

重放使用原生 Pocket DCFR 的 IP、OOP 交替更新。按每组合法私牌各自的 45 张转牌、44 张河牌全枚举。反事实收益乘入对手的翻前权重和机会概率，自身到达率只乘本人的此前行动，策略平均累加更新前的策略乘 t² 和本人到达率。正遗憾折扣为 t^1.5 / (t^1.5 + 1)，非正遗憾折扣为 0.5，收益和遗憾保留单精度，平均策略分子用双精度。输出平均策略按原版先转换成单精度，再按信息集归一化。

将三个文件与 sample.py、weighted_score.py 放在相同目录。使用 Linux x86-64、Python 3.12、g++，按原始说明安装 wide 的依赖。将单独的原生求解原始快照 step200.json、step400.json、step800.json 放在 raw 目录，或提供对应的已核验 dcfr_200.npz、dcfr_400.npz、dcfr_800.npz。原生输入应保持同样的牌面、权重、牌序、整数下注额、无抽样、不开同构、完整三街。禁止使用 -ffast-math 或 Python -O。

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
python prep_M40.py
g++ -O3 -march=native -std=c++17 -ffp-contract=off replay_M40.cpp -o replay_M40
./replay_M40 cache/ts.bin cache/dcfr 200 400 800
python compare_M40.py --native raw --out rebuilt --compare 200 400 800
```

若仅有第 200 轮原生导出，则将最后一条命令的参数改为 --compare 200。核验程序逐项核对全部合法行动概率，超出 1e−12 的数值差立即失败。M40-comparison.json 记录已核验的轮次及误差。未包含 maxNativeDelta 的检查点由重放计算，不能声称已与同轮原生版逐项核对。原生 OpenSpiel 的策略、收益和最佳回应复核独立执行。

交付版已在 200、400 和 800 轮各对比了 681,160 个合法行动概率。三次最大偏差均为 0。交付的 out/M40 以原生快照为准。直接复算核对时可将命令中的 --native raw 改为 --native out/M40。
