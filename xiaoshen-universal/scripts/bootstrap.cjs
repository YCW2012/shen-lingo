#!/usr/bin/env node
/* 小深 · 通用技能环境自检与装配
 * 命令：
 *   node bootstrap.cjs detect           输出当前装配方案（JSON，给 Agent 读）
 *   node bootstrap.cjs apply            按 xs.config.json 落地作用域(.xs_scope)等
 *   node bootstrap.cjs doctor           人类可读的诊断报告
 * 纯本地：只读配置文件、凭证存在性（不读值）、Node 版本；不联网、不写凭证。
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const HERE = __dirname;
const CFG_FILE = path.join(HERE, 'xs.config.json');
const SCOPE_FILE = path.join(HERE, '.xs_scope');
// 四项环境开关的默认值统一从 settings-schema.cjs 取，避免与页面显示的那套打架。
const SETTINGS_SCHEMA = require('./settings-schema.cjs');
const DEFAULTS = Object.assign({
  kb_id: '', kb_folder: '', artifact: '微信.html',
}, SETTINGS_SCHEMA.DEFAULTS);
// 未指定 KB 时回退到存储脚本自身的内置默认（xs_memory.cjs 用 XS_KB_ID 或内置 ID）
const KB_FALLBACK = 'ima_kb_IXtlip39';
const FOLDER_FALLBACK = '小深';

function loadConfig() {
  let raw = {};
  try { raw = JSON.parse(fs.readFileSync(CFG_FILE, 'utf8')); }
  catch (e) { /* 配置缺失/损坏 → 全用默认 */ }
  const cfg = Object.assign({}, DEFAULTS, raw);
  // 归一化 + 非法值回退默认。合法值一律取自 settings-schema.cjs，这里不再硬编码，
  // 否则 schema 加了新取值（比如 log_granularity=hour），apply-settings 写得进、
  // detect 却会静默回落成默认值。
  for (const k of SETTINGS_SCHEMA.ORDER) {
    if (!SETTINGS_SCHEMA.KEYS[k].includes(cfg[k])) cfg[k] = DEFAULTS[k];
  }
  return cfg;
}

function exists(p) { try { fs.accessSync(p); return true; } catch { return false; } }

function credentialStatus() {
  const envId = !!(process.env.IMA_CLIENT_ID || process.env.IMA_OPENAPI_CLIENTID);
  const envKey = !!(process.env.IMA_API_KEY || process.env.IMA_OPENAPI_APIKEY);
  const home = os.homedir();
  const fileId = exists(path.join(home, '.config', 'ima', 'client_id'));
  const fileKey = exists(path.join(home, '.config', 'ima', 'api_key'));
  return {
    client_id: envId || fileId,
    api_key: envKey || fileKey,
    source: {
      client_id: envId ? 'env' : (fileId ? 'file' : 'none'),
      api_key: envKey ? 'env' : (fileKey ? 'file' : 'none')
    }
  };
}

/* 可写项的实际生效值：目前只有 backend 会因为降级而偏离配置，其余原样。
 * 以后哪个键在运行时被改写，在这里补一条分支即可。 */
function effectiveValues(cfg, usable, fallback) {
  const out = {};
  for (const k of SETTINGS_SCHEMA.ORDER) out[k] = cfg[k];
  out.backend = usable ? (fallback || cfg.backend) : cfg.backend;
  return out;
}

/* 只读项的当前值。特殊键在这里映射，其余直接取配置。 */
function readonlyValues(cfg, backend) {
  const out = {};
  for (const k of SETTINGS_SCHEMA.READONLY) {
    if (k === 'kb_folder') out[k] = backend === 'ima' ? (cfg.kb_folder || FOLDER_FALLBACK) : null;
    else out[k] = cfg[k];
  }
  return out;
}

function detect() {
  const cfg = loadConfig();
  const cred = credentialStatus();
  const backend = cfg.backend;
  const credOk = cred.client_id && cred.api_key;
  let usable = backend === 'local' || (backend === 'ima' && credOk);
  let fallback = null;
  if (backend === 'ima' && !credOk) {
    fallback = 'local';
    usable = true;
  }
  return {
    ok: true,
    skill_version: (() => { try { return fs.readFileSync(path.join(HERE, '..', 'VERSION'), 'utf8').trim(); } catch { return 'unknown'; } })(),
    config: cfg,
    node: process.version,
    credentials: cred,
    plan: {
      backend: usable ? (fallback || backend) : backend,
      backend_fallback: fallback,               // ima 无凭证 → local，非 null 表示已降级
      store_script: (fallback || backend) === 'ima' ? 'scripts/xs_memory.cjs' : 'scripts/xs_local.cjs',
      scope: cfg.scope,
      scope_file: '.xs_scope',
      vision: cfg.vision,
      vision_mode: cfg.vision === 'off' ? 'numeric-only' : (cfg.vision === 'on' ? 'screenshot' : 'agent-decides'),
      log_granularity: cfg.log_granularity,
      artifact: cfg.artifact,
      kb_id: backend === 'ima' ? (cfg.kb_id || KB_FALLBACK) : null,
      kb_folder: backend === 'ima' ? (cfg.kb_folder || FOLDER_FALLBACK) : null,
      kb_id_from_config: !!cfg.kb_id,
      /* 下面两块按 settings-schema.cjs 动态生成：加了新键这里自动跟上，
         不会再出现「页面显示配置值、实际运行却用常量」的分裂。 */
      settings: effectiveValues(cfg, usable, fallback),
      readonly: readonlyValues(cfg, backend),
    },
    hints: []
  };
}

function apply() {
  const cfg = loadConfig();
  fs.writeFileSync(SCOPE_FILE, cfg.scope + '\n', 'utf8');
  return {
    ok: true,
    applied: true,
    scope: cfg.scope,
    scope_file: '.xs_scope',
    note: 'xs.config.json 由 setup.html 生成；本命令仅按配置落地 .xs_scope。'
  };
}

function doctor() {
  const d = detect();
  const L = [];
  L.push('小深 · 通用技能诊断');
  L.push('  版本      ' + d.skill_version);
  L.push('  Node      ' + d.node);
  L.push('  ---- 配置（按 settings-schema.cjs 动态输出）----');
  const pad = (s) => s + ' '.repeat(Math.max(1, 12 - s.length * 2));
  for (const s of SETTINGS_SCHEMA.SCHEMA) {
    if (s.type === 'readonly') {
      const v = d.plan.readonly[s.key];
      L.push('  ' + pad(s.label) + (v === null || v === undefined || v === '' ? '-' : v) + '  [只读]');
      continue;
    }
    const v = d.config[s.key];
    const eff = d.plan.settings[s.key];
    let line = '  ' + pad(s.label) + v;
    if (eff !== v) line += '  [实际 ' + eff + (s.key === 'backend' && d.plan.backend_fallback ? '，无凭证已降级' : '') + ']';
    if (s.key === 'vision') line += ' (' + d.plan.vision_mode + ')';
    L.push(line);
  }
  L.push('  KB ID     ' + (d.plan.kb_id || '-') + (d.plan.kb_id_from_config ? '' : ' [内置默认]'));
  L.push('  ---- 凭证（只看存在性，不读值）----');
  L.push('  client_id ' + (d.credentials.client_id ? 'OK (' + d.credentials.source.client_id + ')' : '缺失'));
  L.push('  api_key   ' + (d.credentials.api_key ? 'OK (' + d.credentials.source.api_key + ')' : '缺失'));
  L.push('  ---- 装配方案 ----');
  L.push('  存储脚本  ' + d.plan.store_script);
  L.push('  可运行    ' + (d.plan.backend_fallback || d.config.backend === 'local' || d.credentials.client_id && d.credentials.api_key ? '是' : '否'));
  return L.join('\n');
}

const cmd = (process.argv[2] || 'detect').toLowerCase();
if (cmd === 'detect') {
  console.log(JSON.stringify(detect(), null, 2));
} else if (cmd === 'apply') {
  console.log(JSON.stringify(apply(), null, 2));
} else if (cmd === 'doctor') {
  console.log(doctor());
} else {
  console.log(JSON.stringify({ ok: false, error: 'unknown command: ' + cmd, usage: ['detect', 'apply', 'doctor'] }, null, 2));
  process.exitCode = 1;
}
