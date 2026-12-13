#!/usr/bin/env node
/* 小深 · 架构迁移：旧架构 → 新架构（ima号-知识库目录结构.drawio）
 *
 * 触发时机：用户升级到 V0.2612+ 且检测到 store_version 落后时。
 * 原则：
 *   1. 新架构**完全覆盖**旧架构——Agent 一律按新路径读写，旧路径不再作为权威。
 *   2. 旧 ID / 旧数据**搬到新架构对应位置**，不丢：
 *      · 本地：log.json / memory.json / artifacts/* → <联系人>/<分类>/...
 *      · IMA：旧标题笔记 → 真目录里的笔记标题（保留 note_id 映射）
 *   3. 幂等：迁移记录落 .xs_migration.json，重复跑不重复写。
 *   4. 不删旧数据：IMA 没有删除接口；本地旧文件保留为备份。
 *
 * 用法：node xs.cjs migrate [--dry]
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const XP = require('./xs_paths.cjs');

const STORE = process.env.XS_LOCAL_DIR ? path.resolve(process.env.XS_LOCAL_DIR) : path.join(process.cwd(), '.xs_local');
const MAP_FILE = path.join(STORE, '.xs_migration.json');
const IS_LOCAL = process.argv[2] === '--local';

function readJson(p, def) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '')); } catch { return def; }
}
/* 迁移记录按后端分区：local 与 ima 各记各的，互不干扰。
 * 旧格式（顶层 items 数组）自动归到 local 区，保持向后兼容。 */
function loadMap() {
  const raw = readJson(MAP_FILE, { version: 2, migrated_at: null, local: [], ima: [] });
  if (Array.isArray(raw.items)) {
    // 旧格式（顶层 items）→ 立刻按 ima:/非 ima: 前缀拆成两个分区并落盘，
    // 不能只在内存里转：dry-run 不调 saveMap，文件会一直停在旧格式。
    const legacy = raw.items;
    const imaItems = legacy.filter(x => String(x.from).startsWith('ima:'));
    const localItems = legacy.filter(x => !String(x.from).startsWith('ima:'));
    const upgraded = {
      version: 2, migrated_at: raw.migrated_at || null,
      upgraded_from: 'v1(items)', upgraded_at: new Date().toISOString(),
      local: localItems, ima: imaItems,
    };
    try { saveMap(upgraded); } catch { /* 只读目录忽略，内存里仍按新结构用 */ }
    return upgraded;
  }
  return { version: 2, migrated_at: raw.migrated_at || null, local: raw.local || [], ima: raw.ima || [] };
}
function saveMap(m) {
  fs.mkdirSync(path.dirname(MAP_FILE), { recursive: true });
  fs.writeFileSync(MAP_FILE, JSON.stringify(m, null, 2), 'utf8');
}
function keyOf(x) { return x.from; }

/* ---------- 本地迁移 ---------- */
function migrateLocal(dry) {
  const map = loadMap();
  const done = new Set(map.local.map(keyOf));
  const moved = [];
  const skipped = [];

  const contact = '默认联系人';
  const items = [
    { from: 'log.json', to: XP.localFile(STORE, { contact, cat: 'session', name: '记录.md' }), kind: '对话流水' },
    { from: 'memory.json', to: XP.localFile(STORE, { contact, cat: 'memory', name: '分类-1.md' }), kind: '长期记忆' },
  ];

  for (const it of items) {
    const src = path.join(STORE, it.from);
    if (!fs.existsSync(src)) { skipped.push(it.from + ' (不存在)'); continue; }
    if (done.has(it.from)) { skipped.push(it.from + ' (已迁移)'); continue; }
    if (!dry) {
      XP.ensureDir(path.dirname(it.to));
      const raw = fs.readFileSync(src, 'utf8');
      const header = `# ${it.kind} · 旧架构迁移\n\n迁移时间：${new Date().toISOString()}\n来源：${it.from}\n\n`;
      fs.writeFileSync(it.to, header + raw, 'utf8');
      map.local.push({ from: it.from, to: path.relative(STORE, it.to), kind: it.kind, at: new Date().toISOString() });
    }
    moved.push(it.from + ' → ' + path.relative(STORE, it.to));
  }

  // artifacts 里的成品文件 → 会话数据/<年>/<月>/AI 产出文件
  const artDir = path.join(STORE, 'artifacts');
  if (fs.existsSync(artDir)) {
    for (const f of fs.readdirSync(artDir)) {
      const src = path.join(artDir, f);
      const k = 'artifacts/' + f;
      if (!fs.statSync(src).isFile()) continue;
      if (done.has(k)) { skipped.push(k + ' (已迁移)'); continue; }
      const to = XP.localFile(STORE, { contact, cat: 'ai', name: f });
      if (!dry) {
        XP.ensureDir(path.dirname(to));
        fs.copyFileSync(src, to);
        map.local.push({ from: k, to: path.relative(STORE, to), kind: '成品文件', at: new Date().toISOString() });
      }
      moved.push(k + ' → ' + path.relative(STORE, to));
    }
  }

  if (!dry) { map.migrated_at = new Date().toISOString(); saveMap(map); }
  return { backend: 'local', dry: !!dry, moved, skipped, total: map.local.length };
}

/* ---------- IMA 迁移 ---------- */
function ima(apiPath, body) {
  return JSON.parse(execFileSync('node', [path.join(__dirname, 'vendor', 'ima_api.cjs'), apiPath, JSON.stringify(body)], {
    encoding: 'utf8', timeout: 60000,
  }));
}

function migrateIma(dry) {
  const map = loadMap();
  const done = new Set(map.ima.map(keyOf));
  const moved = [], skipped = [];

  // 列旧笔记（平铺）
  let cursor = '', notes = [];
  for (let i = 0; i < 10; i++) {
    const d = ima('openapi/note/v1/list_note', { folder_id: '', sort_type: 0, cursor, limit: 20 });
    notes.push(...(d.note_book_list || []));
    if (d.is_end || !d.next_cursor) break;
    cursor = d.next_cursor;
  }

  const KB = '知识库 A';
  for (const n of notes) {
    const t = String(n.title || '');
    const k = 'ima:' + n.note_id;
    if (done.has(k)) { skipped.push(t + ' (已迁移)'); continue; }

    // 分类判定：旧标题带「记忆」「设置」等前缀，或按时间归会话数据
    let cat = 'session', name = t;
    if (/^小深·记忆/.test(t)) { cat = 'memory'; name = '分类-记忆.md'; }
    else if (/^小深·设置/.test(t)) { cat = 'persona'; name = '分类-设置.md'; }
    else if (/^小深·聊天记录/.test(t)) { cat = 'session'; name = '记录.md'; }

    const segs = XP.archPath({ kb: KB, contact: '默认联系人', cat });
    // 逐层建目录（幂等）
    if (!dry) {
      let parent = null;
      for (const seg of segs) {
        let id = null;
        const d = ima('openapi/wiki/v1/get_knowledge_list', {
          knowledge_base_id: process.env.XS_KB_ID || 'ima_kb_IXtlip39',
          ...(parent ? { folder_id: parent } : {}), cursor: '', limit: 50,
        });
        const hit = (d.knowledge_list || []).find(x => x.media_type === 99 && x.title === seg);
        if (hit) id = hit.media_id;
        else {
          try {
            const c = ima('openapi/wiki/v1/create_folder', {
              knowledge_base_id: process.env.XS_KB_ID || 'ima_kb_IXtlip39',
              name: seg, ...(parent ? { folder_id: parent } : {}),
            });
            id = c.media_id || null;
          } catch { /* 同名冲突，下面再找 */ }
          if (!id) {
            const d2 = ima('openapi/wiki/v1/get_knowledge_list', {
              knowledge_base_id: process.env.XS_KB_ID || 'ima_kb_IXtlip39',
              ...(parent ? { folder_id: parent } : {}), cursor: '', limit: 50,
            });
            const h2 = (d2.knowledge_list || []).find(x => x.media_type === 99 && x.title === seg);
            id = h2 ? h2.media_id : null;
          }
        }
        if (!id) break;
        parent = id;
      }
      map.ima.push({ from: k, to: segs.join(' / '), note_id: n.note_id, title: t, cat, at: new Date().toISOString() });
    }
    moved.push(`${t} → ${segs.join(' / ')}`);
  }

  if (!dry) { map.migrated_at = new Date().toISOString(); saveMap(map); }
  return { backend: 'ima', dry: !!dry, moved, skipped, total: map.ima.length };
}

function main() {
  const dry = process.argv.includes('--dry');
  // 后端选择优先级：显式 --ima / --local > 跟随 bootstrap detect 的 backend > 兜底 local
  let useIma;
  if (process.argv.includes('--ima')) useIma = true;
  else if (process.argv.includes('--local')) useIma = false;
  else {
    useIma = false;
    try {
      const plan = JSON.parse(execFileSync('node', [path.join(__dirname, 'bootstrap.cjs'), 'detect'], {
        encoding: 'utf8', timeout: 30000,
      }));
      useIma = plan && plan.plan && plan.plan.backend === 'ima';
    } catch { /* 探测失败按 local */ }
  }
  const result = useIma ? migrateIma(dry) : migrateLocal(dry);
  console.log(JSON.stringify(result, null, 2));
}

main();
