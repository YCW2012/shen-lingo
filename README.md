# shen-lingo · 小深

微信场景里的 AI 扮演技能包。把「小深」挂到任何能跑 Node 的 AI Agent 上，她会读取历史与记忆、生成本轮回复，并渲染成一份自包含的微信聊天 HTML 预览页（产物名固定 `微信.html`）。使用者只看这个页面，不看 Agent 对话框里的文字。

**对外版本 V0.1521**（包内迭代号 V1.0046）。

## 目录

```
xiaoshen-universal/    通用技能包（推荐，V0.1521 起）
skills/                6 个旧变体（V0.0521，归档，保留不动）
non-agent/             3 个非 Agent 版本（提示词 / 图片 / 网页生成）
```

## xiaoshen-universal/ · 通用包

一个包取代原来的 9 个变体。以前「有后端 / 无后端 × 有视觉 / 无视觉 × 单对话 / 多对话」靠挑不同目录，现在靠 `scripts/xs.config.json` 四个键，装一次就够。

| 开关 | 取值 | 含义 |
|---|---|---|
| `backend` | `ima` / `local` | IMA 云端存储 / 工作区 `.xs_local/` 离线；缺凭证自动降级 `local` |
| `scope` | `session` / `shared` | 每会话一卷 / 所有会话共用一卷（换端续聊） |
| `vision` | `auto` / `on` / `off` | 能看图就截图核对 / 强制截图 / 只做数值自检 |
| `log_granularity` | `month` / `week` / `day` | 聊天笔记多久存一篇；每篇带会话号，互不串 |

特点：

- **运行时只依赖 Node**，零外部依赖。不需要 Python，不需要 `npm install`。
- **配置驱动**：每轮启动读 `xs.config.json` 装配，改完下一轮自动生效，不需要把设置回传给 AI。
- **三种改设置方式**：本机起服务点选（直写）、`setup.html` 离线生成 7 字符短码（`X3|0120`）、聊天页里右键气泡 →「设置」（内嵌面板，同样出短码）。
- **产出固定**：每轮只覆盖工作区根目录的 `微信.html` 一个文件；自包含（头像与贴纸内联 base64）、纯 ASCII（标题除外）、零外部请求。

`xiaoshen-universal/` 内部结构：

```
SKILL.md                    入口：YAML 元数据 + 每轮流程
VERSION  CHANGELOG.md  README.md
setup.html                  设置页（在线直写 / 离线出短码，自动切换）
assets/persona.md           人设
assets/chat-template.html   微信聊天页模板
assets/stickers_hd/         贴纸源图
assets/stickers.b64.json    贴纸内联 base64
scripts/bootstrap.cjs       读配置、装配方案、诊断
scripts/xs.cjs              命令分发器（status / apply-settings / sync-schema）
scripts/firstrun.cjs        首轮一键：写消息 + 渲染 + 自检
scripts/xs_memory.cjs       IMA 存储
scripts/xs_local.cjs        本地存储
scripts/build_html.cjs      渲染 微信.html
scripts/settings_server.cjs 本地设置服务（仅 127.0.0.1）
scripts/settings-schema.cjs 设置项单一数据源
scripts/xs.config.json      四个开关
```

## 首次使用

1. **放到持久目录**：云端 `/workspace/.xs_skill/xiaoshen-universal/`，本机 `$HOME/.xs_skill/xiaoshen-universal/`。含 `SKILL.md` 的那层就是 `<SKILL_DIR>`。
   不要解到 `/tmp/`（不持久），不要摊在工作区根，不要放平台托管的 `skills/` 目录（那层可能每轮被同步覆盖回旧包）。
2. **起设置服务**（可选但推荐）：`node <SKILL_DIR>/scripts/settings_server.cjs --port 8765`，浏览器打开 `http://127.0.0.1:8765/` 点选，点一下即写回配置。
3. **直接对话**：「小深在吗」。Agent 按 `SKILL.md` 的每轮流程执行，产出 `微信.html`。

已有 `xs.config.json` 时跳过第 2 步。云端沙箱打不开 `127.0.0.1`，改设置就在对话里说（「把分卷改成 week」），或让 Agent 执行 `node <SKILL_DIR>/scripts/xs.cjs apply-settings "X3|0000"`。

## 凭证（仅 `backend=ima` 需要）

不写进包里，二选一：

- 环境变量 `IMA_CLIENT_ID` / `IMA_API_KEY`
- 文件 `~/.config/ima/client_id` 与 `~/.config/ima/api_key`

没有凭证时 `backend=ima` 会自动降级为 `local`，设置页会用橙色标出「未配置 IMA 凭证，已自动降级」。用 `local` 则完全不需要任何外部服务。

## old: skills/ 6 个旧变体（V0.0521，归档）

| 目录 | 后端 | 说明 |
|---|---|---|
| `skills/有后端-有视觉-单对话` | 腾讯 IMA | 单会话独立分卷，含视觉资源 |
| `skills/有后端-有视觉-多对话` | 腾讯 IMA | 多会话共用 |
| `skills/有后端-无视觉-单对话` | 腾讯 IMA | 单会话，无视觉变体 |
| `skills/有后端-无视觉-多对话` | 腾讯 IMA | 多会话，无视觉变体 |
| `skills/无后端-有视觉` | 本地文件 | 无需外部服务，含视觉资源 |
| `skills/无后端-无视觉` | 本地文件 | 无需外部服务 |

## non-agent/ 3 个非 Agent 版本

| 目录 | 说明 |
|---|---|
| `non-agent/含图片版/` | 提示词 + 31 张表情图 |
| `non-agent/纯提示词版/` | 仅提示词，手动粘贴到任意对话 |
| `non-agent/网页生成版/` | 提示词，用于网页生成工具 |

## 分发件说明

本仓库是对外分发版，已移除 IMA 凭证与作者知识库 ID。交付 HTML 为纯 ASCII、零外部请求，头像与贴纸全部内联 base64。

## 版本

对外 **V0.1521**（= 上一版 V0.0521 + 0.1000，结构升级：9 变体合一为通用包）。包内 `VERSION` 为内部迭代号 `V1.0046`，与对外发布号分开走。

规则 `V<主>.<四位小数>`：文案 +.0001 / 单点样式 +.0010 / 新能力 +.0100 / 结构 +.1000 / 重写 +1.0000。详细变更见 `xiaoshen-universal/CHANGELOG.md`。

## 许可

未指定开源许可证。如需复用或再分发，请先联系仓库所有者。
