# Pocket 1.4 双人河牌验证

1.4 主解使用 [CFRPLUS.md](CFRPLUS.md) 构建的 ts14/console_solver。可将下方命令中的可执行程序替换为该版本。输出见 river-audit-14.json 和 ../src/texasCfrPlus.json。下方的原版和 1.3 版对照保留作历史基准。

## 适用范围

仅处理 `pocket.solve.v1` 请求。OOP 已过牌，IP 可过牌摊牌或按一个指定金额下注。OOP 面对下注只能跟注或弃牌。无抽水，不允许加注。双方各填 1 至 48 组带花色的具体底牌。剔除与公共牌或彼此冲突的组合后，所有合法配对等权。

测试使用 [TexasSolver console 02c8021](https://github.com/bupticybee/TexasSolver/tree/02c8021ee1307c18aa1e76b772c6ae1451601bc6) 和 OpenSpiel 2.0.2。TexasSolver 作为独立本地进程运行。安装与构建时可查阅[上游许可](https://github.com/bupticybee/TexasSolver/blob/02c8021ee1307c18aa1e76b772c6ae1451601bc6/LICENSE)。Pocket 没有打包该程序及其牌力字典。

## 运行

将 `pocket_openspiel.py` 和 `pocket_texas.py` 放在同一目录。下面的 Python 命令在该目录运行。请把示例路径替换为自己安装的 TexasSolver 路径。默认在可执行程序同级目录查找 `resources`，也可另传 `--resources /path/to/resources`。

```sh
python -m pip install open_spiel==2.0.2 treys==0.1.8
python pocket_texas.py request.json result.json --solver /path/to/console_solver --audit audit.json
python pocket_openspiel.py request.json openspiel.json
```

第一条求解命令自动运行两套程序。将 `result.json` 导入 Pocket 原请求所在的河牌实验页。可选的 `audit.json` 含 OpenSpiel 独立策略、两套策略的 NashConv 占底池百分比及最大频率差。第二条求解命令可单独生成供 Pocket 导入的 OpenSpiel 结果。

适配器在临时目录运行 CLI 并核对最终迭代数、IP/OOP、实际下注金额、动作菜单、手牌和概率。对于底池为 1 或 2 的请求，输入筹码统一乘 4，以免触发上游盲注处理，结果仍用原单位。换算后底池加两倍有效后手不得大于 8,000,000。金额过大时，可先在 Pocket 中按同一比例缩小各数值。单次 CLI 运行时限为 300 秒。

## 复现历史结果

Linux 使用 GCC 14.2、GNU Make、OpenMP 和 Python 3.12 实测。以下命令分别构建未经修改的控制台和本项目的调整版。两者使用相同的外部牌力字典。其他发行版可能不支持具体花色组合或采用不同的 JSON 结构，适配器会拒绝不符的结果。

```sh
git clone --branch console https://github.com/bupticybee/TexasSolver.git ts-stock
git -C ts-stock checkout 02c8021ee1307c18aa1e76b772c6ae1451601bc6
git -C ts-stock worktree add --detach ../ts-adjusted HEAD
make -C ts-stock -f ../texas_console.mk -j4
git -C ts-adjusted apply ../pocket-dcfr.patch
make -C ts-adjusted -f ../texas_console.mk -j4
python pocket_texas.py --fixtures raw.json --solver ts-stock/console_solver --audit raw-audit.json
python pocket_texas.py --fixtures adjusted.json --solver ts-adjusted/console_solver --adjusted --audit adjusted-audit.json
python -m unittest -v test_texas.py
```

`--adjusted` 仅标明可执行程序的来源。它不修改已安装程序，也不验证使用者的构建版本。编译前须分别准备原版和已应用补丁的源码。回归测试从仓库 `src` 目录读取两组内置结果。运行这组测试时请保留仓库目录结构。

## 同树对照

公共牌 Q♥ 8♠ 6♠ 2♣ 7♥，IP 为 A♠Q♠、J♠T♠，OOP 为 K♦Q♦，底池 280，有效后手 860。每个引擎对每个独立下注尺度运行 6,000 轮。表中前三列指标统一使用 NashConv 除以起始底池后的百分比。频率差取三个有效决策频率对 OpenSpiel 结果的最大绝对差，以百分点表示。

| 下注 | TexasSolver 原版 | TexasSolver 调整版 | OpenSpiel | 原版频率差 | 调整版频率差 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 140 | 1.388688% | 0.003603% | 0.001114% | 1.738254 | 0.008795 |
| 280 | 0.000000% | 0.000000% | 0.000001% | 0.000003 | 0.000003 |
| 420 | 0.726470% | 0.005592% | 0.009288% | 0.918350 | 0.012568 |

此例还可解析验证。记底池为 P、下注为 B。价值组合总下注，诈唬组合以 B/(P+B) 的频率下注，抓诈组合以 P/(P+B) 的频率跟注。因为价值和诈唬的起始组合数相同，下注范围中诈唬所占比例为 B/(P+2B)。这与诈唬组合自身的下注频率是两个不同的条件概率。

原版采用 0.9 的固定系数折扣历史累计策略。调整版用 [t/(t+1)]² 折扣旧值，并按单位权重加入本轮策略。调整版另改了后续发牌分母，河牌起算时没有发牌节点，因此本表只检验策略平均变化。多街情景仍需检查自身到达概率、行动树和发牌分布。

NashConv 是双方分别单独改用最佳回应可增加的期望收益之和。适配器按合法配对逐一重算，并用同一算法核对 OpenSpiel 自报数值。TexasSolver 日志中的 Total exploitability 按两人取平均，占底池百分比约为表中指标的一半。单个组合的频率差不能单独判定策略优劣，尤其在从不到达的响应节点上。三组结果只支持这个双人河牌模型，不能推出完整翻后博弈也达到同样精度。
