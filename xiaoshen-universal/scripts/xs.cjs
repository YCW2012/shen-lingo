#!/usr/bin/env node
/* 小深 · 通用存储分发器
 * SKILL.md 里所有命令统一写成：node <SKILL_DIR>/scripts/xs.cjs <命令> [参数]
 * 本脚本读 xs.config.json，按 backend（ima/local）把命令原样转发给对应存储脚本。
 * 无凭证时 ima 自动降级 local，与 bootstrap.cjs detect 的判定一致。
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const HERE = __dirname;
const CFG_FILE = path.join(HERE, 'xs.config.json');
const SCRIPT_IMA = path.join(HERE, 'xs_memory.cjs');
const SCRIPT_LOCAL = path.join(HERE, 'xs_local.cjs');

function loadConfig() {
  let raw = {};
  try { raw = JSON.parse(fs.readFileSync(CFG_FILE, 'utf8')); } catch {}
  const c = Object.assign({ backend: 'ima', kb_id: '' }, raw);
  return ['ima', 'local'].includes(c.backend) ? c : Object.assign({}, c, { backend: 'ima' });
}
function exists(p) { try { fs.accessSync(p); return true; } catch { return false; } }
function credOk() {
  const home = os.homedir();
  const id = !!(process.env.IMA_CLIENT_ID || process.env.IMA_OPENAPI_CLIENTID)
    || exists(path.join(home, '.config', 'ima', 'client_id'));
  const key = !!(process.env.IMA_API_KEY || process.env.IMA_OPENAPI_APIKEY)
    || exists(path.join(home, '.config', 'ima', 'api_key'));
  return id && key;
}

const cfg = loadConfig();
let backend = cfg.backend;
if (backend === 'ima' && !credOk()) backend = 'local';
const target = backend === 'ima' ? SCRIPT_IMA : SCRIPT_LOCAL;

// 环境变量注入：KB_ID 只在 ima 且配置里指定时覆盖；产物名按配置统一
const env = Object.assign({}, process.env);
if (backend === 'ima' && cfg.kb_id) env.XS_KB_ID = cfg.kb_id;
if (cfg.kb_folder) env.XS_KB_FOLDER = cfg.kb_folder;
if (cfg.artifact) env.XS_LOCAL_ARTIFACT = cfg.artifact;
// 聊天笔记分卷粒度：day / week / month（默认 month），传给 xs_memory.cjs
if (cfg.log_granularity) env.XS_LOG_GRAN = cfg.log_granularity;

const args = process.argv.slice(2);

/* ---------- 设置编码执行：node xs.cjs apply-settings "XS1|backend|scope|vision|log_granularity" ----------
 * 设置页离线态只吐一段编码，由这里确定性解析。
 * 不让 Agent 自己读自然语言改 JSON——配置落盘必须可重复、可校验、错就报错。
 * 复用 settings_server.cjs 的白名单与原子写，避免两套逻辑漂移。
 */
if (args[0] === 'apply-settings' || args[0] === 'apply') {
  const S = require('./settings_server.cjs');
  const ORDER = require('./settings-schema.cjs').ORDER;
  const code = String(args[1] || '').trim();
  const fail = (msg) => {
    console.log(JSON.stringify({ ok: false, error: msg }));
    process.exit(1);
  };
  if (!code) fail('缺少编码，用法：node xs.cjs apply-settings "XS2|backend=ima;scope=session;vision=auto;log_granularity=month"');
  const parts = code.split('|');
  const ver = parts[0].trim();

  // 键名与取值校验走同一处，两种格式共用
  const check = (k, v) => {
    if (!Object.prototype.hasOwnProperty.call(S.KEYS, k)) {
      fail('未知键：' + k + '（可选 ' + Object.keys(S.KEYS).join(' / ') + '）');
    }
    if (S.KEYS[k].indexOf(v) === -1) {
      fail(k + ' 取值不合法：' + v + '（可选 ' + S.KEYS[k].join(' / ') + '）');
    }
    return v;
  };

  const changes = {};
  if (ver === 'XS1') {
    // 旧定长格式：XS1|backend|scope|vision|...，段数随 schema 走，不能写死 5
    if (parts.length !== ORDER.length + 1) {
      fail('XS1 编码应有 ' + (ORDER.length + 1) + ' 段（XS1 + ' + ORDER.length + ' 项），实际 ' + parts.length + ' 段');
    }
    for (let i = 0; i < ORDER.length; i++) {
      const k = ORDER[i];
      changes[k] = check(k, String(parts[i + 1] || '').trim());
    }
  } else if (ver === 'XS2') {
    // 可扩展格式：XS2|k=v;k=v，可以只给要改的键
    const body = parts.slice(1).join(';');
    const segs = body.split(';').map((s) => s.trim()).filter(Boolean);
    if (!segs.length) fail('XS2 编码里没有任何设置项');
    for (const seg of segs) {
      const eq = seg.indexOf('=');
      if (eq < 1) fail('XS2 每项应写成 k=v，收到：' + seg);
      const k = seg.slice(0, eq).trim();
      const v = seg.slice(eq + 1).trim();
      if (Object.prototype.hasOwnProperty.call(changes, k)) {
        fail('重复键：' + k + '（同一编码里同一项只能出现一次）');
      }
      changes[k] = check(k, v);
    }
  } else if (ver === 'X3') {
    // 超短格式：X3|0000 —— 每一位是 ORDER 顺序里对应键的取值下标。
    // 页面默认生成这个；加键后位数自动变长，解析端按 ORDER.length 校验。
    const digits = parts.slice(1).join('').trim();
    if (!/^\d+$/.test(digits)) fail('X3 编码应形如 X3|0000，收到：' + code);
    if (digits.length !== ORDER.length) {
      fail('X3 编码应有 ' + ORDER.length + ' 位数字（对应 ' + ORDER.join(' / ') + '），实际 ' + digits.length + ' 位');
    }
    for (let i = 0; i < ORDER.length; i++) {
      const k = ORDER[i];
      const opts = S.KEYS[k];
      const idx = Number(digits[i]);
      if (!Number.isInteger(idx) || idx < 0 || idx >= opts.length) {
        fail(k + ' 的第 ' + digits[i] + ' 个取值不存在（该键有 ' + opts.length + ' 个：' + opts.join(' / ') + '）');
      }
      changes[k] = opts[idx];
    }
  } else {
    fail('编码必须以 X3（最短）或 XS2 / XS1 开头，收到：' + ver);
  }
  try {
    const data = S.applyCfg(S.loadCfg(S.CONFIG_PATH), changes);
    S.saveCfg(S.CONFIG_PATH, data);
    const cfg = S.publicCfg(data);
    // 同步刷新设置页的离线基线：页面离线态靠 LAST_SYNC 显示「上次同步值」。
    // 由脚本保证一致，不依赖 Agent 手动改页面。基线没同步成功要如实报出来。
    let baselineSynced = false;
    try {
      const PAGE = path.resolve(HERE, '..', 'setup.html');
      let html = fs.readFileSync(PAGE, 'utf8');
      const d = new Date();
      const p2 = (n) => String(n).padStart(2, '0');
      const ts = d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
      let next = html.replace(/var LAST_SYNC = \{[^\n]*\};/, 'var LAST_SYNC = ' + JSON.stringify(cfg) + ';');
      next = next.replace(/var LAST_SYNC_AT = "[^"]*";/, 'var LAST_SYNC_AT = "' + ts + '";');
      if (next !== html) { fs.writeFileSync(PAGE, next, 'utf8'); baselineSynced = true; }
    } catch (e) { /* 页面不存在时跳过，下面会如实报 baseline_synced:false */ }
    console.log(JSON.stringify({ ok: true, applied: changes, config: cfg, baseline_synced: baselineSynced }));
    process.exit(0);
  } catch (e) {
    fail('写入失败：' + (e && e.message || e));
  }
}

/* ---------- 烘焙设置项表：node xs.cjs sync-schema ----------
 * settings-schema.cjs 是唯一数据源；页面离线态没有网络，只能内嵌一份。
 * 这个命令把内嵌块重写一遍，保证「加一个键只改 schema 一处」。
 */
if (args[0] === 'sync-schema') {
  const schema = require('./settings-schema.cjs');
  const PAGE = path.resolve(HERE, '..', 'setup.html');
  const failS = (msg) => { console.log(JSON.stringify({ ok: false, error: msg })); process.exit(1); };
  let html;
  try { html = fs.readFileSync(PAGE, 'utf8'); } catch (e) { failS('读不到 setup.html：' + (e && e.message || e)); }

  // 先确认页面里真有烘焙块，再谈替换。「替换前后相同」说明已经是最新，不是错误。
  if (!/var SCHEMA = \[[^\n]*\];/.test(html)) {
    failS('setup.html 里找不到 var SCHEMA = [...]; 烘焙块，无法同步');
  }

  const baked = 'var SCHEMA = ' + schema.bakedJson() + ';';
  let next = html.replace(/var SCHEMA = \[[^\n]*\];/, baked);

  // 基线兜底：离线页靠 LAST_SYNC 显示值，缺键会渲染成 undefined。
  // 用 schema 的默认值补齐缺失键，已存在的键一律不动。
  let baselineFilled = [];
  const mBase = next.match(/var LAST_SYNC = (\{[^\n]*\});/);
  if (mBase) {
    let cur = {};
    try { cur = JSON.parse(mBase[1]); } catch (e) { cur = {}; }
    const merged = {};
    for (const k of schema.ORDER) {
      if (cur[k] !== undefined) merged[k] = cur[k];
      else { merged[k] = schema.DEFAULTS[k]; baselineFilled.push(k); }
    }
    const line = 'var LAST_SYNC = ' + JSON.stringify(merged) + ';';
    next = next.replace(/var LAST_SYNC = \{[^\n]*\};/, line);
  }

  const changed = next !== html;
  if (changed) fs.writeFileSync(PAGE, next, 'utf8');

  /* X3 是位置码：一位十进制只能表示 0-9，某个键的取值超过 10 个就没法压成 1 位。
     这里提前告警，别等用户点了配置才发现编码不出来。 */
  const tooWide = schema.ORDER.filter((k) => schema.KEYS[k].length > 10);
  const warnings = [];
  if (tooWide.length) {
    warnings.push(tooWide.map((k) => k + ' 有 ' + schema.KEYS[k].length + ' 个取值，超过 10 个，X3 编码无法表示；该键请改用 XS2|' + k + '=... 设置').join('；'));
  }
  if (schema.READONLY.length) {
    warnings.push('只读项 ' + schema.READONLY.join(' / ') + ' 不进 X3、不写配置（仅展示）');
  }

  console.log(JSON.stringify({
    ok: true,
    keys: schema.ORDER,
    readonly: schema.READONLY,
    changed,                       // false = 内容已经是最新，不是失败
    baseline_filled: baselineFilled,
    warnings,
    page: PAGE,
  }));
  process.exit(0);
}

const r = spawnSync(process.execPath, [target].concat(args), {
  stdio: 'inherit', env, cwd: process.cwd()
});
if (r.error) {
  console.error(JSON.stringify({ ok: false, error: String(r.error) }));
  process.exit(1);
}
process.exit(r.status == null ? 1 : r.status);
