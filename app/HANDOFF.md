# Pocket v1.7.1 → Codex

## 本地整合

`dev/v1.8-integration` 在 `092dde6` 上整合零基础入门，整合时版本为 `1.8.0-alpha.3`。保留 A、B1、B2、历史批删撤销、四款原有主题和可选「爆金币」。入门课使用 `#beginner` 和独立进度键，更新日志继续使用 `#updates`。验收范围、历史证据限制与未测项见[整合报告](../docs/TEST-v1.8-alpha.3.md)。[B3 复核](../docs/TEST-v1.8-B3.md)已完成。1.8.0-beta.1 另增主树计分题 120 道。

## 本地移植

`dev/v1.8-a-b1-on-1.7.1` 从 v1.7.1 移植了 A 与 B1，版本号为 `1.8.0-alpha.2`。请保留当前源码、四款皮肤和两份历史校验表。日常复验在仓库根目录执行 `make check`，先保护 `app/dist/` 内的自留文件。详见[移植验收记录](../docs/PLAN-v1.8.md#本地移植验收)。

## v1.7.1 发布基线

以 `main` 最新源码为后续开发起点。v1.7.1 发布版默认晴空蓝，遵循已保存的主题设置，作者信息位于「数据与设置」底部。双站构建、发布和原始校验方式见[仓库说明](../README.md#复验与发布)。下文记录的是原始交接包（仓库提交 `461e155`）的说明与验收结果。不要用原包覆盖当前源码。

## 1　接手说明

打开解压后包含 AGENTS.md 和 package.json 的文件夹。可将下段文字发送给 Codex。

> 接手本地 Pocket v1.7.1。阅读 AGENTS.md 和 HANDOFF.md，检查基线、运行测试、试用顶部导航和四款主题。核对设置记忆、跟随系统、窄屏安全区、选牌及训练流程。确认 746 道计分题和 200 道观察题的基线。报告已验证范围和剩余风险。本次接手不需要触发全树求解或线上部署。

源提交为 `c835827b0c93af4a8cc6e59f8a527b5fd35365f9`。排除 .openai 托管绑定，保留 919 个受控文件。每个文件对应的 SHA-256 见 handoff/baseline.json。额外附带交接说明、测试工具、独立 QA 依赖清单与整包 SHA256SUMS。该副本不含 Git 历史、用户账本或站点凭据。

### 外观与导航

五个主入口移至顶部，选中页签带滑动下划线。外观提供晴空蓝、松石绿、暖沙金和深夜蓝。检查系统浅色与深色切换、手动选择后的记忆，以及操作系统减少动态效果偏好。移动端测试应在右下角贴片可见时核对最后一行和选牌操作。主题与导航调整保留 v1.7 已有求解结果和训练口径。

### 静态部署

本地构建使用 `npm run build`。静态发布目录为 `dist/`。独立部署包 Pocket-v1.7.1-Netlify.zip 解压后顶层就是 index.html 和相应资源。上传时选择该目录，无需上传本源码目录。静态包在根页 html 标签增加 data-netlify 属性并更新离线缓存版本，用于自定义域名保留右下角空间。自行从源码构建后如使用 Netlify 自定义域名，应在构建前给 index.html 根标签加上同一属性。更新已有部署前，在原有浏览器和域名导出账本备份。浏览器存储按来源隔离，换域名不会自动迁移。历史复算包包含研究数据与部分代码，静态站点访问者也可以下载这些附件。请按实际需求设置目标站点的可见范围。

## 2　先验收，再开发

从本目录运行。首次安装依赖需要 npm 软件源或完整缓存。只查看应用时运行前三条即可。启动后按 Vite 输出的地址打开，在地址末尾加 /#depth 可直达训练页面。

~~~bash
node handoff/check.mjs integrity
npm ci
npm start
~~~

在另一终端从项目根目录运行以下命令。Node 24 已验证。测试不访问原用户账本。

~~~bash
npm ci --prefix handoff/qa
node handoff/check.mjs web
~~~

本次提供的验收日志记录了 146 项单元测试和 29 项模拟交互测试，全部通过。检查同时执行 TypeScript 检查、生产构建与客户端题量断言。生产包较大，Vite 可能提示分块警告。交互测试基于 jsdom 和 fake-indexeddb，无法替代手机真机、离线首次安装和系统浏览器升级测试。

如需核对已保存的数值证据，推荐 Linux x86-64 和 Python 3.12。可在项目外创建独立环境。

~~~bash
python3.12 -m venv ../pocket17-venv
source ../pocket17-venv/bin/activate
python -m pip install -r solver/position15/requirements.txt
node handoff/check.mjs solver
~~~

命令检查原生 TexasSolver 保存的范围和行动菜单，并重验题目、最佳回应摘要与行动 EV 证据。预期末行前出现 `OK 248 graded 44 observations`。这是 v1.7 求解题库的新增数。依赖全部可用时，`node handoff/check.mjs all` 可依次执行上述校验。修改代码后，完整性校验会有预期差异，日常开发可分开执行 web 和 solver。

## 3　文件导航

| 工作 | 入口 | 注意事项 |
|---|---|---|
| 路由、移动端页面 | src/main.tsx、src/Pages.tsx、src/Depth17.tsx | 旧版深度训练入口 #full 与新版 #depth 分开 |
| 整局账本与个人分析 | src/model.ts、storage.ts、stakes.ts、logic.ts、personal.ts | 账本导出 v3，导入兼容 v1–v3。保留未填与零的区别 |
| 手牌复盘和权益 | src/Replay.tsx、replay.ts、equity.ts、sidePots.ts | 复盘、边池、多人权益和教学求解分别维护 |
| 题库与判分 | src/evPractice.ts、evLogic.ts、Decision.tsx | 题目 ID 与历史记录绑定。保留旧 ID，避免重复计分 |
| 题库输入与分析 | src/evData17.json、src/analysis17.json | 前者为逐题证据，后者含两个深度及两棵交换先验的对照树 |
| 翻前与三街程序 | solver/position15、solver/full16、solver/full17 | 先读 full17/README.md 和 position15/RANGES.md |
| 求解、独立评价 | solver/full17/dcfr.cpp、plus17.cpp、evaluate17.cpp、paired17.py | 全树求解和原生子任务核验的覆盖范围不同 |
| 复核与导出 | solver/full17/main17.py、local17.py、collect17.py、verify17.py | 注意检查点、阻断、双方后验和跨街概率 |
| 测试与展示 | src/depth17.test.ts、src/evPractice.test.ts、tests/flows.cjs、public/Pocket-Depth-1.7.html | 报告可直接离线打开。tools/package17.py 生成站内复算包，不能替代全部项目 |
| 原始证据 | solver/full17/data/{100,200} | main/lines.csv 为逐路径统计，turn 和 river 为独立条件重算，ref 为固定续局核对 |

原站点中的历史 ZIP 都在 public 目录。sw.mjs 生成离线缓存时跳过 ZIP。应用数据存于原浏览器的 IndexedDB 和 localStorage，切换域名、端口或设备后不会自动迁移。需要转移账本时，在原站点另行导出备份并在本地预览导入，训练历史单独管理。不要把真实明细交给自动化测试。

## 4　现有结果与边界

六人桌 UTG 开到 2.5 BB、BB 再加到 11 BB、UTG 跟注。Q♠ 8♠ 6♠，初始底池 22.5 BB 即 90 筹码。UTG 有位置，BB 翻后先行动。翻牌首注 ⅓ 或 ⅔ 池，转牌 ⅔ 池，河牌满池。加注为补跟后底池的 60%、100%、100%，受有效后手限制。每手合法配对有 1,980 种有序发牌。完整范围指该局面教学先验中所有正权组合，未做实战样本校准。

| 深度 | 合法配对 | TS / OS 末轮 | TS / OS 三街 NashConv 除以起始池 | 主树计分 | 条件计分 | 观察 |
|---|---:|---:|---:|---:|---:|---:|
| 100 BB | 44,996 | 600 / 1,000 | 0.0670% / 0.0597% | 120 | 64 | 26 |
| 200 BB | 48,904 | 800 / 1,200 | 0.0740% / 0.1557% | 0 | 64 | 18 |

全库 746 道计分、200 道观察。v1.7 增加 248 道计分、44 道观察。200 BB 的 64 道计分题是独立重算的转牌和河牌题，各 32 道。原树未通过。对 OpenSpiel 前 400 轮只保留 5% 平均权重，末轮仍有 0.1140% 的误差。重算条件题不表示父树收敛。

两套全树程序分别按修订版 TexasSolver 双精度 DCFR 和 OpenSpiel 交替 CFR+ 实现。原生 TexasSolver 用于输入、菜单、小范围及条件求解。原生 OpenSpiel 固定转河策略后核对了 45,048 项翻牌行动 EV，另有小树和条件河牌验证。固定续局不能证明整棵三街树达到均衡。比较时以独立的全树最佳回应为准。

计分门槛详见 solver/full17/README.md 和 src/evLogic.ts。双引擎各自 NashConv / 起始底池 ≤ 0.1%，不除以二。逐题至少核对双方各三个检查点，主树到达率 ≥ 0.001%，行动频率 TV ≤ 3%，各行动 EV 变化 ≤ 当前底池 1%，损失变化 ≤ 0.5%，容差分类一致，入选主树题对手后验 TV ≤ 10%。条件题还须跨两组父策略范围复核。阈值适用于训练选择，不代表均衡误差的统计置信区间。

## 5　下一步候选工作，尚未执行

**P0　定位 200 BB 偏离收益。** 先按 profile 和 path 对 main/lines.csv 去重，防止跨行动重复累加 best_response_contribution。按玩家、街次及路径排出贡献最大的节点，比较 800、1,000、1,200 轮。以不改博弈树、先验和判分门槛的原始线性平均为对照，预先确定后续检查点。将延长迭代与调整平均权重分开试验。对每个候选解完整计算两方最佳回应，再做跨引擎和逐题检查。全树过线不保证局部题目合格。

- reproduce_full17.sh 固定了 os1200 和末三次检查点。延长迭代时同步审查 weight17.sh、late17.py、参考输入、最后检查点选择、条件父策略、导出和前端测试。现有包未带全树二进制，不能把摘要当作可续算的遗憾表。
- 若用户决定全量重算，先读 solver/full17/reproduce_full17.sh 开头的编译与依赖说明。原生 TexasSolver 固定提交 02c8021ee1307c18aa1e76b772c6ae1451601bc6。另备工作盘约 20 GiB 及 /tmp 约 2 GiB。使用 GCC、OpenMP、Python 3.12，不禁用断言。输出写入新目录，保留原始基线与补丁许可。
- 交付证据包括同树输入核对、两套全树误差、按街偏离贡献、对照解 EV、逐题准入统计、未通过原因及失败回归测试。未达门槛时保留观察状态。

**P1　扩展翻牌类型。** 先选干燥高牌、湿润连张、对子、双色牌面做小树回归。prepare17.py 和花色置换按 Q♠8♠6♠ 设定。main17.py 使用三种非黑桃花色的置换并验证本例全部主树河牌为低到达，verify17.py 也有相应断言。换牌面后应重建可保持公牌及双方权重不变的对称组，把结果与无压缩枚举对照，再逐手判断河牌到达率。

**P2　扩展位置。** 在原基线之外增加 BTN 对 BB、CO 对 BB 单次加注底池。分别重建翻前路径、死钱、后手和行动树。沿用两个深度交换先验的对照设计，避免把范围变化归为深度效应。
