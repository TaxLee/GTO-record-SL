# Pocket v1.8.0-alpha.1

**开发分支，仅阶段 A 和 B1。** [v1.7.0 稳定标签](https://github.com/TaxLee/GTO-record-SL/tree/v1.7.0) 和公开站点保持原版。下方站点链接指向稳定版。开发版在本地运行，尚未开展 B2。

[A 与 B1 测试报告](docs/TEST-v1.8-A-B1.md) · [B2 资源预算](docs/BUDGET-v1.8-B2.md) · [复算清单与公开路径](docs/evidence/b1/)

个人德扑账本、手牌复盘和赛后训练。可以只记整局输赢，也可以保存整桌流水、逐街重放关键手牌，用预先复核的题目练习决策。

**作者**　[Shuijin Li (@TaxLee)](https://github.com/TaxLee) · [shuijinli@outlook.com](mailto:shuijinli@outlook.com)

[打开 Pocket](https://taxlee.github.io/GTO-record-SL/) · [深筹码训练](https://taxlee.github.io/GTO-record-SL/#depth) · [数值报告](https://taxlee.github.io/GTO-record-SL/Pocket-Depth-1.7.html) · [使用手册](app/README.md)

**使用提醒**　站点公开，账本存在当前浏览器中。原站、本机开发地址和 GitHub Pages 不会自动同步。换地址前先在原站导出 JSON，在新地址预览并核对冲突。账本备份不含草稿、训练进度或本地策略。公开稳定版仍建议单窗口编辑，导入前结束编辑并备份，导入后刷新再继续。开发版遇到账本冲突时先导出待保存副本，重载后核对并选择性合并。训练进度另有失败重试与导出，暂不支持自动导入。不要把账本或备份上传到仓库。

[第一阶段审查报告](docs/REVIEW-v1.7.md) · [v1.8 分阶段开发计划](docs/PLAN-v1.8.md) · [验证与部署工作流](.github/workflows/pages.yml)

## 代码与证据

| 目录 | 内容 |
| --- | --- |
| [app/](app/) | 应用根目录，含[维护约定](app/AGENTS.md)、[v1.7 交接说明](app/HANDOFF.md)、npm 锁文件和隔离 QA |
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
make proof
make pages
```

- `make web` 运行 162 项单测、严格类型检查、根路径构建、题库断言和 50 项模拟交互。单独执行 `cd app && npm run build` 可生成根路径站点。
- `make audit` 使用合成记录输出诊断。`make solver` 核对保存证据、适配器与逐路径贡献。`make frozen` 在临时目录重建固定续局的原生 OpenSpiel 翻牌核验。`make proof` 复查历史文件、逐题证据与 B1 保留的运行摘要。上述命令均不启动完整求解。
- `make pages` 先验收 Web，再为项目路径重新生成 `app/dist` 并模拟离线缓存。`make check` 合并 Pages、求解证据、负例与固定续局复核。常规测试和 Pages 构建会依次重建同一个目录，请勿并行运行两次构建。
- 开发分支的验证工作流不发布站点。仅 `main` 分支能执行 Pages 上传和部署。普通报告更新不触发发布。完整求解由独立的 B1 工作流隔离执行。
- 原始交接基线可在干净目录运行 `git archive 16ee96c app | tar -x -C "$CHECK_DIR"`，再执行 `node "$CHECK_DIR/app/handoff/check.mjs" integrity`。先将变量设为已有空目录。当前工作树的部署差异见[报告](docs/REVIEW-v1.7.md#变更与边界)，原校验表保持不变。
