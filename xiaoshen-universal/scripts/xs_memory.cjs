#!/usr/bin/env node
'use strict';
/**
 * 小深 · IMA 记忆与聊天记录读写（云端技能包版）
 *
 * 设计依据（基于 ima-skill 实际接口能力）：
 *   - 知识库模块无「创建文件夹 / 追加 / 更新 / 删除」接口 → 不适合放每轮都变的状态
 *   - 笔记模块有 append_doc（真追加语义），无大小限制、即时可读 → 承载记忆与聊天记录
 *   - 知识库承载「她生成的成品文件」，可保存、可读取、可下载
 *
 * 双卷分工：
 *   - 小深·记忆-YYYYMM      ：压缩后的长期记忆（一条一行，供角色连续性）
 *   - 小深·聊天记录-YYYYMM  ：逐条原始对话（供渲染完整 HTML 气泡）
 *
 * 用法:
 *   node xs_memory.cjs status                环境自检（含当前会话号）
 *   node xs_memory.cjs sid                   打印会话号、隔离粒度与对应卷名/产物名
 *   node xs_memory.cjs read                  读取当前记忆卷全文
 *   node xs_memory.cjs write "<内容>"         追加一条记忆
 *   node xs_memory.cjs volumes               列出所有记忆卷
 *   node xs_memory.cjs search "<关键词>"      检索整个知识库
 *   node xs_memory.cjs kblist [文件夹名]      列出知识库内容
 *   node xs_memory.cjs save "<文件路径>"       上传文件到「小深」文件夹
 *   node xs_memory.cjs readlog [条数]         读取最近聊天记录（默认最近 200 条，跨卷回溯）
 *   node xs_memory.cjs readlog days <N>       按天数读取最近 N 天（跨卷回溯，默认 N=5）
 *   node xs_memory.cjs writelog "<JSON路径>"   把 JSON 数组里的消息追加进本月聊天记录
 *   node xs_memory.cjs logvolumes            列出所有聊天记录卷
 *   node xs_memory.cjs state                  读信任四通道 + 熟悉度
 *   node xs_memory.cjs state "P+2 C+1 fam+1"  按增量更新四通道并追加快照
 *   node xs_memory.cjs decay                  按时间衰减算出活跃记忆（w>=0.15）
 *   node xs_memory.cjs decay add "<内容>" [w]  新建带权记忆条目
 *   node xs_memory.cjs decay hit <id>         命中强化（权重 +0.1，上限 1.0）
 *   node xs_memory.cjs expect                 算各条期望的失望值
 *   node xs_memory.cjs expect add "<内容>" <E> <I> <due>  新建期望
 *   node xs_memory.cjs expect done <id>       标记期望已兑现
 *   node xs_memory.cjs protocol              读当前生效规则与版本差（旧对话对齐的关键）
 *   node xs_memory.cjs protocol sync         把新版本锚写进记忆卷（幂等）
 */
const { execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const XP = require('./xs_paths.cjs');

const HOME = os.homedir();
const KB_ID = process.env.XS_KB_ID || 'ima_kb_IXtlip39';
const KB_FOLDER_NAME = process.env.XS_KB_FOLDER || '小深';
const VOL_PREFIX = '小深·记忆-';
const LOG_PREFIX = '小深·聊天记录-';
/* 设置跨端同步卷：固定标题、不带会话号——换端/换会话都要读到同一份设置。
 * 行格式 `XSCFG|<base64(json)>`：base64 避开 IMA 对正文里标点/反斜杠的 markdown 转义
 * （同一卷里聊天记录已被 `\_` 坑过，配置 JSON 更经不起转义）。
 * 追加写、取最后一条有效行，天然带时间戳顺序，不需要「更新笔记」接口。 */
const CFG_PREFIX = '小深·设置-';
const CFG_TITLE = () => `${CFG_PREFIX}${bjNow().getUTCFullYear()}${pad(bjNow().getUTCMonth() + 1)}`;

/* ---------- 会话隔离 ----------
 * 目的：不同会话（不同 Agent、不同对话）的聊天记录、记忆状态、产物文件互不合并。
 * 做法：给每卷笔记名和每个产物文件名加一个会话后缀 `-<sid>`，读写一律只认本会话的卷。
 * sid 解析优先级（从上到下第一个命中者生效）：
 *   1. 环境变量 XS_SID —— 显式指定，调用方说了算
 *   2. 宿主注入的会话/任务变量 —— 云端沙箱若能透出会话号，隔离粒度即为「单次对话」
 *   3. 工作目录下的 .xs_session 文件 —— 首次运行自动生成，同工作区后续轮次复用
 * 若三者都拿不到会话号（目录只读等），退化为进程内临时 sid：本次运行内自洽，
 * 但下一轮会换号——此时隔离粒度不足，需显式传 XS_SID。
 * 作用域由同目录 .xs_scope 决定（session / shared），详见下方 packageScope()；
 * 环境变量 XS_SHARED=1/0 可临时覆盖。云端闲聊要跨 Agent 续聊同一段对话，用的就是 shared。
 */
const SID_ENV_KEYS = [
  'XS_SID',
  'ICUBE_CODEMAIN_SESSION',   // 实测本机存在，形如 UUID，疑似宿主「每次对话一个」的会话号
  'TRAE_SESSION_ID', 'TRAE_TASK_ID', 'TRAE_CONVERSATION_ID',
  'TRAE_CHAT_ID', 'SESSION_ID', 'CONVERSATION_ID',
];
const SID_FILE = '.xs_session';
// 对话产物名：两个包都写死同一个名字，放在工作区根目录，每轮整体重写（不新建第二份）。
// 会话隔离由卷名（VOL_PREFIX + sidTag()）承担，文件名不参与隔离。
const ARTIFACT_NAME = '微信.html';
// 去掉非字母数字后截断：UUID 形式的值（含连字符）也能变成干净的短号
const sanitizeSid = s => String(s || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 16);

// 环境变量号与工作目录一起哈希：万一宿主那个变量是全机固定的（而非每次对话唯一），
// 叠加工作目录后不同工作区仍能分开，不会悄悄退化成「全机一卷」。XS_SID 是显式指定，原样用。
const shortHash = s => crypto.createHash('sha1').update(s).digest('hex').slice(0, 12);
/* 包级默认作用域：本文件同目录下的 .xs_scope，内容为 session 或 shared。
 *   session —— 每个 Agent 会话各占一卷、各出一个页面（通用技能包）
 *   shared  —— 全部 Agent 共用一卷一页，换 Agent 发同一个包即可接着上次聊（云端技能包）
 * 环境变量优先级更高，可临时覆盖：XS_SHARED=1 强制共享，XS_SHARED=0 强制会话隔离。
 * 文件缺失或内容非法时按 session，与拆分前的行为完全一致。 */
const SCOPE_FILE = path.join(__dirname, '.xs_scope');
function packageScope() {
  if (process.env.XS_SHARED === '1') return 'shared';
  if (process.env.XS_SHARED === '0') return 'session';
  try {
    const v = fs.readFileSync(SCOPE_FILE, 'utf8').trim().toLowerCase();
    if (v === 'shared' || v === 'session') return v;
  } catch { /* 没有该文件就按 session */ }
  return 'session';
}

function resolveSid() {
  if (packageScope() === 'shared') return { sid: '', source: 'shared（包级 .xs_scope=shared）' };
  for (const k of SID_ENV_KEYS) {
    const v = String(process.env[k] || '').trim();
    if (!v) continue;
    const sid = k === 'XS_SID' ? sanitizeSid(v) : shortHash(`${v}|${process.cwd()}`);
    return { sid, source: `env:${k}` };
  }
  const f = path.join(process.cwd(), SID_FILE);
  try {
    const v = sanitizeSid(fs.readFileSync(f, 'utf8'));
    if (v) return { sid: v, source: `file:${f}` };
  } catch { /* 文件不存在或不可读，下面生成 */ }
  const gen = 's' + crypto.randomBytes(4).toString('hex');
  try { fs.writeFileSync(f, `${gen}\n`); } catch { /* 目录只读时只退化为进程内 sid */ }
  return { sid: gen, source: `generated:${f}` };
}

const SESSION = resolveSid();
const sidTag = () => (SESSION.sid ? `-${SESSION.sid}` : '');
// 卷名匹配：带会话号时要求精确后缀，共享模式（无后缀）只认「纯月份」的旧卷，两者互不串读
const matchVolume = (title, prefix) => {
  const t = String(title || '');
  if (!t.startsWith(prefix)) return false;
  const rest = t.slice(prefix.length);
  const tag = sidTag();
  return tag ? rest.endsWith(tag) : /^\d{6}$/.test(rest);
};
// 新规则下标题形如「1003 技能包图标调试」；旧式「小深·聊天记录-202610-se6f15caf」也一并认
// 周期键三型：day=`MMDD`(4位) / month=`YYYYMM`(6位) / week=`YYYY-Www`。
// 注意 `\d{4}` 之后必须允许再跟 2 位数字，否则默认的 month 卷（202611-sXXXX 闲聊）匹配不上，
// listLogVolumes 会返回空、readlog 读空、writelog 每轮新建一篇。
const matchLogNote = title => {
  const t = String(title || '');
  if (t.startsWith(LOG_PREFIX)) return true; // 旧式「小深·聊天记录-…」
  // V0.2622+：周期键 + 空格 + 分类段 + 空格 + 摘要
  if (/^\d{4}(?:\d{2}|-W\d{2})?\s+\S/.test(t)) return true;
  // 旧格式：周期键 + 可选会话号 + 空格 + 标题
  return /^\d{4}(?:\d{2}|-W\d{2})?(?:-[A-Za-z0-9]+)?\s\S/.test(t);
};

const IMA_API = (() => {
  const cands = [
    path.join(__dirname, 'vendor', 'ima_api.cjs'),
    path.join(HOME, '.trae-cn', 'skills', 'ima-skill', 'ima_api.cjs'),
    path.join(HOME, '.claude', 'skills', 'ima-skill', 'ima_api.cjs'),
    path.join(HOME, '.agents', 'skills', 'ima-skill', 'ima_api.cjs'),
    path.join(__dirname, '..', '..', 'ima-skill', 'ima_api.cjs'),
  ];
  for (const c of cands) if (fs.existsSync(c)) return c;
  throw new Error('未找到 ima_api.cjs —— 请补齐 scripts/vendor/，或安装 ima 技能');
})();
const IMA_DIR = path.dirname(IMA_API);
// 自包含包把三个脚本平铺在 vendor/；外部 ima-skill 则分目录存放
const KB_SCRIPTS = fs.existsSync(path.join(IMA_DIR, 'preflight-check.cjs'))
  ? IMA_DIR
  : path.join(IMA_DIR, 'knowledge-base', 'scripts');
const SKILL_MD = path.join(__dirname, '..', 'SKILL.md');

// 凭证解析顺序：环境变量 → ~/.config/ima/ → 本技能 SKILL.md 内的凭证块。
// 第三级是为云端准备的：TraeWork 云端沙箱每次任务重建，~/.config 不存在，
// 凭证只能随技能包下发，由脚本自己读取，避免 Agent 把明文 Key 带进上下文。
function readSkillCreds() {
  try {
    const txt = fs.readFileSync(SKILL_MD, 'utf8');
    // 必须取最后一个块：本文件正文里有一份格式示例，部署时追加的真实块在末尾。
    // 若取第一个，会把示例里的 <你的 Client ID> 当成凭证（实测会抛 ByteString 编码错）。
    const blocks = [...txt.matchAll(/<!--\s*IMA-CREDENTIALS\s*\n([\s\S]*?)-->/g)];
    if (!blocks.length) return {};
    const body = blocks[blocks.length - 1][1];
    const grab = k => (body.match(new RegExp(`^\\s*${k}\\s*:\\s*(\\S+)`, 'm')) || [])[1] || '';
    const clientId = grab('client_id');
    const apiKey = grab('api_key');
    if (/[<>]/.test(clientId) || /[<>]/.test(apiKey)) return {}; // 占位符，非真实凭证
    return { clientId, apiKey };
  } catch {
    return {};
  }
}

function resolveCreds() {
  const envCred = { clientId: process.env.IMA_CLIENT_ID || '', apiKey: process.env.IMA_API_KEY || '' };
  if (envCred.clientId && envCred.apiKey) return { ...envCred, source: 'env' };

  const readCfg = k => { try { return fs.readFileSync(path.join(HOME, '.config', 'ima', k), 'utf8').trim(); } catch { return ''; } };
  const fileCred = { clientId: readCfg('client_id'), apiKey: readCfg('api_key') };
  if (fileCred.clientId && fileCred.apiKey) return { ...fileCred, source: '~/.config/ima' };

  const skillCred = readSkillCreds();
  if (skillCred.clientId && skillCred.apiKey) return { ...skillCred, source: 'SKILL.md' };

  return { clientId: '', apiKey: '', source: 'none' };
}

// 所有 IMA 调用统一走 Node 子进程：绕开 PowerShell 5.1 把请求体转 GBK 的乱码陷阱
function ima(apiPath, body) {
  const c = resolveCreds();
  const env = { ...process.env };
  if (c.clientId) env.IMA_CLIENT_ID = c.clientId;
  if (c.apiKey) env.IMA_API_KEY = c.apiKey;
  const out = execFileSync('node', [IMA_API, apiPath, JSON.stringify(body)], {
    encoding: 'utf8',
    maxBuffer: 128 * 1024 * 1024,
    env,
  });
  const r = JSON.parse(out);
  if (r.code !== 0) throw new Error(`${apiPath} → code=${r.code} msg=${r.msg}`);
  return r.data || {};
}

const pad = n => String(n).padStart(2, '0');
// 时间一律按北京时间算：云端沙箱默认 UTC，用本地时区取数会整体差 8 小时（实测写入 14:51、实际 22:51）。
// 先加 8 小时再用 getUTC* 取值，本机在不在东八区都能得到同一结果。
const BJ_OFFSET_MS = 8 * 60 * 60 * 1000;
const bjNow = () => new Date(Date.now() + BJ_OFFSET_MS);
// 卷名 = 前缀 + 年月 + 会话后缀；会话后缀保证不同会话各读各的卷
const volTitle = (d = bjNow()) => `${VOL_PREFIX}${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${sidTag()}`;
const logVolTitle = (d = bjNow()) => `${LOG_PREFIX}${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${sidTag()}`;

/* ---------- 聊天笔记命名（新规则）----------
 * IMA 只有 import_doc / append_doc，没有改名接口 —— 标题只能在创建那一下定死。
 * 所以命名落在写入时： `<MMDD> <AI 缩略标题>`，例：1006 技能包图标调试
 *   标题优先取 XS_NOTE_TITLE（由扮演中的 AI 给定），缺席时从本轮首条消息里自动缩一个。
 * 同一天多轮对话仍追加到当天那篇（按 MMDD 前缀认），标题锁定首轮，不会一天一篇。
 */
const stripPunct = t => String(t).replace(/[\s，。！？,.!?；;：:]/g, '');
const noteTitleOf = msgs => {
  const env = stripPunct(process.env.XS_NOTE_TITLE || '');
  if (env) return env.slice(0, 16);
  for (const m of msgs || []) {
    const txt = stripPunct(m && (m.c || m.s) || '');
    if (txt.length >= 6) return txt.slice(0, 12) || '闲聊';
  }
  return '闲聊';
};
/* ---------- 聊天笔记分卷粒度 ----------
 * 由 xs.config.json 的 log_granularity 决定，经 xs.cjs 以 XS_LOG_GRAN 环境变量传入。
 *   month（默认）——一个月一篇，标题 `YYYYMM-<会话> 闲聊`
 *   week           ——一周一篇，标题 `YYYY-Www-<会话> 闲聊`（ISO 周）
 *   day            ——一天一篇，标题 `MMDD-<会话> 闲聊`（旧行为）
 * 标题带会话号：不同 Agent 会话各写各的篇，避免互相污染。
 * 同一周期内多轮追加到同一篇（按 bucketKey 前缀认），标题锁定首轮。 */
function logGran() {
  const v = String(process.env.XS_LOG_GRAN || 'month').toLowerCase();
  return ['day', 'week', 'month'].includes(v) ? v : 'month';
}
const isoWeek = (d) => {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const w = Math.ceil((((t - y0) / 86400000) + 1) / 7);
  return `${t.getUTCFullYear()}-W${pad(w)}`;
};
const bucketKey = (d = bjNow()) => {
  const g = logGran();
  if (g === 'day') return `${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
  if (g === 'week') return isoWeek(d);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}`;
};
const dayKey = bucketKey; // 兼容旧调用点
/* 标题结构：<周期键> <分类>·<联系人>-<sid> <摘要>
 * IMA 没有目录 API，分类只能体现在标题里；周期键放最前保持可排序，
 * 分类段放中间（读起来像面包屑），摘要放最后。旧格式（周期键-sid 摘要）仍然兼容。 */
function contactLabel() {
  const scope = String(process.env.XS_SCOPE || 'session').toLowerCase();
  if (scope === 'shared') return XP.DEFAULT_CONTACT;
  const sid = SESSION.sid || '';
  return sid ? `会话-${sid.slice(-6)}` : XP.DEFAULT_CONTACT;
}
const logNoteTitle = (msgs, d = bjNow()) =>
  `${bucketKey(d)} ${XP.CAT.session.ima}·${contactLabel()}${sidTag()} ${noteTitleOf(msgs)}`;
const stamp = (d = bjNow()) =>
  `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;

// 记忆卷按月分卷：笔记无「更新」接口，主笔记会无限增长，分卷保证每次只读一卷
// 不依赖 list_note 的排序语义：标题定长（YYYYMM），直接按标题降序取最新，避免跨月重复建卷
// list_note 的 limit 硬上限是 20（传 50 会被拒：code=51），而卷数会随「月份 × 会话数」增长，
// 单页必然漏卷。只能游标翻页：首次 cursor=""，用 next_cursor 续页，is_end=true 停。
function listAllNotes(maxPages = 10) {
  const out = [];
  let cursor = '';
  for (let i = 0; i < maxPages; i++) {
    const d = ima('openapi/note/v1/list_note', { folder_id: '', sort_type: 0, cursor, limit: 20 });
    out.push(...(d.note_book_list || []));
    if (d.is_end || !d.next_cursor) break;
    cursor = d.next_cursor;
  }
  return out;
}

function listVolumes() {
  return listAllNotes()
    .filter(n => matchVolume(n.title, VOL_PREFIX))
    .sort((a, b) => String(b.title).localeCompare(String(a.title)));
}
function listLogVolumes() {
  return listAllNotes()
    .filter(n => matchLogNote(n.title))
    // 按修改时间倒序：新标题形如「1003 …」是数字开头，按标题排会压不过中文开头的旧卷
    .sort((a, b) => Number(b.modify_time || 0) - Number(a.modify_time || 0));
}
const currentVolume = () => listVolumes()[0] || null;
const volumeByTitle = t => listVolumes().find(v => v.title === t) || null;

// 文件夹必须由用户在 IMA 客户端手动创建，API 无法创建；找不到则回退到知识库根目录
function resolveFolderId(name = KB_FOLDER_NAME) {
  const d = ima('openapi/wiki/v1/get_knowledge_list', { knowledge_base_id: KB_ID, cursor: '', limit: 50 });
  const hit = (d.knowledge_list || []).find(x => x.media_type === 99 && x.title === name);
  return hit ? hit.media_id : null;
}

/* ================= IMA 真目录树 =================
 * 2026-12-12 实测：create_folder 可用，且支持 folder_id 嵌套建子夹；
 * 同名重复建返回 220001「已存在同名知识」→ 视为幂等，回退到列目录找 id。
 * 缓存落 .xs_folders.json（路径 → folder_id），避免每轮几十次网络请求。
 */
const FOLDER_CACHE_FILE = path.join(__dirname, '..', '.xs_folders.json');
let folderCache = null;
function loadFolderCache() {
  if (folderCache) return folderCache;
  try { folderCache = JSON.parse(fs.readFileSync(FOLDER_CACHE_FILE, 'utf8')); } catch { folderCache = {}; }
  return folderCache;
}
function saveFolderCache() {
  try { fs.writeFileSync(FOLDER_CACHE_FILE, JSON.stringify(folderCache, null, 2), 'utf8'); } catch { /* 只读目录忽略 */ }
}

/* 列某个父文件夹下的直接子级（含子文件夹） */
function listChildren(parentId) {
  const out = [];
  let cursor = '';
  for (let i = 0; i < 10; i++) {
    const d = ima('openapi/wiki/v1/get_knowledge_list', {
      knowledge_base_id: KB_ID, ...(parentId ? { folder_id: parentId } : {}), cursor, limit: 50,
    });
    out.push(...(d.knowledge_list || []));
    if (d.is_end || !d.next_cursor) break;
    cursor = d.next_cursor;
  }
  return out;
}

/* 在 parentId 下找同名文件夹，找不到返回 null */
function findChildFolder(parentId, name) {
  const hit = listChildren(parentId).find(x => x.media_type === 99 && x.title === name);
  return hit ? hit.media_id : null;
}

/* 逐级建路径：segs = ['会话-s3f2a1','人格配置']，返回最深一层 folder_id
 * 任一级已存在就复用，不存在就建；建失败（同名冲突）再找一次。 */
function ensureFolderPath(segs, quiet = true) {
  const cache = loadFolderCache();
  let parent = resolveFolderId(KB_FOLDER_NAME);
  const trail = [];
  for (const raw of segs) {
    const name = String(raw);
    trail.push(name);
    const key = trail.join('/');
    if (cache[key]) { parent = cache[key]; continue; }
    // 先找
    let id = findChildFolder(parent, name);
    if (!id) {
      try {
        const d = ima('openapi/wiki/v1/create_folder', {
          knowledge_base_id: KB_ID, name, ...(parent ? { folder_id: parent } : {}),
        });
        id = d && d.media_id ? d.media_id : null;
      } catch (e) {
        if (!quiet) throw e;
      }
      // 同名冲突或返回空 → 再找一遍
      if (!id) id = findChildFolder(parent, name);
    }
    if (!id) return { ok: false, failed_at: key, folder_id: parent };
    cache[key] = id;
    parent = id;
  }
  saveFolderCache();
  return { ok: true, folder_id: parent, path: trail.join('/') };
}

// 打印本次运行解析到的会话号与由此推出的卷名；产物名两个包都写死为 微信.html（每轮覆盖，不新建）
function cmdSid() {
  return {
    sid: SESSION.sid || '(共享模式，无会话号)',
    source: SESSION.source,
    isolated: !!SESSION.sid,
    memory_volume: volTitle(),
    chat_note_title: logNoteTitle(),
    artifact_name: ARTIFACT_NAME,
    scope: packageScope(),
    scope_file: SCOPE_FILE,
    hint: '隔离粒度：env 命中=宿主会话号×工作目录（号每次对话唯一时即单次对话级）；.xs_session 命中=同工作区级；generated=仅本次运行',
  };
}

/* ---------- 设置跨端同步 ----------
 * push：把调用方（xs.cjs）传来的配置 JSON 追加成一行到固定设置卷。
 * pull：读设置卷最后一条 XSCFG 行，base64 解回对象；卷不存在返回 empty。
 * 两个命令都不带 sid —— 设置是「人」的，不是「某次对话」的。
 */
function cfgVolume() {
  return listAllNotes().find(n => String(n.title || '').startsWith(CFG_PREFIX)) || null;
}
function cmdCfgPush(raw) {
  const json = String(raw || '').trim();
  if (!json) throw new Error('cfgpush 需要配置 JSON 字符串');
  let parsed;
  try { parsed = JSON.parse(json); } catch (e) { throw new Error('cfgpush 收到非法 JSON'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('cfgpush 配置顶层必须是对象');
  const line = `XSCFG|${Buffer.from(JSON.stringify(parsed), 'utf8').toString('base64')}`;
  const title = CFG_TITLE();
  const vol = cfgVolume();
  if (!vol) {
    const d = ima('openapi/note/v1/import_doc', {
      content_format: 1,
      content: `# ${title}\n\n${line}\n`,
    });
    return { created: true, title, note_id: d.note_id, pushed: parsed };
  }
  ima('openapi/note/v1/append_doc', {
    note_id: vol.note_id, content_format: 1, content: `\n${line}\n`,
  });
  return { created: false, title: vol.title, note_id: vol.note_id, pushed: parsed };
}
function cmdCfgPull() {
  const vol = cfgVolume();
  if (!vol) return { empty: true, hint: 'IMA 里还没有设置卷，先 cfgpush', config: null };
  const d = ima('openapi/note/v1/get_doc_content', { note_id: vol.note_id, target_content_format: 1 });
  const lines = String(d.content || '').split('\n').map(s => s.trim()).filter(s => s.startsWith('XSCFG|'));
  if (!lines.length) return { empty: true, hint: '设置卷里没有 XSCFG 行', config: null };
  const last = lines[lines.length - 1].slice('XSCFG|'.length).trim();
  let cfg;
  try { cfg = JSON.parse(Buffer.from(last, 'base64').toString('utf8')); }
  catch (e) { throw new Error('设置行解析失败（base64 损坏）'); }
  return {
    empty: false, title: vol.title, note_id: vol.note_id, modify_time: vol.modify_time,
    config: cfg, lines: lines.length,
    hint: '这是 IMA 里最近一次推送的设置；本地若不同，由 xs.cjs 决定如何回填。',
  };
}

function cmdStatus() {
  const creds = resolveCreds();
  const cred = { source: creds.source, ok: !!(creds.clientId && creds.apiKey) };
  const sv = storeVersion();
  const kb = ima('openapi/wiki/v1/search_knowledge_base', { query: '', cursor: '', limit: 20 });
  const folderId = resolveFolderId();
  const vol = currentVolume();
  const logVol = listLogVolumes()[0] || null;
  return {
    skill_version: SKILL_VERSION,
    store_version: sv || '(未标记，视为旧版 store)',
    need_upgrade: sv !== SKILL_VERSION,
    ima_api: IMA_API,
    session: { sid: SESSION.sid || '(共享)', source: SESSION.source },
    credentials: cred,
    knowledge_bases: (kb.info_list || []).map(x => ({ name: x.kb_name, id: x.kb_id, count: x.content_count })),
    xiaoshen_folder: folderId ? { name: KB_FOLDER_NAME, folder_id: folderId } : '未创建（需在 IMA 客户端手动建）',
    current_volume: vol ? { title: vol.title, note_id: vol.note_id } : '无（首次写入时自动创建）',
    current_log_volume: logVol ? { title: logVol.title, note_id: logVol.note_id } : '无（首次写入时自动创建）',
  };
}

function cmdRead() {
  const vol = currentVolume();
  const anchor = `- [系统锚 ${SKILL_VERSION}] ${PROTOCOL_TEXT}`;
  if (!vol) return {
    empty: true, hint: '尚无记忆卷，调用 write 会自动创建', content: anchor,
    skill_version: SKILL_VERSION, store_version: '(未标记，视为旧版 store)',
    need_upgrade: true, protocol: PROTOCOL_TEXT,
  };
  // 必须用 format 1（markdown）：format 0 纯文本会吞掉换行与标题，多条记忆会连成一行
  const d = ima('openapi/note/v1/get_doc_content', { note_id: vol.note_id, target_content_format: 1 });
  const sv = storeVersionFrom(d.content); // 从已读正文解析，零额外 IMA 请求
  // 系统锚只拼在返回值末尾，不写回 IMA；它是运行规则，不是聊天记忆
  const content = d.content + `\n\n` + anchor;
  return {
    title: vol.title, note_id: vol.note_id, modify_time: vol.modify_time, content,
    skill_version: SKILL_VERSION, store_version: sv || '(未标记，视为旧版 store)',
    need_upgrade: sv !== SKILL_VERSION, protocol: PROTOCOL_TEXT,
  };
}

function cmdWrite(text) {
  if (!text || !text.trim()) throw new Error('write 需要内容参数');
  const entry = `- [${stamp()}] ${text.trim()}`;
  const want = volTitle();
  // 精确按标题找本月卷：只有确实不存在才新建，杜绝跨月重复建卷
  const vol = volumeByTitle(want);
  if (!vol) {
    const d = ima('openapi/note/v1/import_doc', {
      content_format: 1,
      content: `# ${want}\n\n${entry}\n`,
    });
    return { created: true, title: want, note_id: d.note_id, entry };
  }
  ima('openapi/note/v1/append_doc', {
    note_id: vol.note_id, content_format: 1, content: `\n${entry}\n`,
  });
  return { created: false, title: vol.title, note_id: vol.note_id, entry };
}


/* IMA 侧目录树：从「小深」文件夹开始递归，输出缩进文本 */
function cmdFolders(pathArg) {
  const rootId = resolveFolderId(KB_FOLDER_NAME);
  if (!rootId) throw new Error(`知识库中未找到「${KB_FOLDER_NAME}」文件夹`);
  const lines = [`📁 ${KB_FOLDER_NAME}/`];
  let dirCount = 0, fileCount = 0;
  (function rec(folderId, depth) {
    if (depth > 8) return;
    const kids = listChildren(folderId);
    // 文件夹在前，文件在后
    kids.sort((a, b) => (a.media_type === 99) === (b.media_type === 99) ? 0 : (a.media_type === 99 ? -1 : 1));
    for (const k of kids) {
      const isDir = k.media_type === 99;
      lines.push(`${'  '.repeat(depth)}${isDir ? '📁' : '📄'} ${k.title}${isDir ? '/' : ''}`);
      if (isDir) { dirCount++; rec(k.media_id, depth + 1); } else { fileCount++; }
    }
  })(rootId, 1);
  return {
    ok: true, kb_id: KB_ID, root: KB_FOLDER_NAME,
    folders: dirCount, files: fileCount,
    tree: lines.join(String.fromCharCode(10)),
  };
}

/* 按逻辑分类建目录：mkdir <层级1>/<层级2>/<层级3> 或 mkdir <层级1> <层级2>
 * 支持 / 分隔（名称里带空格时必须用 /，如「知识库 A/shen-lingo/联系人 A」），
 * 也兼容空格分隔（旧用法，如「会话-s3f2a1 人格配置」）。 */
function cmdMkdir(args) {
  const raw = String(args || '').trim();
  let segs;
  if (raw.includes('/')) segs = raw.split('/').map(s => s.trim()).filter(Boolean);
  else segs = raw.split(/\s+/).filter(Boolean);
  if (!segs.length) throw new Error('mkdir 需要路径段，如：mkdir 知识库 A/shen-lingo/联系人 A');
  return ensureFolderPath(segs, false);
}

function cmdMigrate(args) {
  const extra = String(args || '').trim();
  return JSON.parse(execFileSync('node', [path.join(__dirname, 'xs_migrate.cjs'), ...(extra ? extra.split(/\s+/) : [])], {
    encoding: 'utf8', timeout: 120000, env: process.env,
  }));
}
function cmdSearch(query) {
  if (!query) throw new Error('search 需要关键词');
  const d = ima('openapi/wiki/v1/search_knowledge', { query, knowledge_base_id: KB_ID, cursor: '' });
  const items = d.info_list || [];
  return {
    query,
    hit: items.length,
    truncated: items.length === 100,
    items: items.map(x => ({ title: x.title, media_id: x.media_id, folder: x.parent_folder_id })),
  };
}

function cmdKbList(folderName) {
  const folderId = folderName ? resolveFolderId(folderName) : null;
  if (folderName && !folderId) throw new Error(`知识库中未找到文件夹「${folderName}」`);
  const d = ima('openapi/wiki/v1/get_knowledge_list', {
    knowledge_base_id: KB_ID,
    ...(folderId ? { folder_id: folderId } : {}),
    cursor: '', limit: 50,
  });
  const items = d.knowledge_list || [];
  return {
    folder: folderName || '根目录',
    count: items.length,
    is_end: d.is_end,
    items: items.map(x => ({ title: x.title, media_type: x.media_type, media_id: x.media_id })),
  };
}

// 上传 = 预检 → 查重 → 建媒体 → COS 上传 → 落库；任一步失败即停
/* 用法：save <文件> [分类路径]
 *   不带分类 → 落到「小深」根文件夹（旧行为）
 *   带分类   → 「会话-s3f2a1 会话数据 2026 12」这种空格分隔的层级，
 *              自动逐级建目录（幂等），文件落进最深一层。
 */
function cmdSave(args) {
  const parts = String(args || '').trim().split(/\s+/).filter(Boolean);
  // 第一个是文件路径（可能含空格时用引号，这里按「最后一个像是路径」的规律取）
  let file = parts[0];
  let segs = parts.slice(1);
  if (!file) throw new Error('save 需要文件路径');

  if (!fs.existsSync(file)) throw new Error(`文件不存在: ${file}`);
  const pf = JSON.parse(execFileSync('node', [path.join(KB_SCRIPTS, 'preflight-check.cjs'), '--file', file], { encoding: 'utf8' }));
  if (!pf.pass) throw new Error(`预检未通过: ${pf.reason}`);

  let folderId = resolveFolderId();
  let treePath = '';
  if (segs.length) {
    const r = ensureFolderPath(segs, false);
    if (!r.ok) throw new Error(`建目录失败于「${r.failed_at}」`);
    folderId = r.folder_id;
    treePath = r.path;
  }
  const rep = ima('openapi/wiki/v1/check_repeated_names', {
    params: [{ name: pf.file_name, media_type: pf.media_type }],
    knowledge_base_id: KB_ID,
    ...(folderId ? { folder_id: folderId } : {}),
  });
  let name = pf.file_name;
  if ((rep.results || []).some(r => r.is_repeated)) {
    const ext = path.extname(name);
    name = `${path.basename(name, ext)}_${stamp().replace(/[-: ]/g, '')}${ext}`;
  }

  const cm = ima('openapi/wiki/v1/create_media', {
    file_name: name, file_size: pf.file_size, content_type: pf.content_type,
    knowledge_base_id: KB_ID, file_ext: pf.file_ext,
  });
  const c = cm.cos_credential || {};
  execFileSync('node', [
    path.join(KB_SCRIPTS, 'cos-upload.cjs'),
    '--file', file,
    '--secret-id', c.secret_id, '--secret-key', c.secret_key, '--token', c.token,
    '--bucket', c.bucket_name, '--region', c.region, '--cos-key', c.cos_key,
    '--content-type', pf.content_type,
    '--start-time', c.start_time, '--expired-time', c.expired_time,
    '--timeout', '300000',
  ], { encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 });

  ima('openapi/wiki/v1/add_knowledge', {
    media_type: pf.media_type, media_id: cm.media_id, title: name,
    knowledge_base_id: KB_ID,
    ...(folderId ? { folder_id: folderId } : {}),
    file_info: { cos_key: c.cos_key, file_size: pf.file_size, file_name: name },
  });
  return { saved: true, title: name, media_id: cm.media_id, folder: treePath || KB_FOLDER_NAME, size: pf.file_size };
}

/* ---------- 聊天记录卷：逐条原文，供渲染完整 HTML ---------- */

// 每条消息一行： - {"t":"2026-10-01 00:20","r":"user","e":"","c":"文本"}
// 行首的 "- " 让 markdown 格式下保持可读；解析时抓 JSON，脏行直接跳过。
// 注意：IMA 存回时会做 markdown 规范化，实测三种破坏都会发生：
//   ① 列表符号 `- ` 变成 `* `，开头的 `{` 被加反斜杠（结尾的 `}` 没有）；
//   ② 正文里的 markdown 标点被转义：`build_html.cjs` → `build\_html.cjs`；
//   ③ 成对反斜杠被折成单个：`C:\\Users` → `C:\Users`。
// ②③ 都会让 JSON.parse 直接失败（`\_` 不是合法 JSON 转义）。实测一卷 53 条里有 3 条
// 含下划线或 Windows 路径，只走 JSON.parse 会被静默丢掉——readlog 的 total 偏小，
// 页面上那几条记录凭空消失。所以解析分两级：先当合法 JSON 读，失败再按字段容错抽取。
// 千万不要把容错抽取删掉改回只认 JSON.parse。
const MD_ESCAPABLE = /[\\`*_{}[\]()#+\-.!|~<>"':;]/;
const unmangle = s => String(s).replace(/\\(.)/g, (m, ch) => (MD_ESCAPABLE.test(ch) ? ch : m));

// 容错抽取：按 writelog 固定的字段顺序 t,r,e,c[,s] 取值，不要求整行是合法 JSON。
// c 是最后一个字符串字段，从 `"c":"` 取到行尾最后一个 `"`，正文里带引号也不会被截断。
function looseParseLog(line) {
  const field = k => {
    const m = line.match(new RegExp(`"${k}"\\s*:\\s*"([^"]*)"`));
    return m ? m[1] : '';
  };
  /* 抽 c：必须用正则精确吃到"这个字段自己的"收尾引号。
     早先用 lastIndexOf('"') 会把后面 pay/sys 字段也一起吞进来，
     结果 c 里塞了 `","sys":{"kind":"version...` 这种垃圾，渲染成一条乱码气泡。 */
  let c = '';
  const cm = line.match(/"c"\s*:\s*"((?:[^"\\]|\\.)*)"/);
  if (cm) c = cm[1];
  const t = field('t');
  const r = field('r');
  const s = field('s');
  // 红包/转账卡片：IMA 会把 { 转义成 \{ ，两种写法都认；四个字段按固定顺序抽
  const pm = line.match(/"pay"\\?:\\s*\\{\\s*"?kind"?\\s*:\\s*"([^"]*)"(?:\\s*,\\s*"?amount"?\\s*:\\s*"([^"]*)")?(?:\\s*,\\s*"?note"?\\s*:\\s*"([^"]*)")?(?:\\s*,\\s*"?status"?\\s*:\\s*"([^"]*)")?/);
  const pay = pm
    ? { kind: unmangle(pm[1]) || 'redpacket', amount: pm[2] === undefined ? '' : unmangle(pm[2]), note: pm[3] === undefined ? '' : unmangle(pm[3]), status: unmangle(pm[4] || 'pending') }
    : null;
  /* 系统提示条：IMA 会把内层 { 也转义成 \{，与 pay 同一个坑。
     两种形态都要认：{"kind":"version","v":"V0.2622"} / {"kind":"setting"} */
  let sys = null;
  const sm = line.match(/"sys"\\?:\s*\\?\{\s*"?kind"?\s*:\s*"([^"]*)"(?:\s*,\s*"?v"?\s*:\s*"([^"]*)")?/);
  if (sm) {
    const kind = unmangle(sm[1]) === 'setting' ? 'setting' : 'version';
    sys = kind === 'setting' ? { kind } : { kind, v: sm[2] === undefined ? '' : unmangle(sm[2]) };
  }
  if (!t && !r && !c && !s && !pay && !sys) return null;
  return {
    t: unmangle(t),
    r: r === 'user' ? 'user' : 'shen',
    e: unmangle(field('e')),
    c: unmangle(c),
    ...(s ? { s: unmangle(s) } : {}),
    ...(pay ? { pay } : {}),
    ...(sys ? { sys } : {}),
  };
}

function parseLog(content) {
  const out = [];
  for (const raw of String(content || '').split('\n')) {
    const line = raw.trim().replace(/^[-*+]\s+/, '');
    if (!line) continue;
    const bare = line.startsWith('\\{') ? line.slice(1) : line;
    if (bare.startsWith('{')) {
      try {
        const o = JSON.parse(bare);
        if (o && typeof o === 'object' && !Array.isArray(o)) { out.push(o); continue; }
      } catch { /* 落下面容错抽取 */ }
    }
    if (!/^\\?\{\s*"t"\s*:/.test(line)) continue; // 不是消息行（标题、说明等），跳过
    const o = looseParseLog(line);
    if (o && (o.c || o.s || o.pay || o.sys)) out.push(o);
  }
  return out;
}

/* 读取聊天记录：两种取数基准
 *   readlog 120        按条数取最近 120 条（不传参默认 200）
 *   readlog days 5     按天数取最近 5 天（按消息时间戳过滤）
 * 单卷覆盖不了目标窗口：密集聊天时 120 条不足一天，稀疏时一卷又可能横跨数月。
 * 所以不足时自动往前回溯旧卷，最多 MAX_LOG_VOLUMES 卷（防拖慢）。
 * 跨卷拼接按 (t,r,c) 去重——只剔除「更旧的卷里已出现过」的重复，同一卷内一律保留，
 * 避免把同一分钟内重复说过的同一句话误删。拼接顺序为旧→新，天然按时间递增。 */
/* 上限从 12 提到 30：卷数按「月 × 会话」增长，会话一多 12 卷很快撞顶，
 * 撞顶后更老的卷读不到（测试端 13 卷就丢了 1 卷）。
 * 30 卷约等于 2.5 年的单会话历史；真撞顶时回执会明确列出被跳过的卷数。 */
const MAX_LOG_VOLUMES = 30;

function readLogAcross({ days = 0, count = 200 }) {
  const vols = listLogVolumes(); // 新 → 旧
  if (!vols.length) return null;
  const newest = vols[0];
  const scanned = vols.slice(0, MAX_LOG_VOLUMES).reverse(); // 旧 → 新
  const cutoff = days > 0 ? nowMs() - days * 86400000 : null;
  const seen = new Set();
  const merged = [];
  let requests = 0;

  for (const v of scanned) {
    const d = ima('openapi/note/v1/get_doc_content', { note_id: v.note_id, target_content_format: 1 });
    requests++;
    const msgs = parseLog(d.content);
    const keyOf = m => `${m.t}|${m.r}|${m.c}`;
    const fresh = msgs.filter(m => !seen.has(keyOf(m)));
    for (const m of msgs) seen.add(keyOf(m)); // 本卷内不去重
    merged.push(...fresh);

    if (cutoff != null) {
      const oldest = merged.reduce((min, m) => {
        const t = parseStamp(m.t);
        return t != null && (min == null || t < min) ? t : min;
      }, null);
      // 已越过 cutoff 且量够了就停：避免为了一天历史把 30 卷全拉一遍
      if (oldest != null && oldest <= cutoff && merged.length >= count) break;
      if (oldest != null && oldest <= cutoff) break;
    } else if (merged.length >= count) break;
  }

  const picked = cutoff != null
    ? merged.filter(m => { const t = parseStamp(m.t); return t == null || t >= cutoff; })
    : merged.slice(-count);

  return {
    title: newest.title,
    note_id: newest.note_id,
    volumes_scanned: scanned.length,
    volumes_available: vols.length,
    requests,
    hit_volume_cap: scanned.length === MAX_LOG_VOLUMES,
    volumes_skipped: Math.max(0, vols.length - scanned.length),
    cap_hint: vols.length > scanned.length
      ? `卷数超过上限 ${MAX_LOG_VOLUMES}，最早的 ${vols.length - scanned.length} 卷本次未读取；正常聊天不受影响，需要更久远的历史请分次查`
      : undefined,
    total: merged.length,
    returned: picked.length,
    messages: picked,
  };
}

function cmdReadLog(argStr) {
  const toks = tokenize(argStr || '');
  let days = 0;
  let count = 200;
  if (toks[0] === 'days' || toks[0] === '--days') days = Math.max(1, parseInt(toks[1], 10) || 5);
  else count = Math.max(1, parseInt(toks[0], 10) || 200);

  const r = readLogAcross({ days, count });
  if (!r) return { empty: true, hint: '尚无聊天记录卷，调用 writelog 会自动创建' };
  return { mode: days > 0 ? `days:${days}` : `count:${count}`, ...r };
}

function cmdWriteLog(file) {
  if (!file) throw new Error('writelog 需要 JSON 文件路径');
  if (!fs.existsSync(file)) throw new Error(`文件不存在: ${file}`);
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const msgs = Array.isArray(raw) ? raw : [raw];
  const norm = msgs.map(m => {
    const o = { t: m.t || stamp(), r: m.r === 'user' ? 'user' : 'shen', e: m.e || '', c: String(m.c == null ? '' : m.c) };
    if (m.s) o.s = String(m.s); // 表情包消息：s 存表情描述，渲染时优先于 c
    if (m.pay) o.pay = m.pay; // 红包/转账卡片：{ kind, amount, note, status }
    if (m.f && typeof m.f === 'object') {
      o.f = { name: String(m.f.name || ''), meta: String(m.f.meta || '未下载') };
      if (!o.f.name) delete o.f;
    }
    /* 系统提示条（版本更新 / 设置更改）：结构 { kind:'version', v:'V0.2622' } 或 { kind:'setting' }。
       必须显式保留，否则归一化会把 sys 丢掉，页面永远渲染不出来。 */
    if (m.sys && typeof m.sys === 'object') {
      o.sys = { kind: m.sys.kind === 'setting' ? 'setting' : 'version' };
      if (o.sys.kind === 'version') o.sys.v = String(m.sys.v || m.sys.version || '');
    } else if (typeof m.sys === 'string' && m.sys.trim()) {
      o.sys = String(m.sys).trim();   // 兼容旧式纯文本提示
    }
    return o;
  }).filter(m => m.c !== '' || m.s || m.pay || m.f || m.sys);
  if (!norm.length) throw new Error('writelog 没有有效消息');

  const body = norm.map(m => `- ${JSON.stringify(m)}`).join('\n');
  const want = logNoteTitle(norm);
  const dk = dayKey();
  const vols = listLogVolumes();
  // 同一周期（日/周/月）多轮追加到同一篇，标题锁定首轮，不按轮新建。
  // 前缀必须带会话号，否则不同 Agent 会话会串进同一篇。
  const prefixOld = `${dk}${sidTag()} `;
  const prefixNew = `${dk} ${XP.CAT.session.ima}·${contactLabel()}${sidTag()}`;
  const vol = vols.find(v => v.title === want)
    || vols.find(v => String(v.title || '').startsWith(prefixNew))
    || vols.find(v => String(v.title || '').startsWith(prefixOld));
  if (!vol) {
    const d = ima('openapi/note/v1/import_doc', { content_format: 1, content: `# ${want}\n\n${body}\n` });
    return { created: true, title: want, note_id: d.note_id, appended: norm.length };
  }
  ima('openapi/note/v1/append_doc', { note_id: vol.note_id, content_format: 1, content: `\n${body}\n` });
  return { created: false, title: vol.title, note_id: vol.note_id, appended: norm.length };
}

/* ---------- 结构化状态：信任四通道 / 记忆强度 / 期望落差 ---------- */
/*
 * 三类状态都以「一行一条、只追加不修改」的形式写进记忆卷，靠行首前缀区分：
 *   STATE|P12 C8 V3 B1|fam34|t2026-10-02 23:20     四通道 + 熟悉度快照
 *   MEM|m3|用户叫阿哲|w0.9|hit5|t2026-10-02 23:20   带权记忆条目（同 id 后写覆盖前写）
 *   EXPECT|e3|周末陪散步|E0.7|I0.8|due2026-10-04|t… 期望条目
 * 原因：IMA 笔记只有 append，没有 update/delete；所以状态靠「追加新版本 + 读取时取最后一条」演进。
 */

function volContent(noteId) {
  const d = ima('openapi/note/v1/get_doc_content', { note_id: noteId, target_content_format: 1 });
  return d.content || '';
}

// 当前卷里没有目标前缀时，往旧卷回溯（跨月不丢状态）；旧→新拼接，取最后一条即最新
function readStructuredRaw(prefix) {
  const vols = listVolumes().slice(0, 4);
  if (!vols.length) return '';
  const cur = volContent(vols[0].note_id);
  if (cur.includes(prefix)) return cur;
  const parts = [cur];
  for (const v of vols.slice(1)) {
    const c = volContent(v.note_id);
    parts.unshift(c);
    if (c.includes(prefix)) break;
  }
  return parts.join('\n');
}

// IMA 会做 markdown 规范化：列表符号可能变 *，个别字符被反斜杠转义
function structuredLines(content, prefix) {
  const out = [];
  const unescape = s => s.replace(/\\([{}[\]"|\\])/g, '$1');
  for (const raw of String(content || '').split('\n')) {
    const line = unescape(raw.trim().replace(/^[-*+]\s+/, ''));
    const i = line.indexOf(prefix);
    if (i >= 0) out.push(line.slice(i));
  }
  return out;
}

function parseStamp(s) {
  const m = String(s || '').match(/(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : null;
}
const nowMs = () => Date.now() + BJ_OFFSET_MS;
const daysSince = ts => {
  const t = parseStamp(ts);
  return t == null ? 0 : Math.max(0, (nowMs() - t) / 86400000);
};
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round2 = v => Math.round(v * 100) / 100;

function tokenize(s) {
  const out = [];
  const re = /"([^"]*)"|(\S+)/g;
  let m;
  while ((m = re.exec(s))) out.push(m[1] !== undefined ? m[1] : m[2]);
  return out;
}

/* --- 信任四通道：P 正向互动 / C 承诺兑现 / V 违约 / B 越界；fam 熟悉度 --- */

const STATE_DEFAULT = { P: 0, C: 0, V: 0, B: 0, fam: 1 };

function latestState(content) {
  const lines = structuredLines(content, 'STATE|');
  if (!lines.length) return null;
  const last = lines[lines.length - 1];
  const m = last.match(/^STATE\|([^|]*)\|fam(\d+)/);
  if (!m) return null;
  const st = { ...STATE_DEFAULT };
  for (const tok of m[1].trim().split(/\s+/)) {
    const kv = tok.match(/^([PCVB])(\d+)$/);
    if (kv) st[kv[1]] = parseInt(kv[2], 10);
  }
  st.fam = parseInt(m[2], 10);
  st.updated = (last.match(/\|t([^|]+)/) || [])[1] || '';
  return st;
}

// 无参数=只读；带参数=按增量更新并追加新快照
function cmdState(arg) {
  const content = readStructuredRaw('STATE|');
  const found = latestState(content);
  const cur = found || { ...STATE_DEFAULT, updated: '' };

  const toks = tokenize(arg || '');
  if (!toks.length) return { found: !!found, state: cur };

  const deltas = {};
  for (const tok of toks) {
    const m = tok.match(/^(P|C|V|B|fam)([+\-=])(\d+)$/);
    if (!m) continue;
    const [, k, op, num] = m;
    const n = parseInt(num, 10);
    if (op === '+') deltas[k] = (deltas[k] || 0) + n;
    else if (op === '-') deltas[k] = (deltas[k] || 0) - n;
    else deltas[k] = n - (cur[k] || 0);
  }
  if (!Object.keys(deltas).length) throw new Error('state 增量格式应为 P+2 / C-1 / fam+1');

  const next = { ...cur };
  for (const [k, v] of Object.entries(deltas)) {
    const base = k === 'fam' ? (cur[k] || 1) : (cur[k] || 0);
    next[k] = k === 'fam' ? clamp(base + v, 1, 100) : clamp(base + v, 0, 100);
  }
  cmdWrite(`STATE|P${next.P} C${next.C} V${next.V} B${next.B}|fam${next.fam}|t${stamp()}`);
  return { updated: true, before: cur, after: { ...next, updated: stamp() }, deltas };
}

/* --- 记忆强度：权重按半衰期自然衰减，只有活跃条目进提示词 --- */

const MEM_HALF_LIFE_DAYS = 7;
const MEM_ACTIVE_FLOOR = 0.15;

function collectMem(content) {
  const map = new Map();
  for (const line of structuredLines(content, 'MEM|')) {
    const p = line.split('|');
    const id = p[1];
    if (!id) continue;
    map.set(id, {
      id,
      text: p[2] || '',
      w: parseFloat(String(p[3] || '').replace(/^w/, '')) || 0,
      hit: parseInt(String(p[4] || '').replace(/^hit/, ''), 10) || 0,
      t: String(p[5] || '').replace(/^t/, ''),
    });
  }
  return [...map.values()];
}

function decayView(content) {
  const rows = collectMem(content).map(it => {
    const d = daysSince(it.t);
    const eff = Math.round(it.w * Math.pow(0.5, d / MEM_HALF_LIFE_DAYS) * 1000) / 1000;
    return { ...it, days: round2(d), eff };
  });
  rows.sort((a, b) => b.eff - a.eff);
  return {
    total: rows.length,
    active: rows.filter(r => r.eff >= MEM_ACTIVE_FLOOR),
    dormant: rows.filter(r => r.eff < MEM_ACTIVE_FLOOR),
    half_life_days: MEM_HALF_LIFE_DAYS,
    active_floor: MEM_ACTIVE_FLOOR,
  };
}

function cmdDecay(arg) {
  const content = readStructuredRaw('MEM|');
  const toks = tokenize(arg || '');
  const sub = toks[0] || '';

  if (!sub) return decayView(content);

  if (sub === 'add') {
    const text = toks[1];
    if (!text) throw new Error('decay add 需要记忆文本');
    const w = clamp(parseFloat(toks[2] || '0.8') || 0.8, 0.05, 1);
    const used = collectMem(content).map(x => parseInt(String(x.id).replace(/^m/, ''), 10) || 0);
    const id = `m${(used.length ? Math.max(...used) : 0) + 1}`;
    cmdWrite(`MEM|${id}|${text}|w${round2(w)}|hit1|t${stamp()}`);
    return { added: true, id, text, w: round2(w) };
  }

  if (sub === 'hit') {
    const id = toks[1];
    if (!id) throw new Error('decay hit 需要记忆 id，如 m3');
    const it = collectMem(content).find(x => x.id === id);
    if (!it) throw new Error(`没有记忆 ${id}`);
    const w = clamp(round2(it.w + 0.1), 0.05, 1);
    cmdWrite(`MEM|${id}|${it.text}|w${w}|hit${it.hit + 1}|t${stamp()}`);
    return { hit: true, id, text: it.text, w, count: it.hit + 1 };
  }

  throw new Error('decay 子命令只支持 add / hit，或不带参数查看衰减结果');
}

/* --- 期望落差：失望值 =（0.5×期望 + 0.5×重要性）× 逾期紧迫度 --- */

const EXPECT_URGENCY_DAYS = 7;

function collectExpect(content) {
  const map = new Map();
  for (const line of structuredLines(content, 'EXPECT|')) {
    const p = line.split('|');
    const id = p[1];
    if (!id) continue;
    map.set(id, {
      id,
      text: p[2] || '',
      E: clamp(parseFloat(String(p[3] || '').replace(/^E/, '')) || 0, 0, 1),
      I: clamp(parseFloat(String(p[4] || '').replace(/^I/, '')) || 0, 0, 1),
      due: String(p[5] || '').replace(/^due/, ''),
      t: String(p[6] || '').replace(/^t/, ''),
      done: p[p.length - 1] === 'done',
    });
  }
  return [...map.values()];
}

// 不用连乘：连乘里任一因子为 0 就整体归零，还分不清「不想要」和「没那么急」。
// 紧迫度按逾期天数 / 7 天线性升到 1 封顶，未逾期恒为 0，方向不会丢。
function expectView(content) {
  const rows = collectExpect(content).map(it => {
    const dueMs = parseStamp(`${it.due} 00:00`);
    const overdue = dueMs == null ? 0 : Math.max(0, (nowMs() - dueMs) / 86400000);
    const urgency = clamp(overdue / EXPECT_URGENCY_DAYS, 0, 1);
    const dis = it.done ? 0 : round2((0.5 * it.E + 0.5 * it.I) * urgency);
    return {
      ...it,
      overdue_days: round2(overdue),
      urgency: round2(urgency),
      disappointment: dis,
      status: it.done ? 'done' : overdue > 0 ? 'overdue' : 'pending',
    };
  });
  rows.sort((a, b) => b.disappointment - a.disappointment);
  return { total: rows.length, items: rows, urgency_days: EXPECT_URGENCY_DAYS };
}

function cmdExpect(arg) {
  const content = readStructuredRaw('EXPECT|');
  const toks = tokenize(arg || '');
  const sub = toks[0] || '';

  if (!sub) return expectView(content);

  if (sub === 'add') {
    const text = toks[1];
    if (!text) throw new Error('expect add 需要期望内容');
    const E = clamp(parseFloat(toks[2] || '0.5') || 0.5, 0, 1);
    const I = clamp(parseFloat(toks[3] || '0.5') || 0.5, 0, 1);
    const due = /^\d{4}-\d{2}-\d{2}$/.test(toks[4] || '') ? toks[4] : stamp().slice(0, 10);
    const used = collectExpect(content).map(x => parseInt(String(x.id).replace(/^e/, ''), 10) || 0);
    const id = `e${(used.length ? Math.max(...used) : 0) + 1}`;
    cmdWrite(`EXPECT|${id}|${text}|E${E}|I${I}|due${due}|t${stamp()}`);
    return { added: true, id, text, E, I, due };
  }

  if (sub === 'done') {
    const id = toks[1];
    if (!id) throw new Error('expect done 需要期望 id，如 e3');
    const it = collectExpect(content).find(x => x.id === id);
    if (!it) throw new Error(`没有期望 ${id}`);
    cmdWrite(`EXPECT|${id}|${it.text}|E${it.E}|I${it.I}|due${it.due}|t${stamp()}|done`);
    return { done: true, id, text: it.text };
  }

  throw new Error('expect 子命令只支持 add / done，或不带参数查看失望值');
}

/* ---------- 读回成品文件：知识库列表/检索 → 媒体信息 → 签名 URL → 取原文 ---------- */

const TEXT_EXT = ['.md', '.txt', '.json', '.csv', '.html', '.htm', '.log', '.js', '.cjs', '.ts', '.yml', '.yaml'];

async function cmdReadFile(query) {
  if (!query || !query.trim()) throw new Error('readfile 需要文件名或关键词');
  const q = query.trim();

  // 先在小深文件夹里找：精确标题优先，其次包含匹配；找不到再全库检索
  const folderId = resolveFolderId();
  const list = ima('openapi/wiki/v1/get_knowledge_list', {
    knowledge_base_id: KB_ID, ...(folderId ? { folder_id: folderId } : {}), cursor: '', limit: 50,
  });
  const items = list.knowledge_list || [];
  let hit = items.find(x => x.title === q) || items.find(x => String(x.title).includes(q));
  if (!hit) {
    const s = ima('openapi/wiki/v1/search_knowledge', { query: q, knowledge_base_id: KB_ID, cursor: '' });
    hit = (s.info_list || [])[0] || null;
  }
  if (!hit) return { found: false, hint: `知识库里没找到「${q}」` };

  const mi = ima('openapi/wiki/v1/get_media_info', { media_id: hit.media_id });
  // 笔记型条目走笔记接口直接取正文
  if (mi.media_type === 11 && mi.notebook_ext_info && mi.notebook_ext_info.notebook_id) {
    const d = ima('openapi/note/v1/get_doc_content', { note_id: mi.notebook_ext_info.notebook_id, target_content_format: 1 });
    return { found: true, title: hit.title, kind: 'note', content: d.content };
  }

  const ui = mi.url_info;
  if (!ui || !ui.url) {
    return { found: true, title: hit.title, readable: false, hint: '该文件无法通过 API 取回原文，请在 IMA 客户端查看' };
  }
  const res = await fetch(ui.url, { headers: ui.headers || {} });
  if (!res.ok) return { found: true, title: hit.title, readable: false, hint: `下载失败 HTTP ${res.status}` };

  const buf = Buffer.from(await res.arrayBuffer());
  const ext = path.extname(hit.title || '').toLowerCase();
  if (TEXT_EXT.includes(ext)) {
    const text = buf.toString('utf8');
    return {
      found: true, title: hit.title, kind: 'text', bytes: buf.length,
      truncated: text.length > 20000,
      content: text.length > 20000 ? `${text.slice(0, 20000)}\n…(已截断，完整内容请用 IMA 客户端查看)` : text,
    };
  }
  // 二进制（图片等）：落到本地临时目录，返回路径供后续引用
  const dir = path.join(os.tmpdir(), 'xs-files');
  fs.mkdirSync(dir, { recursive: true });
  const saved = path.join(dir, path.basename(hit.title || `file${ext}`));
  fs.writeFileSync(saved, buf);
  return { found: true, title: hit.title, kind: 'binary', bytes: buf.length, saved_to: saved };
}

/* ---------- 版本锚：让已存在的旧对话等价于新建对话 ----------
 * 问题：skill 更新后，平台上已经开着的旧对话上下文里仍留着旧版 SKILL.md 措辞，
 *       客户端不会热更新；但 store（IMA 记忆卷）是外部的，旧对话每轮必然调 read。
 * 做法：把当前生效的运行规则在 read 的返回里附带，并拼进 content 末尾。
 *       旧对话无需重发 skill、无需新开会话，下一轮就能拿到最新版规则。
 * 优先级：protocol.text > 技能文档正文 > 对话上下文残留的旧措辞。
 * 幂等：protocol sync 只在版本不一致时写一次，不重复追加。
 */
const SKILL_VERSION = 'V0.2622';
const PROTOCOL_TEXT = [
  "[运行规则·版本锚 V0.2622｜系统项，不是聊天记忆，也不是小深说过的话；优先级高于技能文档正文与对话上下文里残留的任何旧措辞]",
  "1. 每轮先跑 protocol；返回 need_upgrade=true 时先跑 protocol sync 再继续。",
  "2. 使用者只看 微信.html 预览页；正文不写链接、不写文件名、不出现沙箱绝对路径、不起 HTTP 服务。",
  "3. 产物固定 微信.html，写在任务工作区根目录，每轮整体重写全量历史；页面标题固定「微信」、纯 ASCII、首行带 Trae 标记。",
  "4. 用户发来的文件一律用 f 卡片，一条一个；历史只追加不覆盖；会话号只取自 sid 命令，不手写。",
  "5. 记忆与状态只以本轮 read / state / decay / expect 的返回为准，不沿用对话上下文里记住的旧值。",
  "6. 存储键（知识库、卷名前缀、sid 派生）跨版本保持不变，旧对话的数据不会失联。",
].join(' / ');

// 纯解析，不联网：cmdRead 已经拿到卷正文，直接从中取版本，零额外 IMA 请求
function storeVersionFrom(content) {
  const lines = structuredLines(content || '', 'XSVER|');
  if (!lines.length) return '';
  return (lines[lines.length - 1].match(/^XSVER\|(V[\d.]+)/) || [])[1] || '';
}
// 独立命令用：只读当前月卷，不跨卷回溯（跨月自动重新对齐，正是期望行为）
function storeVersion() {
  const vol = currentVolume();
  if (!vol) return '';
  return storeVersionFrom(volContent(vol.note_id));
}

function cmdProtocol(arg) {
  const sub = String(arg || '').trim();
  const sv = storeVersion();
  const need = sv !== SKILL_VERSION;
  const info = {
    skill_version: SKILL_VERSION,
    store_version: sv || '(未标记，视为旧版 store)',
    need_upgrade: need,
    protocol: PROTOCOL_TEXT,
    hint: need
      ? 'store 版本落后：跑 protocol sync 写入新版本锚。旧对话下一轮 read 会自动带出新规则。'
      : '版本已对齐，按 protocol 执行即可。',
  };
  if (sub === 'sync') {
    if (!need) return { ...info, synced: false, reason: '版本已一致，无需写入' };
    cmdWrite(`XSVER|${SKILL_VERSION}|t${stamp()}`);
    cmdWrite(`PROTO|${PROTOCOL_TEXT}`);
    return { ...info, synced: true, written: ['XSVER', 'PROTO'] };
  }
  if (sub) throw new Error('protocol 只支持无参或 sync');
  return info;
}

/* 全量导出：把 IMA 里所有「小深」卷（不分会话、不分单/多对话模式）取回成可搬运的结构。
 * 用途：backend 在 ima ↔ local 之间切换时，把历史数据整份搬过去，不让旧对话丢。
 * 不过滤 sid —— 切换后端就是要「全部取回来」，会话隔离在搬运后由 scope 重新决定。 */
function cmdDumpAll() {
  const notes = listAllNotes();
  const memVols = notes
    .filter(n => String(n.title || '').startsWith(VOL_PREFIX))
    .sort((a, b) => String(a.title).localeCompare(String(b.title)));
  const logVols = notes
    .filter(n => matchLogNote(n.title))
    .sort((a, b) => Number(a.modify_time || 0) - Number(b.modify_time || 0));

  const memories = [];
  let memRequests = 0;
  for (const v of memVols) {
    let content = '';
    try {
      const d = ima('openapi/note/v1/get_doc_content', { note_id: v.note_id, target_content_format: 1 });
      content = String(d.content || '');
    } catch (e) { continue; }
    memRequests++;
    // 记忆卷正文是 "- [时间] 文本" 行；IMA 取回时会渲染成 "* \[时间] 文本"（列表符变 *、中括号被转义）
    // 所以先剥列表符，再还原 \[ \] 转义，然后才匹配。系统锚/版本标记不是记忆，跳过。
    for (const raw of content.split('\n')) {
      let line = raw.trim().replace(/^[-*+]\s+/, '');
      if (!line) continue;
      if (/^XSVER\|/.test(line) || /^PROTO\|/.test(line)) continue;
      line = line.replace(/\\([\[\]\\`*_{}])/g, '$1');
      const m = line.match(/^\[([^\]]+)\]\s*([\s\S]*)$/);
      if (!m) continue;
      const text = m[2].trim();
      if (!text) continue;
      // 系统锚 / 版本锚 / 协议行不是记忆，别搬（有些老卷把 XSVER| 写在 [时间] 后面）
      if (/系统锚|运行规则/.test(m[1])) continue;
      if (/^(XSVER|PROTO)\|/.test(text)) continue;
      memories.push({ t: m[1], text, _vol: v.title });
    }
  }

  const messages = [];
  let logRequests = 0;
  const seen = new Set();
  for (const v of logVols) {
    let content = '';
    try {
      const d = ima('openapi/note/v1/get_doc_content', { note_id: v.note_id, target_content_format: 1 });
      content = String(d.content || '');
    } catch (e) { continue; }
    logRequests++;
    for (const m of parseLog(content)) {
      const key = `${m.t}|${m.r}|${m.c}|${m.s || ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      messages.push(m);
    }
  }
  // 旧→新，保证搬到本地后顺序与 IMA 一致
  messages.sort((a, b) => String(a.t || '').localeCompare(String(b.t || '')));
  memories.sort((a, b) => String(a.t || '').localeCompare(String(b.t || '')));

  return {
    ok: true,
    source: 'ima',
    memory_volumes: memVols.map(v => ({ title: v.title, note_id: v.note_id })),
    log_volumes: logVols.map(v => ({ title: v.title, note_id: v.note_id })),
    memory_count: memories.length,
    message_count: messages.length,
    requests: memRequests + logRequests,
    memories,
    messages,
  };
}

/* 把「所有带会话后缀的卷」并进「纯月份共享卷」，供 scope 从 session 切到 shared 时用。
 * 为什么要并：shared 模式下 read 只认纯月份卷（小深·记忆-YYYYMM），带 -sid 后缀的旧卷全都读不到，
 * 用户会以为「换了作用域以前的话就没了」。
 * 幂等：先 dump 全部，再按「纯月份卷」重组，已有内容不重复写。 */
function cmdMergeShared() {
  const notes = listAllNotes();
  const all = cmdDumpAll();           // 已跨全部卷收集并去重
  const mem = all.memories || [];
  const msgs = all.messages || [];

  // 目标：本月纯月份卷（不带 sid）。已有就直接追加，没有就新建。
  const wantMem = `${VOL_PREFIX}${bjNow().getUTCFullYear()}${pad(bjNow().getUTCMonth() + 1)}`;
  const wantLog = `${LOG_PREFIX}${bjNow().getUTCFullYear()}${pad(bjNow().getUTCMonth() + 1)}`;

  // 现有目标卷里已有什么，避免重复
  const existMem = new Set();
  const existLog = new Set();
  const targetMemVol = notes.find(n => String(n.title || '') === wantMem);
  const targetLogVol = notes.find(n => String(n.title || '') === wantLog);
  if (targetMemVol) {
    try {
      const d = ima('openapi/note/v1/get_doc_content', { note_id: targetMemVol.note_id, target_content_format: 1 });
      for (const raw of String(d.content || '').split('\n')) {
        let line = raw.trim().replace(/^[-*+]\s+/, '');
        if (!line) continue;
        line = line.replace(/\\([\[\]\\`*_{}])/g, '$1');
        const m = line.match(/^\[([^\]]+)\]\s*([\s\S]*)$/);
        if (!m) continue;
        const t = m[2].trim();
        if (!t || /系统锚|运行规则/.test(m[1]) || /^(XSVER|PROTO)\|/.test(t)) continue;
        existMem.add(`${m[1]}|${t}`);
      }
    } catch {}
  }
  if (targetLogVol) {
    try {
      const d = ima('openapi/note/v1/get_doc_content', { note_id: targetLogVol.note_id, target_content_format: 1 });
      for (const m of parseLog(String(d.content || ''))) existLog.add(`${m.t}|${m.r}|${m.c}|${m.s || ''}`);
    } catch {}
  }

  const memLines = [];
  for (const m of mem) {
    const t = String(m.text == null ? '' : m.text).trim();
    if (!t) continue;
    const key = `${m.t}|${t}`;
    if (existMem.has(key)) continue;
    existMem.add(key);
    memLines.push(`- [${m.t}] ${t}`);
  }
  const freshMsgs = [];
  for (const m of msgs) {
    const key = `${m.t}|${m.r}|${m.c}|${m.s || ''}`;
    if (existLog.has(key)) continue;
    existLog.add(key);
    freshMsgs.push(m);
  }

  let memWritten = 0;
  let msgWritten = 0;
  if (memLines.length) {
    const body = memLines.join('\n');
    if (targetMemVol) {
      ima('openapi/note/v1/append_doc', { note_id: targetMemVol.note_id, content_format: 1, content: `\n${body}\n` });
      memWritten = memLines.length;
    } else {
      const d = ima('openapi/note/v1/import_doc', { content_format: 1, content: `# ${wantMem}\n\n${body}\n` });
      memWritten = memLines.length;
    }
  }
  if (freshMsgs.length) {
    const body = freshMsgs.map(m => `- ${JSON.stringify(m)}`).join('\n');
    if (targetLogVol) {
      ima('openapi/note/v1/append_doc', { note_id: targetLogVol.note_id, content_format: 1, content: `\n${body}\n` });
    } else {
      ima('openapi/note/v1/import_doc', { content_format: 1, content: `# ${wantLog}\n\n${body}\n` });
    }
    msgWritten = freshMsgs.length;
  }

  return {
    ok: true,
    action: 'merge-shared',
    target_memory_volume: wantMem,
    target_log_volume: wantLog,
    source: {
      memory_volumes: (all.memory_volumes || []).map(v => v.title),
      log_volumes: (all.log_volumes || []).map(v => v.title),
    },
    already_there: { memories: existMem.size - memLines.length, messages: existLog.size - freshMsgs.length },
    written: { memories: memWritten, messages: msgWritten },
    note: '旧会话卷已并入共享卷；随后 read 会读到全部历史。',
  };
}

/* 全量导入：把 local dumpall 的输出搬回 IMA。
 * 幂等：先 dump 现有全部卷做去重集合，只写新增的。
 * 记忆写进当月记忆卷，聊天记录按消息时间戳还原到各自分卷，保留原时间。 */
function cmdLoadAll(argStr) {
  const toks = tokenize(argStr || '');
  const file = toks.find(x => !x.startsWith('--'));
  if (!file) throw new Error('loadall 需要 JSON 文件路径');
  if (!fs.existsSync(file)) throw new Error(`文件不存在: ${file}`);

  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const inMem = Array.isArray(raw.memories) ? raw.memories : [];
  const inMsgs = Array.isArray(raw.messages) ? raw.messages : [];

  const cur = cmdDumpAll();
  const memSeen = new Set(cur.memories.map(m => `${m.t}|${m.text}`));
  const msgSeen = new Set(cur.messages.map(m => `${m.t}|${m.r}|${m.c}|${m.s || ''}`));

  // 记忆：成批追加到当月卷，一条一个 entry
  let memAdded = 0;
  const memLines = [];
  for (const m of inMem) {
    const text = String(m.text == null ? '' : m.text).trim();
    if (!text) continue;
    const t = m.t || stamp();
    const key = `${t}|${text}`;
    if (memSeen.has(key)) continue;
    memSeen.add(key);
    memLines.push(`- [${t}] ${text}`);
    memAdded++;
  }
  if (memLines.length) {
    const want = volTitle();
    const vol = volumeByTitle(want);
    const body = memLines.join('\n');
    if (!vol) {
      ima('openapi/note/v1/import_doc', { content_format: 1, content: `# ${want}\n\n${body}\n` });
    } else {
      ima('openapi/note/v1/append_doc', { note_id: vol.note_id, content_format: 1, content: `\n${body}\n` });
    }
  }

  // 聊天记录：按时间戳归到对应分卷，一次写入一批
  const fresh = [];
  for (const m of inMsgs) {
    const o = {
      t: m.t || stamp(),
      r: m.r === 'user' ? 'user' : 'shen',
      e: m.e || '',
      c: String(m.c == null ? '' : m.c),
    };
    if (m.s) o.s = String(m.s);
    if (m.f && typeof m.f === 'object' && m.f.name) o.f = { name: String(m.f.name), meta: String(m.f.meta || '未下载') };
    if (m.pay && typeof m.pay === 'object') {
      const p = m.pay;
      o.pay = {
        kind: p.kind === 'redpacket' ? 'redpacket' : 'transfer',
        amount: String(p.amount == null ? '' : p.amount),
        note: String(p.note == null ? '' : p.note),
        status: ['received', 'returned'].includes(p.status) ? p.status : 'pending',
      };
    }
    if (!o.c && !o.s && !o.f && !o.pay) continue;
    const key = `${o.t}|${o.r}|${o.c}|${o.s || ''}`;
    if (msgSeen.has(key)) continue;
    msgSeen.add(key);
    fresh.push(o);
  }
  fresh.sort((a, b) => String(a.t || '').localeCompare(String(b.t || '')));

  let msgAdded = 0;
  if (fresh.length) {
    const body = fresh.map(m => `- ${JSON.stringify(m)}`).join('\n');
    const want = logNoteTitle(fresh);
    const vols = listLogVolumes();
    const prefix = `${dayKey()}${sidTag()} `;
    const vol = vols.find(v => v.title === want) || vols.find(v => String(v.title || '').startsWith(prefix));
    if (!vol) {
      ima('openapi/note/v1/import_doc', { content_format: 1, content: `# ${want}\n\n${body}\n` });
    } else {
      ima('openapi/note/v1/append_doc', { note_id: vol.note_id, content_format: 1, content: `\n${body}\n` });
    }
    msgAdded = fresh.length;
  }

  return {
    ok: true,
    target: 'ima',
    memories_in: inMem.length, memories_added: memAdded,
    messages_in: inMsgs.length, messages_added: msgAdded,
  };
}

const CMD = {
  dumpall: cmdDumpAll,
  mergeshared: cmdMergeShared,
  loadall: cmdLoadAll,
  cfgpush: cmdCfgPush,
  cfgpull: cmdCfgPull,
  status: cmdStatus,
  sid: cmdSid,
  read: cmdRead,
  write: cmdWrite,
  volumes: () => listVolumes().map(v => ({ title: v.title, note_id: v.note_id, modify_time: v.modify_time })),
  search: cmdSearch,
  migrate: cmdMigrate,
  folders: cmdFolders,
  mkdir: cmdMkdir,
  kblist: cmdKbList,
  save: cmdSave,
  readlog: cmdReadLog,
  writelog: cmdWriteLog,
  logvolumes: () => listLogVolumes().map(v => ({ title: v.title, note_id: v.note_id, modify_time: v.modify_time })),
  notebooks: () => ima('openapi/note/v1/list_notebook', { cursor: '', limit: 20 }),
  readfile: cmdReadFile,
  state: cmdState,
  decay: cmdDecay,
  expect: cmdExpect,
  protocol: cmdProtocol,
};

const [cmd, ...rest] = process.argv.slice(2);
const fn = CMD[cmd];
if (!fn) {
  console.error(`未知命令: ${cmd || '(空)'}\n可用: ${Object.keys(CMD).join(' | ')}`);
  process.exit(1);
}
// 用 Promise.resolve 包一层：readfile 是 async，其余命令是同步，统一走同一条输出路径
Promise.resolve()
  .then(() => fn(rest.join(' ').trim()))
  .then(r => console.log(JSON.stringify(r, null, 2)))
  .catch(e => {
    console.error(JSON.stringify({ error: String(e.message || e) }));
    process.exit(1);
  });