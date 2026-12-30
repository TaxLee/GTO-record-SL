# CFR+ 策略平均的二次时间权重对照

仅作离线对照，保留 v1.4 正式版的遗憾更新、预更新策略、本人到达率和发牌分母。将策略平均的第 t 轮权重从 t 替换为 t²。修改限于 cum_r_plus 的累计权重及识别日志，不改训练路径和停止轮数。若采用平均策略结果作为提前停止条件，两个版本的迭代轮数可能不同。本次均设置 set_accuracy -1，并检查实际迭代轮数。

quadratic-control.json 中的 pct 为未压缩策略双边最佳回应增益之和除以起始底池，再乘 100。reduction_vs_linear 为相对 v1.4 线性版本的减少比例，负数代表误差上升。两组纯河牌、转河双街、宽范围三街与原始两手翻牌按各自配置比较同一轮数。各组并非按结果选取最佳迭代轮次。

在单独的 TexasSolver 原始源码副本中先应用 pocket-cfrplus.patch，再应用 quadratic-control.patch，用同一个 texas_console.mk 编译。不要覆盖正式版可执行程序。将 quad_wide.py、compare_quad.py 放到宽范围研究的 layout.py、score.py、scenarios.json 同级。原始两手翻牌使用 flop_check 中的 eval_tree.py、game.py 和 flop14.txt。

```sh
python quad_wide.py --solver /path/to/quad/console_solver --keys turnK riverA riverJ flopQ
mkdir -p full
(cd full && /path/to/quad/console_solver -i /path/to/flop_check/flop14.txt -r /path/to/quad/resources)
PYTHONPATH=/path/to/flop_check python -c "from eval_tree import audit,decode; import json; s,d=audit(decode('full/result.json')); s['aqCall']=float(d['t2'].p[0,0,0]); json.dump(s,open('full/metrics.json','w'),indent=2)"
python compare_quad.py --baseline baseline.json --original /path/to/flop-regression-14.json
```

原始结果的 SHA-256 仅用于核对本机导出，编译器、平台及上游版本变化可能改变数值轨迹。此试验只研究指定的数值配置，不涉及训练判分阈值调整。
