# 401 轮完整翻牌回归

在 Linux、Python 3.12 下运行，需 NumPy、Treys 0.1.8 和 OpenSpiel 2.0.2。以本目录的上一级作为 solver 目录。本文假定该目录下用原始 console 02c8021 源码分别编译 ts13 和 ts14，前者只用 pocket-dcfr.patch，后者只用 pocket-cfrplus.patch。

```sh
mkdir -p raw13 raw14
(cd raw13 && ../../ts13/console_solver -i ../../flop.txt -r ../../ts13/resources)
(cd raw14 && ../../ts14/console_solver -i ../flop14.txt -r ../../ts14/resources)
python game.py 0 401
python verify.py raw14/result.json --previous raw13/result.json
```

保留每张公共牌，枚举全部 4 × 45 × 44 种底牌与发牌顺序。运行完整 OpenSpiel 需数 GB 内存和较长时间。可复用前次完整树计算生成的 full_401.npz。若需核对独立重放策略，可另加 `--replay /path/to/CFRplus32_401_4.npz`。该文件位于前次三街数据包的 audit-ts/results 下。默认省略这项附加测试。

verify.py 输入 TexasSolver 的原始 dump 和 OpenSpiel 的未合并 full_401.npz。原始导出不含轮数，请核对配置、日志和文件来源。脚本先枚举全部合法信息集，核对行动菜单并将每行单精度概率归一化，再独立用数组递归和 OpenSpiel 原生最佳回应评估策略。根 EV 的口径包含起始底池，ip 与 oop 相加等于 120。pct 是 100 × NashConv / 120。

ts14vsOS 按翻牌、转牌、河牌排序。权重为两套自对局到达概率的较小值，再按街归一化。tvPP 以百分点计，absV 是混合后节点收益差绝对值的加权均值，absQ 为行动收益差绝对值的加权均值，先按两引擎平均动作概率在节点内加权，再按街汇总。收益单位为筹码。selected 对应翻牌 A♠Q♠ 面对首注 90、双方过牌后 Q♦ 转牌 8♦8♣ 首动、连续过牌至 2♣ 7♥ 河牌且前位过牌后 K♦Q♦ 面对 90 三个节点。reach 为包含机会概率和双方行动的无条件到达率。

## 训练反例

直接运行 python anchor.py，从 ts_50、ts_200、ts_401 及对应的 full_*.npz 重算两套策略的动作收益、到达率和整树指标，生成 anchor.json。ts 为 1.4 线性 CFR+，full 为此前完整运行的 OpenSpiel 同树解。LP 元数据和频率界限为独立求解所得。需要重算时，在上述 Python 环境安装 scipy==1.17.0，依次运行 python lp.py 和 python lp_bounds.py --flop-only。检查 lp_bounds.json 中 t2、AsQs、c 的上下界。使用数值容差求得的范围并非解析证明。

A♠Q♠ 面对 90 时，401 轮两套策略的跟注率都在 32.5% 左右，LP 近似均衡界限约为 75.32%。此题只演示两套数值解可能有共同偏差，不能据此推断其他手牌也存在同样的比例偏差。
