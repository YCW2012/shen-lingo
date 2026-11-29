# 变更记录 · shen-lingo

本文件记录**对外发布版本**。包内迭代号（如 `V1.0046`）见 `xiaoshen-universal/CHANGELOG.md`。

规则 `V<主>.<四位小数>`：文案 +.0001 / 单点样式 +.0010 / 新能力 +.0100 / 结构 +.1000 / 重写 +1.0000。

## V0.1521（2026-11-29）· 通用包上线

上一版 `V0.0521` 是 9 个变体（6 个 Agent 包 + 3 个非 Agent 版本）。本版把它们合成一个通用包 `xiaoshen-universal/`，对外发布号从 `V0.0521` +0.1000（结构升级）。

**结构**

- 9 变体合一：以 `scripts/xs.config.json` 四个开关取代「挑目录」——`backend`（ima / local）、`scope`（session / shared）、`vision`（auto / on / off）、`log_granularity`（month / week / day）。
- 旧 `skills/` 6 格与 `non-agent/` 3 版归档保留，不再更新。
- 新增 `scripts/settings-schema.cjs` 作为设置项单一数据源；服务端校验、编码解析、页面卡片、`bootstrap` 默认值全从该表生成。
- 新增 `scripts/settings_server.cjs`（本地设置服务，只监听 127.0.0.1）与两态 `setup.html`（在线直写 / 离线出短码）。

**能力**

- 零依赖：只跑 Node，不需 Python、`npm install`。
- 设置入口三个：本机服务点选直写、`setup.html` 离线短码、聊天页右键「设置」内嵌面板。
- 编码从 `XS1`（定长）→ `XS2`（k=v）→ `X3`（7 字符位置码），加键不必改解析器。
- 云端可用：无 IMA 凭证自动降级 local，记忆落工作区；修复 `firstrun` 在 local 后端必挂、month 粒度聊天卷识别不到两个 bug。

**仓库文档**

- 根 `README.md` 按 github-ops 规范重写：3 段 intro、收益式 Features、Recent Updates、badge 行、产品截图。
- 新增 `LICENSE`（MIT © 2026 YCW2012）与 `SECURITY.md`。

---

## V0.0521（2026-11-15）

9 个变体的最后版本：6 个 Agent 格（有后端/无后端 × 有视觉/无视觉 × 单对话/多对话）+ 3 个非 Agent 版本（含图片版 / 纯提示词版 / 网页生成版）。该版本及其更早历史保留在 `skills/`、`non-agent/` 与 `成品/_归档/`，不再维护。
