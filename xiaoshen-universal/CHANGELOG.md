# 变更记录 · 小深通用技能包（xiaoshen-universal）

## V0.2622（2026-12-13）

- **readlog 卷上限 12 → 30**：卷按「月 × 会话」增长，12 卷很快撞顶，撞顶后更老的卷读不到（测试端 13 卷丢 1 卷）。30 卷约够 2.5 年单会话历史。
- **回执补 `volumes_skipped` / `cap_hint`**：真撞顶时明确告知跳过了几卷，不再静默丢数据。
- **days 模式提前停止**：已越过 cutoff 就停，避免为一天历史拉 30 卷。
- 版本 V0.2612 → **V0.2622**（修 bug +0.0010）。

## V0.2612（2026-12-13）

- **firstrun 自动对齐版本锚**：收到包后自动 `protocol` 检查，落后就 `protocol sync` 写入 `XSVER|VERSION`，解决「store 未标记 → need_upgrade 永远 true」的问题。幂等：已一致则不写。
- 输出 JSON 增加 `protocol` 字段（`ok` / `synced` / `from` / `to`）。
- 版本 V0.2602 → **V0.2612**（修 bug +0.0010）。

## V0.2602（2026-12-13）

- **修 migrate 不跟 backend 走**：`xs.cjs migrate` 之前默认迁本地，IMA 后端下也迁 local，导致两边数据不一致。现在优先级：显式 `--ima`/`--local` > `bootstrap detect` 的 backend > 兜底 local。
- local 后端调 migrate 时显式带 `--local`，语义明确。
- 版本 V0.2592 → **V0.2602**（修 bug +0.0010）。

## V0.2592（2026-12-13）

- **修旧格式迁移记录不升级**：`loadMap()` 检测到 v1 的 `items` 数组时，按 `ima:` 前缀拆成 `{local:[], ima:[]}` 并**立即落盘**（之前只转内存，dry-run 不写，文件永远停在旧格式）。
- 升级后文件带 `upgraded_from: "v1(items)"` / `upgraded_at` 便于追溯。
- 版本 V0.2582 → **V0.2592**（修 bug +0.0010）。

## V0.2582（2026-12-13）

- **迁移记录按后端分区**：`.xs_migration.json` 改 `{local:[], ima:[]}` 结构，local 与 IMA 各记各的，不再互相误判「已迁移」。旧格式自动归类升级。
- **local 后端补 `folders` 命令**：与 IMA 后端同形，local 模式也能核对目录树。
- 版本 V0.2572 → **V0.2582**（新能力 +0.0010）。

## V0.2572（2026-12-13）

- **修 autoMigrate 走错后端**：ima 后端现在带 `--ima` 迁移，不再只迁本地。
- **新架构根目录保障**：firstrun 无条件确保 `知识库 A/shen-lingo/联系人/联系人 A` 存在（不看迁移记录，缺了就补建）。
- **修 mkdir 分隔符**：带空格的层级名用 `/` 分隔，避免「知识库 A」被拆成「知识库/A」。
- 版本 V0.2562 → **V0.2572**（新能力 +0.0010）。

## V0.2562（2026-12-13）

- **修致命 bug**：`xs_memory.cjs` 用了 `XP`（xs_paths）却漏了 `require`，任何 IMA 命令都报 `XP is not defined`——这是测试端收到包后 IMA 毫无变化的真正原因。
- **firstrun 自动迁移**：脚本开头自动检测旧架构并迁移，回执在输出 JSON 的 `migration` 字段；不依赖 Agent 记得跑 `migrate`。
- **强化自举规则**：示例去掉 `--say`（纯更新轮零台词）；写明办结回执在 Agent 对话框、页面只留 sys 提示。
- 版本 V0.2552 → **V0.2562**（新能力 +0.0010）。

## V0.2552（2026-12-13）

- **架构统一**：IMA 与本地两端都按 `ima号-知识库目录结构.drawio` 的同一套逻辑存储；`xs_paths.cjs` 分类表扩到 8 类（人格配置/记忆/会话数据/朋友圈/回收站/AI产出/上传文件图片/对话数据）。
- **架构覆盖与迁移**：新架构完全覆盖旧架构，旧 ID / 数据搬到新架构对应位置（`.xs_migration.json` 记录映射，幂等、不删旧数据）。新增 `xs.cjs migrate [--dry] [--ima]`。
- **更新回复改位置**：纯更新轮——页面只画更新标志、零台词；办结回执改在 Agent 对话框里回一句。
- 版本 V0.2542 → **V0.2552**（新能力 +0.0010）。

## V0.2542（2026-12-12）

- **IMA 侧改真目录树**：实测 `create_folder` 可用且支持 `folder_id` 嵌套，推翻旧结论「IMA 无目录 API」。
- **新增 `mkdir` 命令**：`node xs.cjs mkdir 会话-s3f2a1 人格配置`，逐级建目录，幂等（同名已存在则复用），路径缓存落 `.xs_folders.json`。
- **`save` 支持分类**：`save <文件> 会话-s3f2a1 记忆`，自动建目录并把文件落进最深一层；不带分类仍落「小深」根（旧行为不变）。
- **新增 `folders` 命令**：递归列出知识库真目录树（文件夹/文件计数）。
- **分工明确**：对话流水仍走**笔记**（有真追加语义，且笔记不能放进知识库文件夹）；产出文件（记忆 md、上传文件、AI 产出）走**知识库真目录**。
- 版本 V0.2532 → **V0.2542**（新能力 +0.0010）。

## V0.2532（2026-12-12）

- **新增存储路径规范** `scripts/xs_paths.cjs`：一套逻辑路径，两端不同落地——本地是真目录树，IMA 是笔记标题（IMA 无目录 API）。
- **本地后端落真实目录树**：`<联系人>/会话数据/<年>/<月|周|日>/记录.md`，对齐 `ima号-知识库目录结构.drawio`；`log.json` 保留为索引，读取逻辑不变。
- **IMA 后端标题加分类段**：`202612 会话数据·会话-s3f2a1 摘要`，旧标题格式继续兼容读取。
- **兼容三种分卷**：`log_granularity` = month / week / day，只影响「会话数据」下的层级深度。
- **新增 `tree` 命令**：输出当前目录树（本地后端读盘，含文件大小）。
- 版本 V0.2522 → **V0.2542**（新能力 +0.0010）。

## V0.2522（2026-12-06）

- **文档**：版本规则改为「单号走到底」——测试号 = 官网号 = Release tag，发版时整个文件夹直接挪到官网层，不重算版本号。
- **文档**：增量刻度整体压小，让版本号缓慢连续：文案/样式 `+0.0001`｜新能力 `+0.0010`｜结构 `+0.0100`｜里程碑 `+0.1000`。
- **文档**：`官网分类.drawio` 重画成单线五步发版流程，删掉「重算版本号」节点。
- 本次为纯文档改动（`+0.0001`），无功能变更。

## V0.2521（2026-12-06）· 通用包正式发版

> 测试期的中间版本（有 bug / 不完整）全部归档进 `历史版本/`，不作为对外版本号。

### 结构级变更（+0.1000）

- **新增 `assets/chara/`**：19 张角色设定图（四视图 7 / Q 版 6 / 手办风 6），附 `manifest.json` 索引。原图 54MB 压到 1.1MB。
- **新增 `scripts/update_check.cjs`**：GitHub 更新检查，按周期限流 + 本地缓存。
- **设置项从 5 个增至 7 个**：新增 `update_check`、`update_channel`；X3 编码由 8 字符变 10 字符，旧码自动补默认值。

### 新能力（每项 +0.0100）

1. **设置页重做**：全屏铺满、整页滚动，每项带可视化示例，右下角「待保存」。无改动时显示灰色「无改动」并禁用；改动基线固定为 HTML 烘焙值，关掉再开也不会误判为已保存。
2. **聊天页内设置面板重做**：同样的全屏 + 示例 + 待保存；关闭按钮为圆形叉号，与「待保存」同排右对齐。
3. **数据全量迁移**：`backend` 在 ima ↔ local 间切换时自动整份搬运记忆卷 + 聊天卷（幂等去重）；`scope` 切 shared 时自动把旧会话卷并进共享卷。手动补搬 `xs.cjs sync`。
4. **系统提示条**：版本更新显示「已更新到 V1.xxxx」（版本号蓝字），设置更改显示「设置已更改」（全灰）。写 `sys` 字段即可，风格同微信系统提示。
5. **定时更新检查**：查 `YCW2012/shen-lingo` 的 release/tags，默认每天一次；首次只建基线不误报（包内 `V1.xxxx` 与 GitHub `v0.xxxx` 是两套编号）。断网/限流静默。
6. **角色形象与出处**：persona.md 写入官网 https://shen-lingo.pages.dev/ 与开源仓库 https://github.com/YCW2012/shen-lingo；生图必须以 `assets/chara/sheet-*` 为准，不许凭空想象长相。

### 修复

- **凭空回复**：`firstrun.cjs` 带 `--sys` 但无 `--say` 时不再默认塞「在的。」等招呼语——用户只发包/只改设置时，她一句话都不说。SKILL.md 新增「何时该开口」判据表，persona.md 同步。
- **`writelog` 丢字段**：两端归一化原来会丢掉 `sys`（系统提示）与 `f`（文件卡片），导致写了也渲染不出来。
- **IMA 转义**：消息内层 `{` 被存成 `\{`，`parseLog` 解析失败 → 提示条读不回。`looseParseLog` 补 sys/pay 容错抽取。
- **`c` 字段被吞**：抽正文用 `lastIndexOf('"')`，会把后面字段一起吞进来，渲染成乱码气泡。改正则精确匹配。
- **聊天消息不再居中**：收到贴屏幕最左、发出贴最右，浏览器拉宽不留白；气泡上限 640px。
- **`scope` 假生效**：只写 `xs.config.json` 但运行时读 `.xs_scope`，设置页显示改了实际没改。现在同步落盘。

## V1.0146（2026-12-05）

- **新能力：双主题切换**。`theme` 开关进设置页/页内设置面板：`wx`（微信深色皮，默认）/`aiyu`（爱语 Material 3 暗色皮）。皮肤以 `assets/theme-aiyu.css` 覆盖注入单模板，不改模板骨架，消息结构/删除/多选逻辑两主题共用。
- **新能力：设置跨端同步**。`cfg push` 把设置写进 IMA 固定卷「小深·设置-YYYYMM」（base64 行避开 markdown 转义，不带会话号）；`cfg pull` 白名单校验后回填本地并刷新设置页基线。local 后端同形读写 `.xs_local/config.json`。
- **兼容**：X3 编码从 4 位变 5 位（新增 `theme`）；旧 4 位编码按默认值补齐并在回执里报 `padded_from_defaults`，不判失败。

## V1.0046（2026-11-29）· 聊天页内设置面板 + schema 支持只读项 + plan/doctor 动态化

**新增：聊天页里直接改设置**
- 气泡右键 / 长按菜单新增「设置」项。点开是设置层：可写项分组、只读项单列、底部显示短码 + 「复制编码」。
- 点选即更新短码（如 `X3|0120`），复制后发给 Agent，由它跑 `apply-settings` 落盘；下一轮重新生成的页面读 `xs.config.json`，面板默认值跟着变。
- **纯前端**：不写文件、不发请求、不起服务，只用 `data-*` 里的 ASCII 数据算下标。所有中文文案放 HTML（构建期实体化）+ 按钮 `data-label/data-done/data-fail`，脚本内零中文字面量——`<script>` 不解码实体，写中文进去会变乱码串。
- 实测：`--log` 构建后 `ascii_only:true`、`non_ascii_outside_title:0`；headless 点「设置」→ 点 vision=off + scope=shared → 编码变 `X3|0120`、选中态正确；该码回灌 `apply-settings` 后重建页面，`data-cur` 变 `ima,shared,off,month`。

**新增：schema 支持只读项（type: 'readonly'）**
- `settings-schema.cjs` 顶层加 `type` 字段：`select`（默认，可写）| `readonly`（只读展示）。
- 只读项**不进 `ORDER`**（不占 X3 位序）、**不进 `KEYS`/`DEFAULTS`**（POST 直接 400）、**不写配置**。加只读项不会让已有短码失效。
- 首批只读项：`artifact`（产物文件名，红线固定）、`kb_folder`（IMA 知识库目录）。
- `setup.html` 里只读项单独一张「只读信息」卡，灰色色标、不可点、不进 X3。实测 POST `artifact` / `kb_folder` 均 400 `unknown key`。

**修复**
- **`plan` / `doctor` 不再是手写四键**：`plan` 新增 `settings`（每个可写项的实际生效值，backend 含降级后的值）与 `readonly`（只读项当前值），全部按 `SETTINGS_SCHEMA.ORDER` 遍历生成；`doctor` 输出同样按 schema 动态渲染，配置值 ≠ 实际值时标 `[实际 …]`。实测加第 5 键后 `plan.settings` 自动带上它。
- **`detectPlan()` 漏字段**：`settings_server.cjs` 只挑了几个字段返回，`plan.settings` / `plan.readonly` 到页面就没了。补上后页面「实际运行」与只读项才有数据。
- **页面「实际运行」改为逐键对比**：原来只判 backend，现在遍历 `plan.settings`，任何键的实际值与配置值不一致都补一个橙色 chip。
- **字符数说错**：`X3|0120` 是 **7 字符**（3 + 键数），此前文档与注释写「9 字符」，6 处已改。长度公式写进注释：`3 + 可写键数`。
- **「4 个键」硬编码说法**：README 标题、`setup.html` 注释、`settings_server.cjs` 头部注释改为「按 schema 动态生成 / 当前 N 个」，不再写死数字。
- **X3 宽度防护**：`sync-schema` 检查每个键的取值个数，超过 10 个就告警「该键请改用 `XS2|k=...`」——位置码一位十进制最多表示 0-9，第 11 个值压不进去。

**实测**
- `sync-schema` 返回 `keys` / `readonly` / `warnings`；只读项提示「不进 X3、不写配置」。
- `doctor` 输出：四个可写项 + 两个只读项（标 `[只读]`）+ KB ID + 凭证 + 装配方案。
- 在线态 `GET /api/config` 的 `plan.settings` = `{backend:ima,scope:session,vision:auto,log_granularity:month}`，`plan.readonly` = `{artifact:微信.html,kb_folder:小深}`。
- 三级审核：版本四处一致、11 个 `.cjs` 语法通过、凭证 0 命中。

## V1.0045（2026-11-28）· 短码 X3（7 字符）+ 右上角一键复制 + 设置页可视化

**新增：超短编码 `X3|0000`**
- 页面不再生成 `XS2|backend=ima;scope=session;vision=auto;log_granularity=month`（53 字符），改生成 7 字符的 `X3|0120`：每位是 `settings-schema.cjs` 里 ORDER 顺序对应的取值下标。加键后位数自动变长，解析端按 `ORDER.length` 校验。
- `apply-settings` 三种格式并存：`X3|0000`（最短，页面默认）、`XS2|k=v;k=v`（可只给要改的键）、`XS1|a|b|c|d`（旧格式）。X3 校验位数、纯数字、下标越界，任一不过报错且不改文件。
- 实测：`X3|1120` → `local/shared/off/month`；位数少一位 / 下标 9 / 非数字三种错误各有明确中文提示。

**新增：右上角一键复制**
- 页头右侧加「复制编码」按钮，只在该离线态且有改动时出现（在线态点选即存，不需要复制）。
- 复制内容是「短码 + 一行可执行命令」，粘给 AI 直接能跑。

**修复**
- **保存后「实际运行」不刷新**：`POST /api/config` 原来只回 `config`，页面只在首屏 GET 时设 `state.plan`，所以点「IMA 云端」后徽章变「已保存」、配置 chip 变了，但「实际运行」还停在旧值，得刷新才对。现在 POST 一并回 `plan`（重跑 `detect`）与 `version`，页面跟着更新。实测无凭证环境：`backend=ima` 时 `plan.backend=local / fallback=local`，POST 切 `local` 后变 `fallback=null`。
- **`bootstrap` 白名单写死**：`loadConfig()` 里四个 `['...'].includes()` 常量不读 schema，给 `log_granularity` 加 `hour` 后 `apply-settings` 写得进、`detect` 静默回落 `month`。改为遍历 `settings-schema.ORDER` 用 `KEYS[k].includes()` 校验。实测加 `hour` 后 `config` 与 `plan` 都保住了 `hour`。
- **默认值方向相反**：schema 里 `backend` 默认 `local`、随包 `xs.config.json` 是 `ima`，删掉配置会静默跑本地。schema 默认改 `ima`（没凭证时 bootstrap 仍会降级 `local`，页面会标出来）。
- **基线里的旧值不再渲染成怪值**：`clone()` 除缺键/null 外，值不在 `schema.values` 里也回退默认。

**视觉**
- 当前值区从纯文字行改成色块 chip 网格（4 个配置 + 1 个「实际运行」chip，降级时橙色）。
- 选项左侧加选中圆点：未选灰点、选中绿点带光晕，不靠边框颜色也能看出选了哪个。
- 卡片标题左侧加分组色条（storage 蓝 / behavior 绿）。
- 三项的行在 ≥480px 时等分三列，不再「两项一行、第三项孤零零占半行」；<480px 两列。
- 选项说明文案压短（如「能截图就核对，否则算数值」），三列下不折三行。
- 降级原因单独一行写清「未配置 IMA 凭证，已自动改用本地存储」，不只给一个「已降级」。

**实测**
- 离线态 520px 截图：三项同排等宽、说明两行内、右上角按钮出现、编码 `X3|0120`。
- 在线态 520px 截图：右上只有状态徽章、5 个 chip、无重叠。
- `POST /api/config` 返回 `plan` + `version`；`bootstrap` 读 schema 白名单。
- 三级审核：版本四处一致、10 个 `.cjs` 语法通过、凭证 0 命中。

## V1.0044（2026-11-28）· 修 sync-schema 误报、加键后 undefined、XS1 段数写死、默认值两套

**修复**
- **`sync-schema` 把「已经是最新」当失败**：原用 `next === html` 判失败，刚解压的原始页面第一次跑就报「找不到烘焙块」并退出 1，已同步过的再跑第二次同样报错。改为先 `test` 真有没有烘焙块，找不到才失败；找到了但内容一致就返回 `changed:false` 且退出 0。实测连跑三次：首次 `changed:true`，后两次 `changed:false`，三次都退出 0。
- **加键后离线页显示 `undefined`、且误报「与上次同步值一致」**：`clone()` 直接用 `LAST_SYNC`，新键不存在就渲染 `undefined`。两处兜底：`sync-schema` 用 schema 默认值补齐 `LAST_SYNC` 缺失键（返回 `baseline_filled`），`clone()` 对 `undefined/null` 回退到 schema 的 `d`。实测加第 5 键 `fold_days`：`baseline_filled:["fold_days"]`，页面渲染五卡、`undefined` 可见区 0 次、新键默认高亮 3 天。
- **XS1 兼容在 5 键下崩**：段数写死 5，循环却按 `ORDER.length` 取值，加键后读 `parts[5]` 为空报「取值不合法：」。改为 `ORDER.length + 1`，错误文案动态。实测 5 键时正确要求 6 段，六段编码可正常落盘。
- **默认值有两套**：`settings-schema.cjs` 里 `backend` 默认 `local`，`bootstrap.cjs` 里默认 `ima`，删掉配置后页面显「本地离线」而实际跑「IMA 云端」。`bootstrap` 的 `DEFAULTS` 改为 `Object.assign({kb_id,kb_folder,artifact}, schema.DEFAULTS)`。实测删掉 `backend` 键后 `config.backend` / `plan.backend` / `store_script` 三者一致为 `local`。

**调整**
- **警告色滥用**：`.note` 原用 `var(--warn)`，四张卡各一条橙色文字，警告语义被普通说明占用。改 `var(--sub)` 中性色。
- **卡片 4 丢副标题**：`buildCards()` 只拼 `label`，「聊天笔记分卷」少了「多久存一篇」。schema 增 `sub` 字段，渲染成 `<h2>…<small>sub</small></h2>`。
- **无 JS 兜底**：卡片全由 `buildCards()` 注入，脚本不跑整页只剩标题。加 `<noscript>` 提示（需 JS，或起服务后访问 127.0.0.1）。
- **README 补 `sync-schema`**：命令段列出 `apply-settings` 与 `sync-schema`，并写明「加新开关只改 schema 一张表」。

**实测**
- `sync-schema` 三次幂等、`baseline_filled` 正确、XS1 段数随 schema 变、bootstrap 默认值与 schema 一致。
- 在线态回归：badge、版本号、实际运行行、四项高亮、4 卡 4 note、副标题、可见区 0 个 `undefined`，全部正常。

## V1.0043（2026-11-28）· 修 520px 三列挤压；设置项收敛为单一数据源

**修复**
- **520px 下三列挤压**：`.row` 的 `grid-template-columns` 基准从 `minmax(110px,1fr)` 改回 `minmax(150px,1fr)`。原值在 520px（预览卡常见宽度）会排成三列、每列约 146px，「一个月一篇」被折成两行、「关闭」的说明挤成三行。改后落到两列（每列约 223px），640px 以上才三列。实测 520px 截图：单行不折断、说明完整。
- **XS2 重复键静默生效**：`XS2|vision=on;vision=off` 原来后者覆盖前者、不报错。改为直接 `重复键：vision` 并退出 1，文件不动。实测确认。

**重构**
- **设置项收敛为单一数据源 `scripts/settings-schema.cjs`**：原来加一个键要同时改 `settings_server.cjs` 的 `KEYS`/`DEFAULTS`、`xs.cjs` 的 `ORDER`、`setup.html` 的 `ORDER`/`LABEL`/`TEXT` 五处，必然漂移。现在整张表（键名、合法值、默认值、中文标签、选项说明、一句话提示、分组）只写一份，服务端 `require` 它，命令端读它的 `ORDER`。
- **页面卡片改为按表生成**：`setup.html` 里四张手写卡片（含每个选项的说明文字）全部删掉，换成 `<div id="cards">` + `buildCards()` 按 `SCHEMA` 渲染；`ORDER`/`LABEL`/`TEXT` 由表派生，`clone()` 不再硬编码四个键名。
- **新增 `node scripts/xs.cjs sync-schema`**：把表烘焙进页面的 `var SCHEMA = [...]` 单行块（离线态没有网络，只能内嵌）。幂等，跑两次 md5 不变。加开关的正确流程变成：改 schema → 跑 sync-schema → 完。

**实测**
- 离线态：4 张卡按表生成，选项说明与底部提示都在，点选编码 `XS2|backend=ima;scope=shared;vision=off;log_granularity=month`，改动对照「对话作用域：单对话 → 多对话」正常。
- 在线态：badge「在线 · 点选即保存」、版本号 V1.0043、「实际运行」行、四项高亮、复制按钮按态隐藏，全部正常。
- 520px 截图：两列、不折断。

## V1.0042（2026-11-22）· 修复降级判定恒假、出厂假时间戳；编码格式升级为 XS2

**修复**
- **降级警示永远不出现**：`setup.html` 原判断 `p.backend_fallback && p.backend_fallback !== p.backend`，但 `bootstrap.cjs` 降级时把 `plan.backend` 与 `plan.backend_fallback` 都赋成 `"local"`，条件恒为假。后果：`backend=ima` 且无凭证时页面显示「实际运行 IMA 云端」，既无警示色也无「已自动降级」——正是本版要消灭的「显示的和跑的不一样」。改判 `p.backend_fallback` 是否非空。实测（空 HOME 模拟无凭证）：出现 `warnv` 橙色警示 + 「本地（未配置 IMA 凭证，已自动降级）」。
- **出厂假时间戳**：`LAST_SYNC_AT` 原写死 `"2026-11-22 20:51"`，没跑过 `apply-settings` 的人一打开离线页就看到假信息。出厂改空串（显示逻辑已有「有值才显示」）。实测离线态标题只剩「上次同步值（离线，读不到真实配置）」。
- **初始化空框**：`.now` 初始为空时仍占一块带边框圆角区，520px 首屏留一条空条。加 `.now:empty{display:none}`。

**新增／变更**
- **编码格式升级为 `XS2|k=v;k=v`**：原 `XS1|backend|scope|vision|log_granularity` 是五段定长，加第 5 个键必然废掉。XS2 按 `k=v` 解析，可扩展、可只给要改的键（`XS2|vision=off` 即可）。`apply-settings` 同时兼容旧 XS1，页面一律生成 XS2。校验仍走 `settings_server.cjs` 的 `KEYS` 白名单，未知键 / 非法值 / 段无等号 / 空设置全部报错且不改文件。以后加键只需在 `KEYS`、`DEFAULTS`、页面 `ORDER` 各加一行，解析器不用再动。
- **README 补云端入口**：`setup.html` 在 `$HOME/.xs_skill/<包名>/` 不在工作区根，平台预览卡认不到。写明「需要时复制到工作区根由预览卡打开，用完删掉」。
- 文档与命令速查示例全部换成 XS2。

**实测**
- `apply-settings` 8 项全过：XS2 全四项 / 只改一项 / 未知键 / 非法值 / 段无等号 / 空设置 / XS1 兼容 / XS1 段数错。
- 页面：离线态编码 `XS2|backend=ima;scope=shared;vision=off;log_granularity=month`；空时间戳不显示；降级警示出现。

## V1.0041（2026-11-22）· 修键盘、修 500 误报、页面显示实际运行值

修复（`+0.0010`）。V1.0040 收口了架构，但自己带进来几处「修 A 坏 B」，本版补齐。

- **键盘彻底修好**：上版做了 roving tabindex（选中 `0`、其余 `-1`），但 `keydown` 只认 Enter/空格——未选中项永远拿不到焦点，按回车调的还是原值。改为全部 `tabindex="0"`，Tab 逐个可达，Enter/空格触发。
- **配置损坏不再误报「服务不可达」**：GET 返回 5xx 时先读响应体，进独立的「配置读取失败」态，横幅原样念出服务端错误（如 `Expected double-quoted property name in JSON at position 17`）并提示修文件或让 AI 重建；`AbortError` 才算「服务无响应」。
- **页面显示「实际运行」值**：`/api/config` 增返 `plan`（由 `bootstrap.cjs detect` 实测得来：`backend` / `backend_fallback` / `store_script` / `credentials`）。配置写 `ima` 但缺凭证时，页面明写「本地（未配置 IMA 凭证，已自动降级）」并用警示色——把「显示的和跑的不一样」这条彻底堵住。
- **基线时间戳**：`apply-settings` 额外写 `LAST_SYNC_AT`，离线态显示「最后同步 2026-11-22 20:51」，不再是无年代的旧值；返回值新增 `baseline_synced`，写页面失败会如实报 `false`。
- **文案与模式对齐**：页首说明按态切换（在线「下一轮对话自动生效，不用重开对话」/ 离线「复制给 AI 后才真正生效」），不再一句通吃。
- **三列不再 2+1**：`.row` 由 flex 改 `grid repeat(auto-fit,minmax(110px,1fr))`，520px 下三个选项等宽同排、同行卡片自动等高。
- **文档口径统一**：`SKILL.md` description 删掉「云端直接改 xs.config.json」，改为指向 `apply-settings`；命令速查补 `apply-settings`；README 第 3 步删「不要直接双击」，改为说明双击会进离线态生成编码。

## V1.0040（2026-11-22）· 设置页合成一页两态，编码改由脚本执行

结构调整（`+0.0100`）。上一版做出了离线设置页 `设置.html`，但它和 `setup.html` 同名同皮、服务只托管后者、v1.0033 的包里也没有它——等于多了一个看得见用不上的页面。本版合并。

- **一页两态**：`setup.html` 启动先探 `GET /api/config`。通了进「在线」态——点选直写、页头显示「在线 · 点选即保存」+ 技能包版本、当前值读自真实配置；不通（`file://` / 预览卡 / 服务没起）自动转「离线」态——点选只生成 `XS1|...` 编码，页头与横幅都写明「读不到真实配置」。
- **删除 `设置.html`**：不再保留两份同名页面，唯一入口就是 `setup.html`。
- **新增 `node scripts/xs.cjs apply-settings "XS1|ima|session|auto|month"`**：校验段数与四段取值、原子写 `xs.config.json`、**同时刷新 `setup.html` 里的 `LAST_SYNC` 基线**。配置落盘从此由脚本确定性执行，不再让 Agent 读一句自然语言去改 JSON。
- **`LAST_SYNC` 语义改准**：原 `CURRENT` 被当成「当前生效」显示，离线时必然显示假值。改名 `LAST_SYNC`，离线态明确标注「上次同步值（离线，读不到真实配置）」；在线态完全不用它，只信服务返回值。
- **修复制兜底**：原实现 `removeChild` 之后才回调失败提示，用户看到「请手动选」但页面上没有可选对象。改为失败时把文本框留在页面中央、选中内容，失焦后再移除。
- **状态分层**：`--err` 终于用上——保存失败走红色横幅并明确写「这次改动没有写进配置文件」，离线提示走黄色，在线成功走绿色。
- **无障碍**：选项补 `role="radio"` / `aria-checked` / `tabindex`，支持 Enter/Space，加 `:focus-visible` 焦点环。
- **信息语言统一**：当前值区改用中文（「IMA 云端 · 单对话 · 自动 · 一个月一篇」），不再直接暴露 `ima/session/auto/month` 键名；离线态新增「从 X → Y」改动对照。
- **输出区常驻**：不再 hidden，无改动时显示「与配置文件一致」/「没有待发送的改动」，避免用户以为页面坏了。
- **实测**：`apply-settings` 合法编码落盘 + 基线同步、非法值 400 且不改文件、段数不足报错；页面离线态（file://）显示离线徽章与中文值；在线态（起服务）读到 V1.0040 与真实四项、底部只剩「与配置文件一致。」

## V1.0033（2026-11-22）· 文档：把云端实测结论写进 SKILL.md / README

文案修正（`+0.0001`）。云端跑通后回看文档，有两处会把后来的人带进坑：

- **`SKILL.md` 第 41 行还残留 `python scripts/settings_server.py`**（V1.0030 只改了 description 与正文两处，漏了这一处）。云端没有 Python，照做必挂。改为 `node scripts/settings_server.cjs`。
- **云端路径写的是 `/tmp/xiaoshen/`**，实测 `/tmp` 不持久、下一轮就没了。改为 `/workspace/.xs_skill/<包名>/`，并写明三条禁放：`/tmp/`（不持久）、工作区根（文件太多）、`/data/user/skills/`（被 toolhost-sync 每轮重置回旧包）。
- **补「云端怎么改设置」**：云端沙箱打不开 `127.0.0.1`，不要起设置服务；用户在对话里说要改哪项，Agent 直接改 `scripts/xs.config.json`，下一轮 `detect` 生效。SKILL.md 第 2 步与 README 均补此分支。
- **修正「不要解在工作区」的旧说法**：实测解在 `/workspace/.xs_skill/` 子目录，`firstrun` 报 `side_effects_in_workspace=[]`，预览卡正常——解压只发生在第一轮，不影响「本轮单文件变更」判定。旧说法会把包逼到会失忆的 `/tmp`。

## V1.0032（2026-11-22）· 修复：firstrun 在 local 后端下必挂

单点修复（`+0.0010`）。`firstrun.cjs` 把存储脚本写死成 `xs_memory.cjs`（IMA 专用），`sid`/`writelog`/`readlog` 三处都调它。而云端沙箱普遍没有 IMA 凭证（`client_id=false / api_key=false`），`bootstrap` 会把 `backend=ima` 自动降级 `local`，此时 `xs_memory.cjs` 因缺 `kb_id` 和凭证直接报错，**整条「一条命令出页面」的链路在第一环就断**。TRAE 云端实测即为此现象。

- **修法**：firstrun 启动时先跑 `bootstrap.cjs detect`，取 `plan.store_script`（`scripts/xs_memory.cjs` 或 `scripts/xs_local.cjs`），三个调用点改用它。两者命令面同形，替换无副作用；bootstrap 异常时回退旧行为。
- **产物新增诊断字段** `store_script`，一眼能看出本轮走的是 IMA 还是本地。
- **实测（本机强制 `backend=local`，cwd 在独立工作区）**：第 1 轮 `ok=true` / 90.8KB / ASCII 纯 / Trae 标记正确 / `messages=3`；第 2 轮不同内容累加到 5；第 3 轮完全重复被去重仍为 5；`.xs_local/log.json` 落点与内容正确；`side_effects_in_workspace=[]`，只动 `微信.html` 一个文件。
- **顺带说明**：`xs_local` 的存储根取 `process.cwd()`，云端 cwd 变了 `.xs_local` 就跟着变（实测从 `/vergepass/.xs_local` 漂到 `/workspace/.xs_local`）。要钉死位置可设 `XS_LOCAL_DIR`。

## V1.0031（2026-11-21）· 修复：month 粒度聊天卷识别不到（readlog 读空）

单点修复（`+0.0010`）。`xs_memory.cjs::matchLogNote` 的正则是 `^\d{4}(?:-W\d{2})?(?:-[A-Za-z0-9]+)?\s\S`，周期键只认了 4 位。但 `log_granularity` 默认 `month`、周期键是 `YYYYMM`（6 位），标题实为 `202611-s48dc84a0 闲聊`，`\d{4}` 吃完 `2026` 后卡在 `11`，整条匹配失败。

后果（默认配置下必现）：

- `listLogVolumes()` 过滤后返回空 → `readLogAcross()` 直接 `return null` → **readlog 永远读空**，她下一轮就失忆；
- `writelog` 找不到已有卷 → **每轮都 `import_doc` 新建一篇**，一天能攒出几十篇笔记（IMA 又不能批量删）。

修复：`^\d{4}(?:\d{2}|-W\d{2})?(?:-[A-Za-z0-9]+)?\s\S`，`\d{4}` 后允许再跟 2 位数字。8 条用例全过：`202611-sXX 闲聊`、`202611 闲聊`、`2026-W47-sXX 闲聊`、`1121-sXX 闲聊`、`1121 闲聊`、旧式 `小深·聊天记录-202610-…` 均命中；`2026年总结`、普通标题不误命中。

## V1.0030（2026-11-21）· 修复：设置服务改为 Node，无 Python 环境也能用

修复（`+0.0100`，替换运行时，用户需重装）。实测 TRAE 环境**没有 Python**（`python --version` 无结果，`where python/py` 全空），V1.0020 的 `settings_server.py` 在那里根本起不来，设置页点选链路直接断在第一环。

- **新增 `scripts/settings_server.cjs`**：Node 零依赖（只用内置 `http`/`fs`/`path`），功能与 Python 版完全对齐——`GET /` 托管设置页、`GET /api/config` 只回 4 项、`POST /api/config` 白名单校验 + 原位改值 + 原子写、未知键/非法值 400、64KB 请求体上限。端口占用时给 `--port 8766` 提示。
- **删除 `scripts/settings_server.py`**：Node 是本包硬依赖（`xs.cjs`/`build_html.cjs` 均需 Node），一定存在；保留 Python 版只会让 Agent 选错实现。
- **文档同步**：SKILL.md（description + 正文 2 处）、README、`setup.html` 指引全部改为 `node scripts/settings_server.cjs`。版本锚升 V1.0030。
- **自测 13 项全过**：启动 / GET 页面 / GET 配置 / POST 落盘 / 字段保留 / 无 .tmp 残留 / 非法值 400 / 未知键 400 / 空体 400 / 错误请求不改文件 / 刷新回填。

## V1.0020（2026-11-21）· 新增：本地设置服务，点选即存、无需回传 AI

新能力（`+0.0100`）。多包合一后设置项变多，此前 `setup.html` 要手点「下载配置」再手动放文件；改为本地服务自动写回，用户点选开关即落盘，下一轮 AI 直接读配置文件生效，**不用再把设置回传给 AI**。

- **新增 `scripts/settings_server.py`**：仅监听 `127.0.0.1`、仅读写同目录 `xs.config.json`；`GET /` 托管设置页、`GET /api/config` 读 4 项、`POST /api/config` 原位改值（其它字段与顺序原样保留）。未知键/非法值 400 拒绝，原子写防写坏。
- **重写 `setup.html`**：4 组开关点击即 POST 保存，右上角显示保存状态；加载即 GET 当前值；`file://` 直接打开时阻止并给指引。无 localStorage / Cookie / 外部请求。
- **文档同步**：SKILL.md / README 安装步骤改为「跑服务 → 开页面点选」，版本锚升 V1.0020。
- **凭证零进包**：页面与 JSON 均不含任何密钥，服务只写 4 个开关键。

## V1.0010（2026-11-21）· 新增：聊天笔记分卷粒度可调

新能力（`+0.0100`）。IMA 不能批量删笔记，一天一篇会攒出几百篇、清理极麻烦。

- **新增第四开关 `log_granularity`**：`month`（默认，一个月一篇）/ `week`（一周）/ `day`（一天）。`setup.html` 第 4 组可选，配置写进 `xs.config.json`，经 `xs.cjs` 以 `XS_LOG_GRAN` 传给存储脚本。
- **聊天笔记标题带会话号**：`202611-s48dc84a0 闲聊`，不同 Agent 会话各写各的篇，不再串到一起（此前标题只有 `MMDD 标题`，多会话会混）。
- **同周期追加到同一篇**：按「周期键+会话号」前缀认，不按轮新建；改粒度后旧篇仍可读，历史不丢。
- 修 `writelog` 里前缀正则的转义 bug。
- 记忆卷仍一月一篇，不受影响。

## V1.0000（2026-11-21）· 里程碑：9 变体合一

结构级重写（`+1.0000`）。原来的 9 个变体（6 个 agent + 3 个非 agent）合并为一个自适应通用包。

- **三处环境开关**，由 `scripts/xs.config.json` 驱动：
  - `backend` = `ima`（腾讯 IMA）/ `local`（工作区 `.xs_local/` 离线）；无凭证时 `ima` 自动降级 `local`。
  - `scope` = `session`（每会话一卷）/ `shared`（共用一卷，换端续聊）。
  - `vision` = `auto`（Agent 能看图则截图核对）/ `on` / `off`。
- **`setup.html`**：浏览器打开即生成配置（纯前端、无 fetch / XHR / WebSocket、不收集凭证），下载 `xs.config.json` 放到 `scripts/`。
- **`bootstrap.cjs`**：`detect`（装配方案 JSON）/ `apply`（按配置写 `.xs_scope`）/ `doctor`（人类可读诊断）；只查凭证存在性、不读值、不联网。
- **`xs.cjs` 存储分发器**：SKILL.md 全部命令统一走它，按配置转发到 `xs_memory.cjs` / `xs_local.cjs`（命令同形），无凭证自动降级。
- **脱敏**：删除 SKILL.md 末尾 `<!-- IMA-CREDENTIALS -->` 明文 Key 块；凭证只从环境变量 / `~/.config/ima/` 读。
- 保留母版 V0.0521 全部能力：赞赏码贴纸、页面内菜单、红包/转账硬规格、纯 ASCII 交付。

> 以下为合并前母版（agent/有后端-有视觉-单对话）的历史记录。

## V0.0521（2026-11-15）· 本轮改动
- **新增「赞赏码」贴纸**（`+0.0100` 新能力）：`assets/stickers_hd/赞赏码.jpg` + `stickers.b64.json` 增加 `赞赏码` 键；消息 `{ "r": "shen", "s": "赞赏码" }` 渲染为小深本人的赞赏码卡片贴纸（二维码 + 「小深 的赞赏码」）。纯内联 base64，零外部请求。

## V0.0421（2026-11-14）· 本轮改动
- **修复：右键/长按菜单交互后显示未还原微信**（`.0010` 单点样式）：聊天区加 `user-select:none` + `-webkit-touch-callout:none`，从根上禁止气泡文字被选中，右键/长按不再残留蓝底选区高亮。
- 菜单显隐、多选进/退出时统一 `clearSel()` 清掉原生残留选区；实测右键→删除后 `getSelection()` 为空、`menuOn=false`、被删条 `display:none`。

## V0.0420（2026-11-14）· 本轮改动
- **长按菜单新增「复制 / 多选」纯前端能力**（`+0.0100` 新能力）：沿用 V0.0410 的本地链路，不碰 IMA、不发网络请求、不写凭证。
- **复制**：菜单「复制」把该条气泡文字（表情包取 `aria-label`）写入剪贴板；`file://` 系源下 `navigator.clipboard` 可能不可用，已用 `document.execCommand('copy')` 兜底。
- **多选**：菜单「多选」进入选择态（行右上角勾选圈，点选切换），底部条出现「复制(N) / 删除(N) / 全选 / 取消」；批量复制按行拼接选中文字，批量删除把选中各条写入 `xs.deleted.v1.<会话号>`（等同逐条单删）。多选态下不弹菜单，点行即切换。
- **修一个隐藏 bug**：消息指纹原把 `row.className` 计入，多选临时类 `xs-sel` 会污染 `apply()` 重算时的 key，导致批量删漏删 / 误删；已在指纹里剥掉 `xs-sel`，key 跨 `apply()` 稳定。
- `SKILL_VERSION` 同步 V0.0420。

## V0.0410（2026-11-14）· 本轮改动
- **新增「页面内删除」纯前端能力**（`+0.0100` 新能力）：右键或长按气泡 → 菜单「删除这条 / 恢复全部 / 取消」→ 隐藏该条并写 `localStorage`，重新打开预览卡仍保留；带 4 秒撤销。用户无需回传删除码、Agent 不参与。
- 依据 2026-11-14 云端探针：`origin = sale-remote-file://remote-files`（**全局共享，不按会话隔离**）、脚本可执行、`localStorage` 跨重新打包可读回、无异常。故 key 固定为 `xs.deleted.v1.<会话号>`，会话号取自 `location.href`。
- 消息指纹 = 行类型 + 可见内容 + 同内容序号；删空时间段时连时间线一起收起，折叠条「N 条」按可见数更新。
- **红线新增第 15 条**：凭证禁注入 HTML、页面禁 `fetch` / 直连 IMA / 起服务。云端曾把明文 apiKey 写进 `微信.html`（`window.xsima`）并加 `--ima-config`，该文件会随 zip 上传泄露；本地包从未有此改动。
- 动态页方案正式作废：页面直连 IMA 被 CORS 挡死；沙箱 Node 服务（3000/3008）本身能跑、16000 网关带 `x-target-port` 能转发 GET/POST，但浏览器导航加不了自定义头、注册接口全 401（token 只在 `agent-tool-host` 内存）、客户端无端口预览入口。三个条件均不可控。
- `SKILL_VERSION` 同步 V0.0410。

## V0.0400（2026-11-08）· 本轮改动
- **卡片名乱码真因：`<title>` 被实体化**（`+0.0100` 输出契约改动）。平台预览卡标题取的是文档 `<title>`，**不是文件名**；`build_html.cjs` 整篇 `toAsciiEntities()` 把 `<title>微信</title>` 转成 `<title>&#x5FAE;&#x4FE1;</title>`，卡片就原样显示那串实体。V0.0390 改文件名无效，因为真正被读的是 title。
- 修法：实体化之后**回填标题** `<title>${esc(title)}</title>`（UTF-8 原字），文件统一用 `utf8` 写。文档头有 `<meta charset="utf-8">`，不会乱码。
- 验收口径变更：`ascii_only` 改为「除 `<title>` 外无非 ASCII」（新增 `non_ascii_outside_title`），另加 `title_utf8` 字段。**不要**为了 `ascii_only:true` 又把标题转成实体。
- SKILL.md 硬约束第 8 条、红线第 8 条、第 4 步自检描述同步改写。
- `SKILL_VERSION` 同步 V0.0400。

## V0.0390（2026-11-08）· 本轮改动
- **卡片标题固定「微信」**：确认卡名直接取文件名，产物名一律 UTF-8 真名 `微信.html`，**禁止**把文件名实体化成 `&#x5FAE;&#x4FE1;.html`（实测会原样显示成那串乱码）。`firstrun` 里把 `ARTIFACT_NAME` 提为单一定义并加注释，防后人再动。
- **正文改为一句小深自己的话**（`+0.0100` 人设/交付改动）：不再固定输出「已生成预览（对话底部会自动出现预览卡片）」这句套话。改为当场现写 1 句、10~25 字、口吻是小深、**不得与页面里刚说的气泡重复**，可以随口、可以没营养；明令禁止说明性套话与路径/文件名。
- 首轮入口那条返回文案同步改写，不再指向套话。

## V0.0380（2026-11-08）· 本轮改动
- **找到不出卡的真因：写入方式**（`+0.0100` 流程改动）。云端 agent 直接查到平台日志：`[SnapshotBridge] touched files query completed ... requested_turn_count=17, file_count=0` —— 文件确实生成了，但**客户端只登记 Write / Edit 工具改过的文件**，`build_html.cjs` 走 shell 执行 node 写盘，从不进入变更记录。所以既没有「N 个文件已更改」，也没有预览卡。
- **新增出卡开关：渲染完用 Edit 碰一次**。模板第 2 行固定输出 `<!-- xs-touch -->`，每轮渲染后由 agent 用 Edit 改成 `<!-- xs-touch <时间戳> -->`，让本轮 `file_count` 从 0 变 1。形状与原「首行 Trae 标记」相同，不破坏首行 `<!-- Generated by Trae Work -->`。
- 第 4 步、第 8 步、红线 13 全部改写；**新增红线 14「没有 Edit 就没有卡片」**。
- 「预览卡怎么来的」小节重写为单文件判定 + Edit 登记两条铁律，并附排查顺序（落点 → 首行标记 → 本轮有无 Edit）。
- `assets/chat-template.html` 加第 2 行 `<!-- xs-touch -->`。
- `SKILL_VERSION` 同步 V0.0380。

## V0.0370（2026-11-08）· 本轮改动
- **按「程序判定」重写预览卡逻辑**（用户实测结论）：只改 1 个文件 → 出预览卡；改多个文件 → 只显示「已生成 N 个文件」摘要，不出卡。此前 SKILL 里「主动交付」的表述方向错了，已删除/改写。
- **技能包改为解压到工作区外**（`/tmp/xiaoshen/` 或 `$HOME/.xs_skill/`）：解压产生几十个文件变更，是首轮不出卡的真正原因。
- **`firstrun` 不再落 `.xs_session`**：会话号改由环境变量 `XS_SID` 注入（种子取工作区绝对路径，同工作区多轮稳定），临时文件全部留在系统临时目录，本轮工作区只出现 `微信.html` 一个变更。
- 自检新增 `side_effects_in_workspace` / `card_hint`，直接告诉调用方「本轮是否只改了一个文件」。
- 新增「预览卡怎么来的（程序判定，不是话术）」小节；红线 13 改为中性表述。
- `SKILL_VERSION` 同步 V0.0370。

## V0.0360（2026-11-08）· 本轮改动
- **修 `firstrun` 落点**（`+0.0001` 逻辑修正，同批随 V0.0350 一起发）：实测包解压到 `./xiaoshen/` 后 agent 在该子目录里跑脚本，产物成了 `workspace/xiaoshen/微信.html`，平台只认工作区根，于是文件明明生成了、右侧仍空白。
- 新规则：产物目标目录若正好是技能包根目录（含 `SKILL.md` 那层），**自动上提一级**写到工作区根；技能包本身就解在工作区根时不上提（`isWorkspaceRoot` 防误伤）。
- 自检新增 `in_workspace_root` / `moved_from_pkg_dir` / `out_dir`，`ok` 同时要求落点合格；`deliver` 文案区分「落点错」与「文件不合格」。
- SKILL.md 入口第 4 步与红线 13 补落点要求。

## V0.0350（2026-11-08）· 本轮改动
- **新增 `scripts/firstrun.cjs` 一键出页**（`+0.0100` 新能力）：实测旧对话里 agent 只回一句「已生成预览」而**没有落文件**（连 diff 卡都没有），右侧自然空白。`firstrun` 一条命令串起 `sid → writelog → readlog 2000 → build_html`，把 `微信.html` 写到当前工作区根目录，并自检字节数 / 首行 Trae 标记 / 纯 ASCII，`ok:false` 直接退出码 1。
- **入口第 4 步改为跑这条命令**，不再让 agent「自己按 8 步走」——步骤越短，偷懒空间越小。
- **红线新增第 13 条**：没有落盘文件（>1KB）就不许说「已生成预览」。
- `SKILL_VERSION` 同步 V0.0350。

## V0.0340（2026-11-08）· 本轮改动
- **新增「收到技能包 = 唯一入口」四步自举**（`+0.0100` 流程改动）：实测把新包丢进旧测试对话时，agent 被上文遗留的 preview / marker / deck 测试话题带偏，产出 `preview-deck.html` 而非 `微信.html`，右侧预览显示「文件不存在或已被删除」。新规则要求：解压定位 `<SKILL_DIR>` → `status` 自检 → **丢掉上文所有测试话题** → 按首次对话直出 `微信.html`。
- **产物名白名单**：只认 `微信.html`；`preview-*.html` / `web-preview.html` / `index.html` / `deck.html` 等自造名按本轮失败处理（平台预览卡只认工作区根目录的 `微信.html`）。
- 红线新增第 12 条（产物名），原第 11 条（凭证）保持不动。
- `SKILL_VERSION` 常量同步到 V0.0340，版本锚随之生效。

## V0.0330（2026-11-06）· 本轮改动
- **新增 `protocol` 命令 + 版本锚**（`+0.0100` 新能力/流程改动）：解决「skill 更新后旧对话仍按旧措辞跑」的担忧。规则锚随 `read` 每轮返回并拼进 `content` 末尾，旧对话**无需重发 skill、无需新开会话**，下一轮即拿到最新版规则；`protocol sync` 把版本锚写进 store（幂等）。
- **优先级写死**：`protocol` 规则 > SKILL.md 正文 > 对话上下文残留旧措辞。新增「更新与重载」章节说明三层等价（数据外部 / 逻辑磁盘 / 规则注入）。
- **存储键冻结**：知识库、卷名前缀、sid 派生、`.xs_local` 路径跨版本不变，旧数据不失联。
- **更新范围约定**：自本版起只更新 `成品/自己用/`，官网层冻结不跟版；发布时由 `tmp/_publish_self_to_site.py` 从自用层派生并脱凭证。
- 明确**不做**包内 GitHub 自动自覆盖（云端技能目录常只读，运行中改自身指令不可靠），版本检测放在人这一侧。

## V0.0320（2026-11-06）· 本轮改动
- **预览卡交给平台自动出**：Trae/TIE 云端沙箱对写入工作区根目录的 `微信.html` **自动生成对话底部的预览卡片**（点卡片走内网网关 `remote-sandbox://<session>/workspace/微信.html?explorerUrl=…` 打开，可用）。渲染器产出的 HTML 首行已带 `<!-- Generated by Trae Work … -->` 标记，是触发条件之一。
- **正文彻底不输出链接/文件名**：删掉「`预览页：微信.html`」那行裸文件名——它在客户端只是一段点不动的蓝字，还容易让用户误以为能点。改为「正文可留白，或只说一句『已生成预览（对话底部会自动出现预览卡片）』」。
- **禁止 agent 自己起 HTTP 服务**：`python -m http.server` / `npx serve` 起的 `http://…` 地址在客户端同样点不动，纯属干扰；平台已有预览卡机制，不需要自建服务。
- **排查口径**：用户说「点了没反应」时，第一反应是确认文件落在工作区根目录、文件名是 `微信.html`、首行带 Trae 标记，而不是改交付话术或重跑。

（本条目覆盖 V0.0310 的「正文只留裸文件名」写法。）

## V0.0310（2026-11-01）· 本轮改动
- **文件只走 `f` 卡片**：用户这一轮带了文件，必须写成 `{ "r": "user", "f": { name, meta } }`，
  禁止用「（只发来一份说明，没说话）」这类旁白文字代替。一次多个文件 = 多条 `f`。
- **日期折叠条自动展开**：`chat-template.html` 监听 `scroll`，**向上滚动**且折叠条距视口下沿 400px
  以内时自动展开，一次只开一个并补偿滚动位置（往下翻不触发，不会一进来就摊平历史）；
  文字从「N 条 · 点击展开」精简为「N 条」。
- **折叠条去掉灰底胶囊**：改与时间戳同一行样式（12px / `--wx-time` / 居中），
  展开后整行降透明度、箭头翻转，不再是一个灰色按钮。
- **交付写法收紧**：正文只留 `预览页：微信.html` 裸文件名，禁止 `[微信.html](微信.html)`
  相对链接（客户端渲染成蓝字但点不动）；交付前必须 `ls -l` 自检字节数。

## 相对基线 V0.0210 的差异（2026-10-31）
- **新增对话模式：单对话**。`scripts/.xs_scope = session`。
- 每个 Agent 会话各占一卷聊天记录与记忆，互不合并。多开窗口即多卷，互不干扰。
- 与同版本的另一个对话模式包**内容完全相同**，仅 `scripts/.xs_scope` 一行之差。

## 相对基线 V0.0121 的差异（2026-10-30）
- 变体标识：`xiaoshen-agent-ima-vision`（有后端 + 有视觉）。
- **移除 SKILL.md 末尾的 IMA-CREDENTIALS 凭证块**：分发件不带 Key，凭证只走环境变量或 `~/.config/ima/`；同时改写「环境依赖」第 3 条与红线 11。
- 新增「视觉核对」小节（位置在 HTML 硬约束之后、红线之前）。
- 其余正文、模板、脚本与基线**逐字相同**。

---

# 更新日志 · 小深通用技能包（xiaoshen-general）

> 递增刻度见 `SKILL.md` 末尾「版本与更新规则」。**最新在最上面。**
> `VERSION` 是唯一权威，本文件只是它的说明。

## V0.0121 — 2026-10-04
**增量：+0.0010（单点样式）**

- **修掉「卡片已压暗、图标还亮着」**：已收款／已退还的转账卡，左侧圆环＋对勾原来是写死的 `#fff`，而卡片底色与文字都已经压暗，两者亮度对不上（用户 2026-10-04 截图圈出）。
- 用户给的真机参考图逐像素量：卡片包围盒 **251×87，与我的渲染完全同尺寸（1:1）**，可信。图里圆环平台色是 `rgb(199,154,106)` = **白 30% 叠在 `#af6e29` 上**，和卡片文字**完全相同**；我的渲染当时是 `rgb(255,255,255)`（纯白，103px 平台）。两张图的图标区并排比对见 `tmp/_icon_compare.png`。
- 改法沿用 `--pay-bg` 那套「一处定义、多处派生」：新增 `--pay-fg`（主前景，正常态 `#fff`／完成态 `rgba(255,255,255,.3)`）与 `--pay-src`（来源小字，`.8`／`.3`），都在 `.row .bubble.pay` / `.done` / `:has(.done)` 三处同权重定义。
- 转账图标描边由 `stroke="#fff"` 改成 **`stroke="currentColor"`**（圆环 1 处、待收款两杠 2 处、已收款对勾 1 处），颜色从 `.pay-ico{color:var(--pay-fg)}` 继承 —— 图标与文字从此共用同一个变量。
- 删掉原来那份「完成态逐条列 `.pay-amt/.pay-sub/.pay-title/.pay-src`」的规则：逐条列举正是漏掉 `.pay-ico` 的成因，现在由两个变量承担。
- **同源修复（打印模式）**：`@media print` 里卡片底是浅灰 `#f2f2f2`，但前景原样是白 —— 实测待领取卡是**白字白底、完全看不见**（文字与图标都不可见），完成态卡的图标同样还是白的。现在 `--pay-fg` / `--pay-src` 在打印块里也一起覆盖成 `#333` / `#666`。
- 验收（无头 Chrome 逐像素，`--force-device-scale-factor=1`）：屏幕模式 待领取卡 圆环＝文字＝纯白（alpha 1.0）；已收款卡 圆环 `rgb(199,153,105)` alpha `0.300` ＝ 文字同色，与真机参考 `rgb(199,154,106)` 一致；打印模式 8 张卡 圆环与文字同为 `#333`。
- 为什么是 `+0.0010`：只改前景取色来源 + 一组 CSS 变量，属于单点样式修正，没有新增能力、也没有改流程。

## V0.0111 — 2026-10-04
**增量：+0.0010（单点样式）**

- **修掉「尖角颜色与底色不一致」**：卡片底色收敛为唯一定义点 `.row .bubble.pay{--pay-bg:#e18d35}`（完成态 `#af6e29`），卡片本体与左右两侧小尖角统一取 `var(--pay-bg,#e18d35)`。此前两边各写一份颜色值，状态一多就会漏同步。
- `build_html.cjs` 新增 `payIsDone()`，按 `pay.status` 给气泡挂 `done` 类，尖角切色不再依赖 `:has()`；`?` 兼容分支保留，但 `:has()` 单独成条——与其它选择器写在同一列表里时，不支持 `:has()` 的浏览器会把整条规则丢掉。
- 顺带修掉同源问题：`@media print` 原来只把卡片底改成 `#f2f2f2`，尖角仍是深橙／深褐；现在改为覆盖 `--wx-bubble-*` 与 `--pay-bg` 变量，气泡底、文件卡底、支付卡底与全部尖角一起变浅。
- **尖角改由内联 SVG 绘制**：原先用 CSS `border` 画三角，45° 斜边被抗锯齿糊出一条「底色与背景色各半」的混色像素，在深色背景上就是尖角外沿那条深色描边 —— 即用户截图圈出的「尖尖颜色和底色不一致」。现在尖角是 4 个 1px 整数矩形拼成的阶梯，尖角像素只有两种颜色：底色本身与页面背景色，没有任何中间色。
- 尖角颜色改由 CSS 变量给 `fill`（卡片 `--pay-bg`、气泡 `--wx-bubble-*`、文件卡 `--wx-bubble-left`），与底色同源；左右两侧的形状由 `build_html.cjs` 直接生成互为镜像的整数坐标，不用 `transform:scaleX(-1)`（镜像重新采样会把抗锯齿带回来）。
- `build_html.cjs` 新增 `tailSvg()`，在四处气泡（左/右 × 支付卡 / 文字 / 文件）内各插入一枚 `svg.tail`；两种尖角都是 **4 宽 8 高、列高 2/4/6/8** 的阶梯，全部落在气泡外侧，位置与原边框三角一致（卡片离顶 13px、文字与文件气泡离顶 11px）。
- 形状用 4 个 1px 整数矩形拼，而不是 `<path>` 画三角：path 的尖端是「一个点」，光栅化取整时左侧那一列会被四舍五入掉（凸出只剩 3px）且左右不对称；整数矩形没有斜线，不依赖取整规则，凸出恒为 4px。
- **不需要 `shape-rendering="crispEdges"`**：整数矩形没有斜线可抗锯齿，加它是多余项。对照实验（同一页只多这一条声明，逐像素量）：加与不加**完全一致**，左右凸出都是 4px、剖面都是 2/4/6/8。旧版用 `border` / `<path>` 画斜边时它确实会连内容一起右移 1px（左侧凸出只剩 3px），那个结论**不适用于现在这套整数矩形**，别照旧结论去「修」。
- **验收证据（无头 Chrome，`--force-device-scale-factor=1`）**：屏幕模式与强制打印模式各跑一遍，覆盖 左/右 × 未领取卡片 / 已完成卡片 / 文字气泡 / 文件卡 共 10 组 —— 尖角外侧凸出**恒为 4px**，尖角那 4 列内除底色与页面背景外**无第三色**，总异常 0。成品页 `微信.html`（287 条、275 枚尖角、文档高 27433px）整页复检同为 0。
- 模板里 `.bubble::before`、`.bubble.pay::before`、`.bubble.file::before` 三组废弃的边框三角样式（含 `:has()` 版）一并删除，避免两套尖角同时存在。
- 为什么是 `+0.0010`：只动了颜色来源与一个状态类，属于单点样式修正，没有新增能力或改流程。

## V0.0101 — 2026-10-04
**增量：+0.0100（流程改动）**

- **对话产物名统一改成 `微信.html`**（原通用包 `小深微信聊天预览-<sid>.html` / 原云端包 `小深微信聊天预览.html`），两个包共用一个固定名，不再有其他命名。
- **每轮只覆盖 `微信.html` 的内容，不再产生新的对话 HTML**；工作或产出的其他内容（报告、图表、代码等）不受此限，照常新建。
- 通用包的会话隔离全部改由**卷名**（`小深·记忆-YYYYMM-<sid>` / `<MMDD> 标题`）承担，产物名不再携带 `-<sid>`；红线第 6 条、硬约束第 4 条、第 8 步落点与链接同步改写。
- 硬约束第 4 条补注：页面内消息仍严格追加，文件整体重写写进去的是全量历史——「覆盖文件」不等于「覆盖记录」。
- `xs_memory.cjs`：`sid` 命令新增常量 `ARTIFACT_NAME = '微信.html'`，`artifact_name` 恒为它，不再按作用域分支。
- 为什么是 `+0.0100`：改的是**交付流程与产物契约**（文件名 + 每轮覆盖策略），不是单点样式，也不是结构级分包。

## V0.0001 — 2026-10-04
**增量：起点**（拆分后的首个版本，不套用增量刻度）

- 从单包 `skillpkg_v15` 拆出，本包定位：挂到任何 AI Agent 上，只看生成的 HTML，每个 Agent 会话在 IMA 里各占一卷。
- `scripts/.xs_scope` = `session`
- `xs_memory.cjs` 新增包级作用域 `packageScope()`：读同目录 `scripts/.xs_scope`（`session` / `shared`），环境变量 `XS_SHARED=1/0` 可临时覆盖；文件缺失时按 `session`，与拆分前行为一致。
- `sid` 命令新增 `scope`、`scope_file` 字段；`artifact_name` 改为按作用域生成（共享模式不再拼 `-<sid>`）。
- 修正 `SKILL.md` 三处自相矛盾：第 4 步的产物名与第 6 / 8 步统一；`--title` 统一成 `微信`；第 4 步 `readlog` 补上 `xs_memory.cjs`（原命令根本跑不起来）。
- 版本管理落地：新增 `VERSION` 与 `CHANGELOG.md`，并写死四位小数的递增刻度。
