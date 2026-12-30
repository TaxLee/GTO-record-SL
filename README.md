# Pocket 1.8.0 · 本地正式版

个人德扑账本、手牌复盘和赛后训练。可以只记整局输赢，也可以保存整桌流水、逐街重放关键手牌，用预先复核的题目练习决策。

**作者**　[Shuijin Li (@TaxLee)](https://github.com/TaxLee) · [shuijinli@outlook.com](mailto:shuijinli@outlook.com)

[Netlify](https://gto-record-sl.netlify.app/) · [GitHub Pages](https://taxlee.github.io/GTO-record-SL/) · [深筹码训练](https://taxlee.github.io/GTO-record-SL/#depth) · [数值报告](https://taxlee.github.io/GTO-record-SL/Pocket-Depth-1.7.html) · [使用手册](app/README.md)

首次打开默认使用蓝白配色「晴空蓝」。本地正式版在「数据与设置」提供五款皮肤、跟随系统和离线更新日志。五个主要入口位于顶部，Netlify 站点为底部贴片预留空间。

[1.8.0 本地正式版复验](docs/RELEASE-v1.8.0.md) · [B3 数值与准入](docs/TEST-v1.8-B3.md) · [个性化训练与升级](docs/TEST-v1.8-beta.2.md)

**零基础入门**　从「学习 → 教程与练习」进入 8 节短课，按中文、英文或缩写查找 50 个术语。课程支持离线续学和错题补练，单独保存进度。[alpha.3 整合验收](docs/TEST-v1.8-alpha.3.md)

**本地版本**　从 [v1.7.1](https://github.com/TaxLee/GTO-record-SL/tree/v1.7.1) 的 `4e41638` 移植[原开发分支](https://github.com/TaxLee/GTO-record-SL/tree/dev/v1.8-a-b1) 已完成的 A 和 B1。保留现有外观与题库，加入账本和练习的并发保护、草稿恢复及求解证据复核。[本地复验记录](docs/PLAN-v1.8.md#本地移植验收)说明移植范围和已知限制。本地已完成 [B3 逐题复核](docs/TEST-v1.8-B3.md)，历史页支持勾选、全选、批量删除和撤销。上方两个公开站点仍是 v1.7.1。

**使用提醒**　不同站点、浏览器和本机端口的记录互不自动同步。换地址前先导出 JSON，在新地址预览并核对冲突。账本备份不含草稿、训练进度或本地策略。线上 v1.7.1 请在单窗编辑，导入前结束编辑并备份，导入后刷新。1.8.0 遇到写入冲突会暂停保存，建议先导出当前内容。不要把账本或备份上传到仓库。

[B2 本地实验](docs/TEST-v1.8-B2.md) · [复核和重算说明](scripts/b2/README.md) · [v1.7.0 审查报告](docs/REVIEW-v1.7.md) · [v1.8 分阶段开发计划](docs/PLAN-v1.8.md) · [部署工作流](.github/workflows/pages.yml)

## 代码与证据

| 目录 | 内容 |
| --- | --- |
| [app/](app/) | 开发版应用根目录，含[维护约定](app/AGENTS.md)、[交接说明](app/HANDOFF.md)、npm 锁文件和隔离 QA |
| [app/src/](app/src/) · [app/tests/](app/tests/) | React、TypeScript、账本和训练模型、逐题证据、单测及模拟交互 |
| [app/solver/](app/solver/) | 各版求解程序、补丁、许可和已保存证据。先看[三街研究说明](app/solver/full17/README.md)和[翻前先验](app/solver/position15/RANGES.md) |
| [app/public/](app/public/) | 应用静态资源、各版复算包、原始报告。离线缓存不含 ZIP |
| [scripts/](scripts/) · [docs/](docs/) | 本轮独立复核工具、缺陷复现、发布检查及决策文档 |

当前 866 道计分、200 道观察。200 BB 有 120 道来自 1.8 延长解的主树题和 64 道沿用 1.7 的独立条件题。旧主树 8 道观察题仍不影响成绩。详见 [B3 逐题复核](docs/TEST-v1.8-B3.md)。

进入「学习 → EV 实战训练」可按个人进度练习。本机保留每道计分题的最近选择，原有计分和观察明细仍各留最近 500 次。详见 [beta.2 复验](docs/TEST-v1.8-beta.2.md)。

## 本地运行

使用 Node 24、npm 和 Make。本机已配置的开发副本可直接运行 `make start`。首次克隆先执行以下命令。

```sh
make install
make start
```

访问 [本机首页](http://127.0.0.1:17170/)、[零基础入门](http://127.0.0.1:17170/#beginner) 或 [深筹码训练](http://127.0.0.1:17170/#depth)。端口冲突可指定 `make start PORT=17171`，端口变化会使用独立的浏览器存储。在无 Make 的环境，可进入 `app/` 分别执行 `npm ci`、`npm ci --prefix handoff/qa` 和 `npm start`。

## 复验与发布

```sh
make web
make audit
python3.12 -m venv .local/python
.local/python/bin/python -m pip install -r app/solver/position15/requirements.txt
make solver
make proof
make b2-check
make b3-check
make frozen
make pages
```

- `make web` 运行 177 项单测、严格类型检查、根路径生产构建、题库断言、51 项主流程、16 项训练交互和离线缓存检查。
- `make audit` 使用合成数据重现已知缺陷，输出用于诊断，不能作为通过标志。`make solver` 核对保存证据、适配器与逐路径贡献。`make frozen` 在临时目录重建固定续局的原生 OpenSpiel 翻牌核验。`make proof` 核对两份交接清单、800 份输入、B1 存档和反例。`make b2-check` 读取 B2 的公开路径和运行清单，核对 16 份策略的根结果与分街贡献。`make b3-check` 对照六期来源、双引擎和阻断后的后验复核入选题。以上命令不启动全树求解。
- `make pages` 先验收 Web，再为 GitHub Pages 的 `/GTO-record-SL/` 路径重新生成 `app/dist` 并模拟离线缓存。`make check` 合并 Pages、求解证据、A、B1、B2、B3 复核和固定续局测试，仅做本地构建与验证。构建会清空 `app/dist/`，请将要保留的 ZIP 放在仓库顶层 `dist/`。两种构建依次执行，发布到 Netlify 前用根路径构建。
- 本分支的 Pages 工作流使用 `make check`，只有 `main` 能上传站点产物和发布。单独的 B1 工作流随原运行记录保留，本地复核无需启动它。
- 复核原始交接包时，将 `CHECK_DIR` 设为已有空目录，运行 `git archive 461e155 app | tar -x -C "$CHECK_DIR"`，再执行 `node "$CHECK_DIR/app/handoff/check.mjs" integrity`。原校验表对应 919 个交接文件。发布版保留了原校验表，调整了蓝白默认主题、署名、macOS 模块导入和两个托管平台的资源路径及离线缓存。
