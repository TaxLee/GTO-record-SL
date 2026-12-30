# Pocket v1.7.1

个人德扑账本、手牌复盘和赛后训练。可以只记整局输赢，也可以保存整桌流水、逐街重放关键手牌，用预先复核的题目练习决策。

**作者**　[Shuijin Li (@TaxLee)](https://github.com/TaxLee) · [shuijinli@outlook.com](mailto:shuijinli@outlook.com)

[Netlify](https://gto-record-sl.netlify.app/) · [GitHub Pages](https://taxlee.github.io/GTO-record-SL/) · [深筹码训练](https://taxlee.github.io/GTO-record-SL/#depth) · [数值报告](https://taxlee.github.io/GTO-record-SL/Pocket-Depth-1.7.html) · [使用手册](app/README.md)

首次打开默认使用蓝白配色「晴空蓝」。右上角的「数据与设置」可切换四款皮肤或开启跟随系统。五个主要入口位于顶部，Netlify 站点为底部贴片预留空间。

**开发基线**　后续功能从 `main` 最新提交开始，起点为 [v1.7.1](https://github.com/TaxLee/GTO-record-SL/tree/v1.7.1)。[v1.8 A/B1 实验分支](https://github.com/TaxLee/GTO-record-SL/tree/dev/v1.8-a-b1) 保留独立的账本和求解验证工作，尚未合入此版本。

**使用提醒**　站点公开，账本存在当前浏览器中。原站、本机开发地址和 GitHub Pages 不会自动同步。换地址前先在原站导出 JSON，在新地址预览并核对冲突。账本备份不含草稿、训练进度或本地策略。请在单个窗口编辑，导入前结束编辑并备份，导入后刷新再继续。已复现并发覆盖风险，详见审查报告。不要把账本或备份上传到仓库。

[v1.7.0 审查报告](docs/REVIEW-v1.7.md) · [v1.8 分阶段开发计划](docs/PLAN-v1.8.md) · [部署工作流](.github/workflows/pages.yml)

## 代码与证据

| 目录 | 内容 |
| --- | --- |
| [app/](app/) | v1.7.1 应用根目录，含[维护约定](app/AGENTS.md)、[交接说明](app/HANDOFF.md)、npm 锁文件和隔离 QA |
| [app/src/](app/src/) · [app/tests/](app/tests/) | React、TypeScript、账本和训练模型、逐题证据、单测及模拟交互 |
| [app/solver/](app/solver/) | 各版求解程序、补丁、许可和已保存证据。先看[三街研究说明](app/solver/full17/README.md)和[翻前先验](app/solver/position15/RANGES.md) |
| [app/public/](app/public/) | 应用静态资源、各版复算包、原始报告。离线缓存不含 ZIP |
| [scripts/](scripts/) · [docs/](docs/) | 本轮独立复核工具、缺陷复现、发布检查及决策文档 |

当前 746 道计分题、200 道观察题。200 BB 三街主树未通过双引擎门槛。其 64 道计分题来自独立条件重算。观察题不影响成绩。浏览器内的自由实验与经复核题库分开。

## 本地运行

使用 Node 24、npm 和 Make。本机已配置的开发副本可直接运行 `make start`。首次克隆先执行以下命令。

```sh
make install
make start
```

访问 [本机首页](http://127.0.0.1:17170/) 或 [训练入口](http://127.0.0.1:17170/#depth)。端口冲突可指定 `make start PORT=17171`，端口变化会使用独立的浏览器存储。在无 Make 的环境，可进入 `app/` 分别执行 `npm ci`、`npm ci --prefix handoff/qa` 和 `npm start`。

## 复验与发布

```sh
make web
make audit
python3.12 -m venv .local/python
.local/python/bin/python -m pip install -r app/solver/position15/requirements.txt
make solver
make frozen
make pages
```

- `make web` 运行 147 项单测、严格类型检查、根路径生产构建、题库断言、30 项模拟交互和离线缓存检查。通过后可把 `app/dist/` 里的内容发布到 Netlify 的 `gto-record-sl` 项目。ZIP 中的 `index.html` 应位于顶层。
- `make audit` 使用合成数据重现已知缺陷，输出用于诊断，不能作为通过标志。`make solver` 核对保存证据、适配器与逐路径贡献。`make frozen` 在临时目录重建固定续局的原生 OpenSpiel 翻牌核验。两者均不启动全树求解。
- `make pages` 先验收 Web，再为 GitHub Pages 的 `/GTO-record-SL/` 路径重新生成 `app/dist` 并模拟离线缓存。`make check` 合并 Pages、求解证据与固定续局复核。构建会清空 `app/dist/`，请将要保留的 ZIP 放在仓库顶层 `dist/`。两种构建依次执行，发布到 Netlify 前用根路径构建。
- 推送相关代码到 `main` 后，GitHub Actions 自动执行 Web、交接数值复查、路径与准入审计、Pages 构建及离线模拟。通过后仅发布 `app/dist`，也支持手动触发。仅更新文档不触发发布。
- 复核原始交接包时，将 `CHECK_DIR` 设为已有空目录，运行 `git archive 461e155 app | tar -x -C "$CHECK_DIR"`，再执行 `node "$CHECK_DIR/app/handoff/check.mjs" integrity`。原校验表对应 919 个交接文件。发布版保留了原校验表，调整了蓝白默认主题、署名、macOS 模块导入和两个托管平台的资源路径及离线缓存。
