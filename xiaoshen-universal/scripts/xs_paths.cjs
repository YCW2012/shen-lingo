#!/usr/bin/env node
/* 小深 · 存储路径规划（本地真目录 / IMA 标题前缀，共用一套逻辑路径）
 *
 * 背景：
 *   IMA 的 note API 只能建「笔记」，**没有创建目录的接口**（openapi/note 只有 import/append/list/get）。
 *   所以同一套分类在两端的落地方式不同：
 *     · 本地（.xs_local）：真实目录树，`联系人A/会话数据/2026/12/记录.md`
 *     · IMA：笔记标题即路径，`联系人A·会话数据·2026-12`（用 · 分隔层级）
 *
 * 逻辑分类（对齐 成品/ima号-知识库目录结构.drawio）：
 *   <联系人>/
 *     ├── 人格配置/       persona    → 分类-N.md
 *     ├── 记忆/           memory     → 分类-N.md
 *     └── 会话数据/       session    → <年>/<月|周|日>/记录.md
 *
 * 分卷粒度（xs.config.json 的 log_granularity）只影响「会话数据」下的层级深度：
 *   month → 会话数据/2026/12/          （一个月一个文件夹，默认）
 *   week  → 会话数据/2026/W49/
 *   day   → 会话数据/2026/12/12/
 *
 * 关键：所有路径都由本模块算，脚本里不要自己拼字符串——改规则只改这一处。
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

/* ---------- 分类常量（改这里 = 改全项目目录名） ---------- */
/* 完整分类表 —— 严格对齐 成品/ima号-知识库目录结构.drawio
 * 之前只有 persona/memory/session 三类，这一版把朋友圈/回收站/产出/附件全补齐。
 * 两端（IMA 知识库目录、本地 .xs_local 目录）共用同一张表。 */
const CAT = {
  persona:  { dir: '人格配置', ima: '人格配置' },
  memory:   { dir: '记忆', ima: '记忆' },
  session:  { dir: '会话数据', ima: '会话数据' },
  moments:  { dir: '朋友圈', ima: '朋友圈' },
  recycle:  { dir: '回收站', ima: '回收站' },
  ai:       { dir: 'AI 产出文件', ima: 'AI 产出文件' },
  upload:   { dir: '上传文件/图片', ima: '上传文件/图片' },
  talk:     { dir: '对话数据', ima: '对话数据' },
};
const DEFAULT_CONTACT = '默认联系人';
const RECYCLE = '回收站';

const pad = n => String(n).padStart(2, '0');

/* 北京时间 */
const bjNow = (d = new Date()) => new Date(d.getTime() + 8 * 3600 * 1000);

/* ISO 周号：2026-W49 */
function isoWeek(d) {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const w = Math.ceil((((t - y0) / 86400000) + 1) / 7);
  return `${t.getUTCFullYear()}-W${pad(w)}`;
}

/* 时间 → 分卷层级数组
 * month → ['2026','12']
 * week  → ['2026','W49']
 * day   → ['2026','12','12']
 */
function bucketParts(gran, d = bjNow()) {
  const g = ['day', 'week', 'month'].includes(gran) ? gran : 'month';
  const y = String(d.getUTCFullYear());
  if (g === 'day') return [y, pad(d.getUTCMonth() + 1), pad(d.getUTCDate())];
  if (g === 'week') return [y, isoWeek(d).split('-')[1]];
  return [y, pad(d.getUTCMonth() + 1)];
}

/* 时间 → IMA 标题里的周期键（保持可排序、定长）
 * month → 202612 / week → 2026-W49 / day → 2026-12-12
 */
function bucketKey(gran, d = bjNow()) {
  const g = ['day', 'week', 'month'].includes(gran) ? gran : 'month';
  if (g === 'day') return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  if (g === 'week') return isoWeek(d);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}`;
}

/* ---------- 本地：真实路径 ---------- */

/* 联系人目录（非法字符替换，保证跨平台可建） */
function safeName(s) {
  return String(s || DEFAULT_CONTACT)
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .replace(/^\.+$/, '_')
    .slice(0, 60) || DEFAULT_CONTACT;
}

/* 本地相对目录：<联系人>/<分类>/<分卷层级...> */
function localDir(root, { contact, cat, gran, date, recycled, momentId, talk, ai, upload } = {}) {
  const c = safeName(contact);
  const catDir = (CAT[cat] || CAT.session).dir;
  const parts = [root];
  if (recycled) parts.push(RECYCLE);
  parts.push(c, catDir);
  if (cat === 'session') {
    parts.push(...bucketParts(gran, date));
    if (talk) parts.push(CAT.talk.dir);
  }
  if (cat === 'moments' && momentId) parts.push(safeName(momentId));
  if (ai) parts.push(CAT.ai.dir);
  if (upload) parts.push(CAT.upload.dir);
  return path.join(...parts);
}

/* 本地文件全路径 */
function localFile(root, opts = {}) {
  const name = opts.name || (opts.cat === 'session' ? '记录.md' : '分类.md');
  return path.join(localDir(root, opts), safeName(name));
}

/* 确保目录存在（写之前调） */
function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/* ---------- IMA：标题即路径 ---------- */

/* IMA 笔记标题：<联系人>·<分类>·<周期键>  （会话数据）
 *              <联系人>·<分类>·<序号>      （人格配置 / 记忆）
 * 用 · 分隔，视觉上像面包屑，同时保持可按前缀匹配。
 */
function imaTitle({ contact, cat, gran, date, seq, suffix } = {}) {
  const c = safeName(contact);
  const catName = (CAT[cat] || CAT.session).ima;
  const parts = [c, catName];
  if (cat === 'session') parts.push(bucketKey(gran, date));
  else if (seq != null) parts.push(String(seq));
  const t = parts.join('·');
  return suffix ? `${t}·${suffix}` : t;
}

/* 从标题反解出分类与联系人（读旧数据时用；解不出就返回 null，按旧逻辑处理） */
function parseImaTitle(title) {
  const t = String(title || '');
  const m = t.match(/^(.+?)·(人格配置|记忆|会话数据)(?:·(.+))?$/);
  if (!m) return null;
  const cat = Object.keys(CAT).find(k => CAT[k].ima === m[2]) || 'session';
  return { contact: m[1], cat, rest: m[3] || '' };
}

/* ---------- 展示用：把一棵本地目录树读成节点（给 HTML / tree 命令） ---------- */
function walk(root, maxDepth = 6) {
  const out = [];
  const base = root;
  (function rec(dir, depth) {
    if (depth > maxDepth) return;
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    entries.sort((a, b) => (a.isDirectory() === b.isDirectory()
      ? a.name.localeCompare(b.name, 'zh')
      : (a.isDirectory() ? -1 : 1)));
    for (const e of entries) {
      const abs = path.join(dir, e.name);
      const rel = path.relative(base, abs).split(path.sep).join('/');
      let size = 0;
      if (e.isFile()) { try { size = fs.statSync(abs).size; } catch { /* ignore */ } }
      out.push({ name: e.name, rel, dir: e.isDirectory(), size, depth });
      if (e.isDirectory()) rec(abs, depth + 1);
    }
  })(root, 0);
  return out;
}

module.exports = {
  CAT, DEFAULT_CONTACT, RECYCLE,
  /* 新架构根：<知识库>/shen-lingo/<联系人>，两端共用 */
  ARCH_ROOT: ['shen-lingo'],
  archPath({ kb = '知识库 A', contact, cat, gran, date, recycled } = {}) {
    const parts = [kb, ...this.ARCH_ROOT];
    if (recycled) parts.push(CAT.recycle.dir);
    if (contact) parts.push(contact);
    if (cat) parts.push((CAT[cat] || CAT.session).dir);
    if (cat === 'session' && date) parts.push(...bucketParts(gran, date));
    return parts;
  },
  bucketParts, bucketKey, isoWeek, safeName,
  localDir, localFile, ensureDir,
  imaTitle, parseImaTitle,
  walk,
};
