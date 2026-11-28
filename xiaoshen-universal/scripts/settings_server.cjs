#!/usr/bin/env node
/* 小深通用包 · 本地设置服务（Node 版，零依赖）。
 *
 * 只监听 127.0.0.1；只读写同目录的 xs.config.json；可写键与合法值全部来自 settings-schema.cjs。
 * 无外部请求、无凭证、无 localStorage/Cookie。
 *
 * 为什么用 Node：包内 xs.cjs / build_html.cjs 都依赖 Node，
 * Node 是硬依赖一定存在；Python 不保证（TRAE 环境即无 Python）。
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

// 白名单与默认值全部来自单一数据源 settings-schema.cjs，本文件不重复定义。
const SCHEMA_MOD = require('./settings-schema.cjs');
const KEYS = SCHEMA_MOD.KEYS;
const DEFAULTS = SCHEMA_MOD.DEFAULTS;
const ORDER = SCHEMA_MOD.ORDER;

const HERE = __dirname;
const CONFIG_PATH = path.join(HERE, 'xs.config.json');
const PAGE_PATH = path.resolve(HERE, '..', 'setup.html');
const VERSION_PATH = path.resolve(HERE, '..', 'VERSION');

function readVersion() {
  try { return fs.readFileSync(VERSION_PATH, 'utf8').trim(); } catch (e) { return 'unknown'; }
}

/* 实际运行方案：页面光看 config 会骗人——backend=ima 但没凭证时 bootstrap 会降级 local，
 * 配置里还写着 ima。直接跑一次 detect 拿 plan，让页面显示「实际跑在哪」。 */
function detectPlan() {
  try {
    const r = spawnSync(process.execPath, [path.join(HERE, 'bootstrap.cjs'), 'detect'], {
      encoding: 'utf8', timeout: 8000, cwd: HERE,
    });
    if (r.status !== 0 || !r.stdout) return null;
    const j = JSON.parse(r.stdout);
    if (!j || !j.plan) return null;
    return {
      backend: j.plan.backend,
      backend_fallback: j.plan.backend_fallback || null,
      store_script: j.plan.store_script,
      node: j.node,
      credentials: { client_id: !!(j.credentials && j.credentials.client_id), api_key: !!(j.credentials && j.credentials.api_key) },
      /* 按 schema 动态生成的两块，页面靠它们显示「实际运行」与只读信息 */
      settings: j.plan.settings || {},
      readonly: j.plan.readonly || {},
    };
  } catch (e) {
    return null;
  }
}

// 递归找 key，返回 { holder, key, value }；找不到返回 null。
function findKey(obj, key) {
  if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
    if (Object.prototype.hasOwnProperty.call(obj, key)) {
      return { holder: obj, key: key, value: obj[key] };
    }
    for (const k of Object.keys(obj)) {
      const r = findKey(obj[k], key);
      if (r) return r;
    }
  }
  return null;
}

function loadCfg(p) {
  if (!fs.existsSync(p)) return {};
  let raw = fs.readFileSync(p, 'utf8');
  // 兼容带 BOM 的文件
  if (raw.charCodeAt(0) === 0xfeff) raw = raw.slice(1);
  const data = JSON.parse(raw);
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('xs.config.json 顶层不是对象');
  }
  return data;
}

// 只返回 4 个开关键（递归取值），缺失或不合法用默认值。
function publicCfg(data) {
  const out = {};
  for (const k of Object.keys(KEYS)) {
    const r = findKey(data, k);
    let v = r ? r.value : null;
    if (typeof v !== 'string' || KEYS[k].indexOf(v) === -1) v = DEFAULTS[k];
    out[k] = v;
  }
  return out;
}

// 原位更新：已存在的键原地改值（保序）；缺失的键补在顶层。
function applyCfg(data, changes) {
  for (const k of Object.keys(changes)) {
    const r = findKey(data, k);
    if (r) r.holder[r.key] = changes[k];
    else data[k] = changes[k];
  }
  return data;
}

// 原子写：先写 .tmp 再 rename，避免中途断电写坏配置。
function saveCfg(p, data) {
  const tmp = p + '.tmp';
  const text = JSON.stringify(data, null, 2) + '\n';
  fs.writeFileSync(tmp, text, { encoding: 'utf8' });
  fs.renameSync(tmp, p);
}

function sendJson(res, code, obj) {
  const body = Buffer.from(JSON.stringify(obj), 'utf8');
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function servePage(res) {
  if (!fs.existsSync(PAGE_PATH)) {
    sendJson(res, 404, { ok: false, error: 'setup.html not found' });
    return;
  }
  const body = fs.readFileSync(PAGE_PATH);
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function handleGet(req, res, pathname) {
  if (pathname === '/' || pathname === '/index.html' || pathname === '/setup.html') {
    servePage(res);
    return;
  }
  if (pathname === '/api/config') {
    try {
      const cfg = publicCfg(loadCfg(CONFIG_PATH));
      sendJson(res, 200, { ok: true, config: cfg, version: readVersion(), plan: detectPlan() });
    } catch (e) {
      sendJson(res, 500, { ok: false, error: String(e && e.message || e) });
    }
    return;
  }
  sendJson(res, 404, { ok: false, error: 'not found' });
}

function handlePost(req, res, pathname, raw) {
  if (pathname !== '/api/config') {
    sendJson(res, 404, { ok: false, error: 'not found' });
    return;
  }
  let payload;
  try {
    payload = JSON.parse(raw);
  } catch (e) {
    sendJson(res, 400, { ok: false, error: 'bad json' });
    return;
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) || !Object.keys(payload).length) {
    sendJson(res, 400, { ok: false, error: 'empty payload' });
    return;
  }
  // 严格校验：只收 4 个已知键、值必须在白名单内。
  for (const k of Object.keys(payload)) {
    if (!KEYS[k]) {
      sendJson(res, 400, { ok: false, error: 'unknown key: ' + k });
      return;
    }
    const v = payload[k];
    if (typeof v !== 'string' || KEYS[k].indexOf(v) === -1) {
      sendJson(res, 400, { ok: false, error: 'invalid value for ' + k });
      return;
    }
  }
  try {
    const data = applyCfg(loadCfg(CONFIG_PATH), payload);
    saveCfg(CONFIG_PATH, data);
    // 保存后立刻重算 plan：backend 一改，「实际运行」可能跟着变（比如 ima 无凭证降级 local）。
    // 不把 plan 一起回给页面，页面就会一直显示旧的实际运行值，直到刷新。
    sendJson(res, 200, { ok: true, config: publicCfg(data), plan: detectPlan(), version: readVersion() });
  } catch (e) {
    sendJson(res, 500, { ok: false, error: String(e && e.message || e) });
  }
}

function createServer() {
  return http.createServer((req, res) => {
    let pathname = '/';
    try {
      pathname = new URL(req.url, 'http://127.0.0.1').pathname;
    } catch (e) {
      pathname = '/';
    }
    if (req.method === 'GET') {
      handleGet(req, res, pathname);
      return;
    }
    if (req.method === 'POST') {
      const chunks = [];
      let size = 0;
      req.on('data', (c) => {
        size += c.length;
        if (size > 64 * 1024) { // 64KB 上限，防滥用
          res.writeHead(413, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ ok: false, error: 'payload too large' }));
          req.destroy();
          return;
        }
        chunks.push(c);
      });
      req.on('end', () => {
        if (res.writableEnded) return;
        handlePost(req, res, pathname, Buffer.concat(chunks).toString('utf8'));
      });
      return;
    }
    sendJson(res, 405, { ok: false, error: 'method not allowed' });
  });
}

function parseArgs(argv) {
  const out = { port: 8765, host: '127.0.0.1' };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--port' && argv[i + 1]) { out.port = parseInt(argv[++i], 10); }
    else if (a === '--host' && argv[i + 1]) { out.host = argv[++i]; }
    else if (a === '-h' || a === '--help') { out.help = true; }
  }
  return out;
}

function main() {
  const args = parseArgs(process.argv);
  if (args.help) {
    console.log('用法：node scripts/settings_server.cjs [--port 8765] [--host 127.0.0.1]');
    return;
  }
  const server = createServer();
  server.on('error', (e) => {
    if (e && e.code === 'EADDRINUSE') {
      console.error('端口 ' + args.port + ' 已被占用，换一个：--port 8766');
      process.exit(1);
    }
    console.error('启动失败：' + (e && e.message || e));
    process.exit(1);
  });
  server.listen(args.port, args.host, () => {
    console.log('小深设置服务：http://' + args.host + ':' + args.port + '/');
    console.log('配置文件：' + CONFIG_PATH);
    console.log('按 Ctrl+C 停止');
  });
}

module.exports = { createServer, publicCfg, applyCfg, findKey, loadCfg, saveCfg, KEYS, DEFAULTS, CONFIG_PATH };

if (require.main === module) main();
