#!/usr/bin/env node
/* 小深 · 更新检查
 *
 * 去 GitHub 看有没有新版。只在「该查了」的时候真发请求，其余时候直接返回缓存。
 *
 * 用法：
 *   node scripts/update_check.cjs            # 按配置决定查不查（日常用这个）
 *   node scripts/update_check.cjs --force    # 强制查一次，忽略周期
 *   node scripts/update_check.cjs --status    # 只看本地记录，不发网络请求
 *
 * 设计要点：
 *   · GitHub 未认证 API 每小时只给 60 次。所以默认每天最多查一次，结果落盘缓存。
 *   · 查不到（断网 / 限流 / 404）不算错误：静默返回，绝不影响对话。
 *   · 版本比较按「数字段」比，v0.1521 > v0.1520，且 V1.0956 与 v0.1521 是两套编号，
 *     只比同一种前缀（都以 v/V 开头时逐段比数字），不做跨体系换算。
 */
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const https = require('node:https');

const HERE = __dirname;
const CFG_FILE = path.join(HERE, 'xs.config.json');
const CACHE_FILE = path.join(HERE, '.xs_update.json');

const REPO = 'YCW2012/shen-lingo';
const SITE = 'https://shen-lingo.pages.dev/';
const RELEASES = `https://api.github.com/repos/${REPO}/releases/latest`;
const TAGS = `https://api.github.com/repos/${REPO}/tags`;
const DAY_MS = 86400000;

function loadCfg() {
  try {
    const raw = JSON.parse(fs.readFileSync(CFG_FILE, 'utf8').replace(/^\uFEFF/, ''));
    return {
      update_check: ['off', 'daily', 'weekly'].includes(raw.update_check) ? raw.update_check : 'daily',
      update_channel: raw.update_channel === 'tags' ? 'tags' : 'release',
    };
  } catch { return { update_check: 'daily', update_channel: 'release' }; }
}

function loadCache() {
  try { return JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8')); } catch { return {}; }
}
function saveCache(o) {
  try { fs.writeFileSync(CACHE_FILE, JSON.stringify(o, null, 2), 'utf8'); } catch { /* 只读目录就算了 */ }
}

/* 版本号比较：拆数字段逐位比。返回 >0 表示 a 更新。
 * 注意：包内是 V1.xxxx（内部迭代号），GitHub tag 是 v0.xxxx（对外版号），
 * 两套体系不能直接比大小。所以「有没有新版」以「远端 tag 变了」为准（见 hasNew），
 * 这个函数只用于同体系内的辅助判断。 */
function cmpVer(a, b) {
  const norm = s => String(s || '').replace(/^[vV]/, '').split(/[.\-+]/).map(x => parseInt(x, 10)).filter(x => !isNaN(x));
  const A = norm(a), B = norm(b);
  const n = Math.max(A.length, B.length);
  for (let i = 0; i < n; i++) {
    const x = A[i] || 0, y = B[i] || 0;
    if (x !== y) return x - y;
  }
  return 0;
}

/* 是否算「有新版本」：
 *   1. 远端 tag 与上次记录的不同 → 一定是新的（作者发了新 release/tag）
 *   2. 首次检查（没有基线）→ 不算新，只把当前远端记成基线，避免一装好就喊「有新版本」
 *   3. 同体系（都以 v 开头且段数相近）时再补一次数值比较
 * 这样 V1.0956 与 v0.1521 不会因为数字大小误判。 */
function hasNew(remoteTag, lastSeenTag, localVer) {
  if (!remoteTag) return false;
  if (!lastSeenTag) return false;            // 首次只建基线
  if (String(remoteTag) !== String(lastSeenTag)) return true;
  return cmpVer(remoteTag, localVer) > 0;    // 同体系兜底
}

/* 本包版本：优先 VERSION 文件 */
function localVersion() {
  try { return fs.readFileSync(path.join(HERE, '..', 'VERSION'), 'utf8').trim(); } catch { return ''; }
}

function getJson(url, timeoutMs = 6000) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, {
      headers: {
        'User-Agent': 'xiaoshen-universal-update-check',
        'Accept': 'application/vnd.github+json',
      },
      timeout: timeoutMs,
    }, res => {
      let buf = '';
      res.setEncoding('utf8');
      res.on('data', c => { buf += c; if (buf.length > 2e6) req.destroy(new Error('响应过大')); });
      res.on('end', () => {
        if (res.statusCode === 404) return resolve({ __notFound: true });
        if (res.statusCode === 403 || res.statusCode === 429) return resolve({ __rateLimited: true });
        if (res.statusCode < 200 || res.statusCode >= 300) return reject(new Error('HTTP ' + res.statusCode));
        try { resolve(JSON.parse(buf)); } catch (e) { reject(new Error('返回非 JSON')); }
      });
    });
    req.on('timeout', () => { req.destroy(new Error('超时')); });
    req.on('error', reject);
  });
}

function due(cache, mode) {
  if (mode === 'off') return false;
  const last = Number(cache.last_check_ms || 0);
  if (!last) return true;
  const gap = mode === 'weekly' ? 7 * DAY_MS : DAY_MS;
  return Date.now() - last >= gap;
}

async function fetchRemote(channel) {
  if (channel === 'tags') {
    const d = await getJson(TAGS);
    if (d.__notFound) return { ok: false, reason: 'not_found' };
    if (d.__rateLimited) return { ok: false, reason: 'rate_limited' };
    if (!Array.isArray(d) || !d.length) return { ok: false, reason: 'empty' };
    return { ok: true, latest: d[0].name, source: 'tags', published_at: null };
  }
  const d = await getJson(RELEASES);
  if (d.__notFound) {
    // 没有 release 就退回 tags
    return fetchRemote('tags');
  }
  if (d.__rateLimited) return { ok: false, reason: 'rate_limited' };
  if (!d || !d.tag_name) return { ok: false, reason: 'empty' };
  return { ok: true, latest: d.tag_name, source: 'release', published_at: d.published_at || null, name: d.name || '' };
}

async function main() {
  const args = process.argv.slice(2);
  const force = args.includes('--force');
  const statusOnly = args.includes('--status');

  const cfg = loadCfg();
  const cache = loadCache();
  const local = localVersion();

  const base = {
    repo: REPO,
    site: SITE,
    local_version: local,
    mode: cfg.update_check,
    channel: cfg.update_channel,
    last_check: cache.last_check_at || null,
    cached_latest: cache.latest || null,
  };

  if (statusOnly) {
    const up = hasNew(cache.latest, cache.baseline, local);
    return { ...base, checked: false, has_update: up, latest: cache.latest || null, baseline: cache.baseline || null, note: '仅读本地记录，未发网络请求' };
  }

  if (!force && !due(cache, cfg.update_check)) {
    const up = hasNew(cache.latest, cache.baseline, local);
    const nextDue = cfg.update_check === 'weekly' ? 7 * DAY_MS : DAY_MS;
    return {
      ...base, checked: false, skipped: true,
      has_update: up, latest: cache.latest || null,
      next_check_in_hours: Math.max(0, Math.round((Number(cache.last_check_ms || 0) + nextDue - Date.now()) / 3600000)),
      note: cfg.update_check === 'off' ? '已在设置里关闭更新检查' : '还没到检查周期，用缓存',
    };
  }

  let remote;
  try {
    remote = await fetchRemote(cfg.update_channel);
  } catch (e) {
    // 网络问题：记一下时间但保留旧缓存，避免每轮都重试打满限流
    const next = { ...cache, last_check_ms: Date.now(), last_check_at: stamp(), last_error: String(e && e.message || e).slice(0, 120) };
    saveCache(next);
    return { ...base, checked: true, ok: false, reason: 'network', error: next.last_error, has_update: false, latest: cache.latest || null };
  }

  if (!remote.ok) {
    const next = { ...cache, last_check_ms: Date.now(), last_check_at: stamp(), last_error: remote.reason };
    saveCache(next);
    return { ...base, checked: true, ok: false, reason: remote.reason, has_update: false, latest: cache.latest || null };
  }

  const up = hasNew(remote.latest, cache.baseline, local);
  const next = {
    last_check_ms: Date.now(),
    last_check_at: stamp(),
    latest: remote.latest,
    baseline: cache.baseline || remote.latest,   // 首次检查只建基线，不喊「有新版本」
    source: remote.source,
    published_at: remote.published_at || null,
    last_error: null,
  };
  saveCache(next);

  return {
    ...base,
    checked: true, ok: true,
    latest: remote.latest,
    source: remote.source,
    published_at: remote.published_at || null,
    has_update: up,
    baseline: next.baseline,
    note: up
      ? `远端已更新到 ${remote.latest}（本包 ${local}）`
      : `已是最新（本包 ${local}，远端 ${remote.latest}）`,
  };
}

function stamp() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

main()
  .then(r => { process.stdout.write(JSON.stringify(r, null, 2) + '\n'); })
  .catch(e => { process.stdout.write(JSON.stringify({ ok: false, error: String(e && e.message || e) }, null, 2) + '\n'); process.exit(1); });
