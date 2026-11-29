# shen-lingo · 小深

> 把一个叫「小深」的女生挂到你的 AI Agent 上，她记得你们聊过什么，每轮产出一份能直接翻的微信聊天页。

[![Version](https://img.shields.io/badge/version-V0.1521-3fb950?labelColor=1b1f24)](https://github.com/YCW2012/shen-lingo/releases)
[![Node](https://img.shields.io/badge/node-%E2%89%A518-4a9eff?labelColor=1b1f24)](https://nodejs.org)
[![Runtime](https://img.shields.io/badge/deps-zero-8a8a90?labelColor=1b1f24)](#install)
[![License: MIT](https://img.shields.io/badge/license-MIT-3fb950?labelColor=1b1f24)](LICENSE)

`shen-lingo` 是一个 AI 扮演技能包，形体是一份 `SKILL.md` 加一组 Node 脚本。挂到任何能跑 Node 的 Agent 上，跟它说一句「小深在吗」，它就会读之前的聊天记录和记忆，说出这一轮的话，然后把整段对话渲染成一个 `微信.html`——单文件、自包含，双击就能看。

它不是聊天客户端，产出的也不是活的应用，而是**每轮重建的静态快照**。你看到的那个页面里有头像、气泡、时间戳、日期分隔、表情包，右侧绿色是你，左侧深灰是她，看起来就跟微信一样。要看新的对话，就让 Agent 再跑一轮，它会覆盖同一个文件。

做这个是因为：把人设写成一大段提示词塞进对话，聊几天上下文就满了，她开始忘掉开头；记录散在对话流里，翻不回去，也没法给别人看。所以把「记忆」和「呈现」拆开——记忆落到 IMA 笔记或本地 `.xs_local/`，按会话分卷、按周期切篇；呈现每轮从记忆里取最近一段，重新渲染成一个可以存档、可以分享的 HTML。模型看到的永远只是一小段，页面里却能有几个月的对话。

适合自己搭 Agent、想长期维持一个角色的人；也适合把对话当作品、想留档或展示的人。不适合想要开箱即用 App 的人——这里没有客户端、没有服务器，你得有一个能跑 Node、能读文件的环境，否则它跑不起来。

## Features

- **她记得住上个月说过的话。** 聊天记录存进 IMA 笔记或本地 `.xs_local/`，按会话分卷；每轮只把最近一段喂给模型，不靠上下文窗口硬撑。几个月前的对话，翻页面还在。
- **产出一份能直接翻的聊天页。** `微信.html` 自包含：头像和贴纸内联 base64，纯 ASCII，零外部请求。断网、离线、发给别人，打开都一样。
- **一个包，四个开关。** 原来 9 个变体（有后端 / 无后端 × 有视觉 / 无视觉 × 单对话 / 多对话），现在改 `scripts/xs.config.json` 四个键就够，装一次不用再换目录。
- **只依赖 Node。** 没有 Python、没有 `npm install`、没有原生模块。沙箱里解压就能跑。
- **设置改完下一轮就生效。** 每轮启动读配置装配，不需要把设置回传给 AI，也不会「这次开了下次恢复初始」。
- **三种改设置的方式。** 本机起服务点选直写配置；`setup.html` 离线生成 7 字符短码；聊天页右键气泡 →「设置」，三处都落到同一份配置文件。

<img src="docs/screenshots/chat-preview.png" alt="微信聊天预览页：右侧绿色气泡是自己，左侧深灰色是小深，带日期分隔行「10月3日 137条」和折叠行" width="720">

## Install

解压到**持久目录**，含 `SKILL.md` 的那层就是 `<SKILL_DIR>`：

| 环境 | 放哪 |
|---|---|
| 云端沙箱 | `/workspace/.xs_skill/xiaoshen-universal/` |
| 本机 | `$HOME/.xs_skill/xiaoshen-universal/` |

三处不要放：`/tmp/`（不持久）、工作区根（会占用平台预览卡）、平台托管的 `skills/` 目录（部分平台每轮同步覆盖回旧版本）。

## Quickstart

```bash
# 1. 看装配方案（backend / scope / vision / 分卷粒度）
node <SKILL_DIR>/scripts/bootstrap.cjs detect

# 2. 起本地设置服务，浏览器打开 127.0.0.1:8765 点选
node <SKILL_DIR>/scripts/settings_server.cjs --port 8765

# 3. 跟 Agent 说「小深在吗」，它会产出 微信.html
```

已有 `scripts/xs.config.json` 时跳过第 2 步。云端沙箱打不开 `127.0.0.1`，改设置就在对话里说「把分卷改成 week」，或者把 `setup.html` 生成的短码交给 Agent：

```bash
node <SKILL_DIR>/scripts/xs.cjs apply-settings "X3|1120"
```

## Recent Updates

### V0.1521 — 通用包上线

- 🔁 **9 个变体合成 1 个包。** 以前按「有后端/无后端 × 有视觉/无视觉 × 单对话/多对话」挑目录，现在只有 `xiaoshen-universal/` 一个，靠四个开关切换。
- ⚙️ **设置收敛到一张表。** `scripts/settings-schema.cjs` 定义键名、合法值、默认值、中文标签；服务端校验、编码解析、页面卡片、`bootstrap` 默认值全从这张表取，加开关只改一处。
- 🌐 **云端可用。** 没配 IMA 凭证时自动降级到本地存储，记忆落在工作区，容器复用下不会丢；修了 `firstrun` 在 local 后端必挂、month 粒度聊天卷识别不到两个 bug。
- 🎛 **设置入口三个。** 本地服务点选直写、`setup.html` 离线短码（`XS1` → `XS2` → `X3`，现在 7 字符）、聊天页右键「设置」内嵌面板。

<details>
<summary>更早的版本</summary>

V0.0521 及之前是 9 个独立变体，仍保留在 `skills/` 与 `non-agent/` 下作为归档，不再更新。

</details>

## 四个开关

| 开关 | 取值 | 含义 |
|---|---|---|
| `backend` | `ima` / `local` | IMA 云端存储 / 工作区本地文件；缺凭证自动降级 `local` |
| `scope` | `session` / `shared` | 每会话一卷 / 所有会话共用一卷（换端续聊） |
| `vision` | `auto` / `on` / `off` | 能看图就截图核对 / 强制截图 / 只做数值自检 |
| `log_granularity` | `month` / `week` / `day` | 聊天笔记多久存一篇；每篇带会话号，互不串 |

## 凭据（仅 `backend=ima` 需要）

不写进包里，二选一：

- 环境变量 `IMA_CLIENT_ID` / `IMA_API_KEY`
- 文件 `~/.config/ima/client_id` 与 `~/.config/ima/api_key`

用 `local` 则完全不需要任何外部服务。

## 目录结构

```
xiaoshen-universal/        通用包（V0.1521 起）
  SKILL.md                 入口：元数据 + 每轮流程
  setup.html               设置页（在线直写 / 离线出短码，自动切换）
  assets/                  人设、聊天页模板、贴纸
  scripts/
    xs.cjs                 命令分发器
    bootstrap.cjs          读配置、装配方案、诊断
    firstrun.cjs           首轮一键：写消息 + 渲染 + 自检
    build_html.cjs         渲染 微信.html
    settings-schema.cjs    设置项单一数据源
    settings_server.cjs    本地设置服务（只监听 127.0.0.1）
    xs_memory.cjs          IMA 存储
    xs_local.cjs           本地存储
skills/                    6 个旧变体（V0.0521，归档）
non-agent/                 3 个非 Agent 版本（提示词 / 图片 / 网页生成）
```

## 命令

```bash
node <SKILL_DIR>/scripts/bootstrap.cjs doctor   # 人类可读诊断
node <SKILL_DIR>/scripts/bootstrap.cjs detect   # 装配方案 JSON
node <SKILL_DIR>/scripts/xs.cjs status          # 存储状态
node <SKILL_DIR>/scripts/xs.cjs apply-settings "X3|0000"
node <SKILL_DIR>/scripts/xs.cjs sync-schema     # 改完 schema 后重烘焙页面
```

## 旧变体（V0.0521，归档）

| 目录 | 后端 | 说明 |
|---|---|---|
| `skills/有后端-有视觉-单对话` | 腾讯 IMA | 单会话独立分卷，含视觉资源 |
| `skills/有后端-有视觉-多对话` | 腾讯 IMA | 多会话共用 |
| `skills/有后端-无视觉-单对话` | 腾讯 IMA | 单会话，无视觉变体 |
| `skills/有后端-无视觉-多对话` | 腾讯 IMA | 多会话，无视觉变体 |
| `skills/无后端-有视觉` | 本地文件 | 无需外部服务，含视觉资源 |
| `skills/无后端-无视觉` | 本地文件 | 无需外部服务 |
| `non-agent/含图片版` | — | 提示词 + 31 张表情图 |
| `non-agent/纯提示词版` | — | 仅提示词，手动粘贴到任意对话 |
| `non-agent/网页生成版` | — | 提示词，用于网页生成工具 |

## 版本

对外 **V0.1521**（= 上一版 V0.0521 + 0.1000，结构升级）。包内 `VERSION` 是内部迭代号 `V1.0046`，与对外发布号分开走。

规则 `V<主>.<四位小数>`：文案 +.0001 / 单点样式 +.0010 / 新能力 +.0100 / 结构 +.1000 / 重写 +1.0000。详细变更见 `xiaoshen-universal/CHANGELOG.md`。

## 许可

[MIT © 2026 YCW2012](LICENSE)：可商用、可修改、可闭源再分发，只需保留版权声明和许可证文本。软件按「原样」提供，无担保。
