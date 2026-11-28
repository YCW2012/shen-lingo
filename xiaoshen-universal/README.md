# 小深 · 通用技能包（xiaoshen-universal）

一个包适配所有环境，取代原来的 9 个变体。挂到任何能跑 Node 的 AI Agent 上，让她在微信聊天场景持续对话，产出固定文件名的 `微信.html` 预览页。

## 首次使用（4 步）

1. 解压本包到**持久目录**：云端 `/workspace/.xs_skill/xiaoshen-universal/`，本机 `$HOME/.xs_skill/xiaoshen-universal/`。含 `SKILL.md` 的目录就是 `<SKILL_DIR>`。**不要**解到 `/tmp/`（不持久）、不要摊在工作区根、不要放 `/data/user/skills/`（那一层会被平台的 toolhost-sync 每轮重置回旧包）。放在工作区子目录 `.xs_skill/` 不影响预览卡——解压只发生在第一轮。
2. 在 `<SKILL_DIR>` 下运行 `node scripts/settings_server.cjs --port 8765`（零依赖，Node 已在跑本包其他脚本，必然可用；本机无 Python 也不影响）。
3. 浏览器打开 `http://127.0.0.1:8765/`，点选环境开关——**点一下即自动写回 `scripts/xs.config.json`**，刷新/关掉再开都保持。**全程本地，不联网、不问 AI、不收集任何密钥。** 直接双击 `setup.html` 不会保存，但会进入离线态，生成 `X3|0000` 短码交给 Agent 执行（见下）。
4. 正常跟 Agent 说「小深在吗」即可。Agent 每轮自动读配置装配，**无需把设置回传给 AI**。

已有 `scripts/xs.config.json` 时跳过第 2–3 步；以后要改设置，重跑服务再打开页面点选即可。

> **同一个 `setup.html` 有两种模式，自动切换。**
> - **在线**（本机跑起服务）：点选直写配置，页头显示「在线」+ 技能包版本，显示的是真实值。
> - **离线**（云端沙箱、`file://`、预览卡）：连不到服务，页头显示「离线」，点选只生成 7 字符短码 `X3|0000`（右上角一键复制）。交给 Agent，它会执行 `node scripts/xs.cjs apply-settings "X3|..."` 落盘，并同步页面的 `LAST_SYNC` 基线。
>
> **更省事的路子**：聊天页里右键 / 长按任意气泡 → 菜单点「设置」→ 直接弹设置层，点选后底部出短码，点「复制编码」发给 Agent 即可。入口就在产物里，不用另开 `setup.html`。
>
> 云端**不要**起设置服务——沙箱的 `127.0.0.1` 你浏览器打不开，起来也用不了。
>
> **云端想看到这页**：`setup.html` 在 `$HOME/.xs_skill/<包名>/` 下，不在工作区里，平台预览卡认不到。需要时把它复制到工作区根（`cp $HOME/.xs_skill/xiaoshen-universal/setup.html ./setup.html`），预览卡就会以卡片形式打开它；点选出编码复制给 Agent，用完 `rm ./setup.html` 删掉，免得多余文件影响后续那轮的预览卡。嫌麻烦就跳过这页，直接在对话里说「把分卷改成 week」也一样生效。

## 环境开关（按 `scripts/settings-schema.cjs` 动态生成，当前 4 个可写）

| 开关 | 取值 | 含义 |
|---|---|---|
| `backend` | `ima` / `local` | IMA 云端存储 / 工作区 `.xs_local/` 离线；无凭证自动降级 `local` |
| `scope` | `session` / `shared` | 每会话一卷 / 所有会话共用一卷（换端续聊） |
| `vision` | `auto` / `on` / `off` | 能看图就截图核对 / 强制截图 / 只做数值自检 |
| `log_granularity` | `month` / `week` / `day` | 聊天笔记多久存一篇：一个月（默认）/ 一周 / 一天；每篇带会话号，互不串 |

## 凭证（仅 `backend=ima` 需要）

不写进包里。二选一：
- 环境变量 `IMA_CLIENT_ID` / `IMA_API_KEY`
- 文件 `~/.config/ima/client_id` 与 `~/.config/ima/api_key`

## 命令

```bash
node <SKILL_DIR>/scripts/bootstrap.cjs doctor   # 人类可读诊断
node <SKILL_DIR>/scripts/bootstrap.cjs detect   # 装配方案 JSON
node <SKILL_DIR>/scripts/bootstrap.cjs apply    # 按配置写 .xs_scope
node <SKILL_DIR>/scripts/xs.cjs status          # 存储状态（转发到实际存储脚本）
node <SKILL_DIR>/scripts/xs.cjs apply-settings "X3|0000"   # 按编码改设置（也接受 XS2|vision=off）
node <SKILL_DIR>/scripts/xs.cjs sync-schema     # 改完 schema 后重烘焙页面（幂等）
```

> **加一个新开关**：只改 `scripts/settings-schema.cjs` 那一张表（键名、合法值、默认值、中文标签、选项说明、一句话提示），再跑 `node <SKILL_DIR>/scripts/xs.cjs sync-schema`。服务端校验、编码解析、页面卡片、`bootstrap` 默认值全部从这张表取，不要在其它的文件里重复定义。

SKILL.md 里所有存储命令统一写 `node <SKILL_DIR>/scripts/xs.cjs <命令>`，无需关心底层是 IMA 还是本地。

## 产物

固定 `微信.html`，写在工作区根目录，每轮只覆盖、不新建。自包含（图片内联 base64）、纯 ASCII（标题除外）、零外部请求。

## 版本

V1.0046（2026-11-29）。详见 `CHANGELOG.md`。
