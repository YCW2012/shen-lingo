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
// 作用域与会话号：本地后端的目录树按 <联系人>/会话数据/… 分层，需要这两个值
if (cfg.scope) env.XS_SCOPE = cfg.scope;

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
    // 向后兼容：加键（如 theme）后位数变长，旧编码会短一截。
    // 短于 ORDER 的部分按默认值补齐并如实回报，不直接判失败——旧对话里存着的编码不能一夜作废。
    if (digits.length > ORDER.length) {
      fail('X3 编码最多 ' + ORDER.length + ' 位数字（对应 ' + ORDER.join(' / ') + '），实际 ' + digits.length + ' 位');
    }
    const padded = [];
    for (let i = 0; i < ORDER.length; i++) {
      const k = ORDER[i];
      const opts = S.KEYS[k];
      if (i >= digits.length) {
        // 缺位：用默认值，不猜用户意图
        changes[k] = S.DEFAULTS[k];
        padded.push(k + '=' + S.DEFAULTS[k]);
        continue;
      }
      const idx = Number(digits[i]);
      if (!Number.isInteger(idx) || idx < 0 || idx >= opts.length) {
        fail(k + ' 的第 ' + digits[i] + ' 个取值不存在（该键有 ' + opts.length + ' 个：' + opts.join(' / ') + '）');
      }
      changes[k] = opts[idx];
    }
    if (padded.length) changes.__padded = padded;
  } else {
    fail('编码必须以 X3（最短）或 XS2 / XS1 开头，收到：' + ver);
  }
  try {
    // __padded 只是回执用的内部字段，绝不能落进配置文件
    const paddedInfo = changes.__padded;
    delete changes.__padded;
    const before = S.publicCfg(S.loadCfg(S.CONFIG_PATH));
    const data = S.applyCfg(S.loadCfg(S.CONFIG_PATH), changes);
    S.saveCfg(S.CONFIG_PATH, data);
    const cfg = S.publicCfg(data);

    /* backend 一改，历史数据原本只在旧后端：必须整份搬过去，否则「以前的对话」在新后端读不到。
       迁移失败不能静默——如实回执 migrated.ok=false，但配置已经写好了（用户意图要保住）。 */
    let migrated = null;
    const scriptOf = b => (b === 'ima' ? SCRIPT_IMA : SCRIPT_LOCAL);
    const envFor = (b) => {
      const e = Object.assign({}, env);
      if (b === 'ima' && cfg.kb_id) e.XS_KB_ID = cfg.kb_id;
      return e;
    };
    if (before.backend !== cfg.backend) {
      try {
        const srcScript = scriptOf(before.backend);
        const dstScript = scriptOf(cfg.backend);
        const dumpR = spawnSync(process.execPath, [srcScript, 'dumpall'], {
          encoding: 'utf8', env: envFor(before.backend), cwd: process.cwd(), maxBuffer: 64 * 1024 * 1024,
        });
        if (dumpR.status !== 0) throw new Error('导出旧后端失败：' + String(dumpR.stderr || dumpR.stdout || '').slice(0, 200));
        const dump = JSON.parse(dumpR.stdout);
        const tmp = path.join(os.tmpdir(), 'xs-mig-' + process.pid + '-' + Date.now() + '.json');
        fs.writeFileSync(tmp, JSON.stringify({ memories: dump.memories || [], messages: dump.messages || [] }, null, 2), 'utf8');
        const loadR = spawnSync(process.execPath, [dstScript, 'loadall', tmp], {
          encoding: 'utf8', env: envFor(cfg.backend), cwd: process.cwd(), maxBuffer: 64 * 1024 * 1024,
        });
        try { fs.unlinkSync(tmp); } catch {}
        if (loadR.status !== 0) throw new Error('写入新后端失败：' + String(loadR.stderr || loadR.stdout || '').slice(0, 200));
        const ld = JSON.parse(loadR.stdout);
        migrated = {
          ok: true, from: before.backend, to: cfg.backend,
          memories: ld.memories_added != null ? ld.memories_added : (dump.memories || []).length,
          messages: ld.messages_added != null ? ld.messages_added : (dump.messages || []).length,
        };
      } catch (e) {
        migrated = { ok: false, from: before.backend, to: cfg.backend, error: String(e && e.message || e) };
      }
    }

    /* scope 不能只写进 xs.config.json：运行时读的是同目录 .xs_scope，
       不落盘就会出现「设置页显示多对话、实际还是单对话」的假生效。
       这里把配置镜像成文件，让本次及以后的读写都按新作用域走。 */
    let scopeSynced = null;
    if (changes.scope) {
      try {
        const scopeFile = path.join(HERE, '.xs_scope');
        const want = cfg.scope === 'shared' ? 'shared' : 'session';
        let old = '';
        try { old = fs.readFileSync(scopeFile, 'utf8').trim().toLowerCase(); } catch {}
        if (old !== want) fs.writeFileSync(scopeFile, want + '\n', 'utf8');
        scopeSynced = { file: scopeFile, from: old || '(缺失)', to: want, changed: old !== want };

        /* 切到 shared 只有写文件还不够：shared 的 read 只认纯月份卷，
           所有带 -sid 后缀的旧卷都会被跳过 → 用户以为历史没了。
           这里把旧会话卷并进共享卷，让「以前的对话」立刻可在 shared 下读到。
           反向（shared → session）不需要搬：session 卷本来就在，各自读各自。 */
        if (want === 'shared' && old !== 'shared') {
          try {
            const r = spawnSync(process.execPath, [SCRIPT_IMA, 'mergeshared'], {
              encoding: 'utf8', env: envFor('ima'), cwd: process.cwd(), maxBuffer: 64 * 1024 * 1024,
            });
            if (r.status === 0) {
              const m = JSON.parse(r.stdout);
              scopeSynced.merged = { memories: m.written && m.written.memories, messages: m.written && m.written.messages };
            } else {
              scopeSynced.merged = { ok: false, error: String(r.stderr || r.stdout || '').slice(0, 200) };
            }
          } catch (e) {
            scopeSynced.merged = { ok: false, error: String(e && e.message || e) };
          }
        }
      } catch (e) {
        scopeSynced = { error: String(e && e.message || e) };
      }
    }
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
    console.log(JSON.stringify({
      ok: true, applied: changes, config: cfg, baseline_synced: baselineSynced,
      ...(migrated ? { migrated } : {}),
      ...(scopeSynced ? { scope_synced: scopeSynced } : {}),
      ...(paddedInfo ? { padded_from_defaults: paddedInfo } : {}),
    }));
    process.exit(0);
  } catch (e) {
    fail('写入失败：' + (e && e.message || e));
  }
}

/* ---------- 设置跨端同步 ----------
 * node xs.cjs cfg push  —— 把本地 xs.config.json 推到 IMA 固定设置卷（不带 sid，换端可读）
 * node xs.cjs cfg pull  —— 从 IMA 拉最近一次设置，校验后原子写本地并刷新设置页基线
 * local 后端下两个命令操作 .xs_local/config.json，语义一致。
 * 设计要点：push 只推 publicCfg 的可写键；pull 只接收白名单内的键/值，
 * 不把 IMA 里可能被手改脏的内容整包覆盖本地。
 */
if (args[0] === 'cfg' || args[0] === 'config') {
  const S = require('./settings_server.cjs');
  const sub = String(args[1] || '').trim();
  const failCfg = (msg) => { console.log(JSON.stringify({ ok: false, error: msg })); process.exit(1); };
  const runStore = (storeCmd, payload) => spawnSync(process.execPath, [target, storeCmd].concat(payload ? [payload] : []), {
    encoding: 'utf8', env, cwd: process.cwd(), maxBuffer: 16 * 1024 * 1024,
  });
  const parseStore = (r) => {
    if (r.error) failCfg('存储脚本启动失败：' + String(r.error));
    if (r.status !== 0) failCfg('存储脚本报错：' + String(r.stderr || r.stdout || '').slice(0, 200));
    try { return JSON.parse(r.stdout); } catch (e) { failCfg('存储脚本返回非 JSON'); }
  };
  const syncBaseline = (cfg) => {
    let synced = false;
    try {
      const PAGE = path.resolve(HERE, '..', 'setup.html');
      let html = fs.readFileSync(PAGE, 'utf8');
      const d = new Date();
      const p2 = (n) => String(n).padStart(2, '0');
      const ts = d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
      let next = html.replace(/var LAST_SYNC = \{[^\n]*\};/, 'var LAST_SYNC = ' + JSON.stringify(cfg) + ';');
      next = next.replace(/var LAST_SYNC_AT = "[^"]*";/, 'var LAST_SYNC_AT = "' + ts + '";');
      if (next !== html) { fs.writeFileSync(PAGE, next, 'utf8'); synced = true; }
    } catch (e) { /* 页面缺失不算失败 */ }
    return synced;
  };

  if (sub === 'push') {
    const cur = S.publicCfg(S.loadCfg(S.CONFIG_PATH));
    const r = parseStore(runStore('cfgpush', JSON.stringify(cur)));
    console.log(JSON.stringify({ ok: true, action: 'push', backend, config: cur, store: r, note: '设置已写到' + (backend === 'ima' ? ' IMA 固定设置卷（换端 cfg pull 可读）' : '本地 .xs_local/config.json') }));
    process.exit(0);
  }
  if (sub === 'pull') {
    const r = parseStore(runStore('cfgpull'));
    if (r.empty || !r.config) {
      console.log(JSON.stringify({ ok: true, action: 'pull', backend, empty: true, changed: false, config: S.publicCfg(S.loadCfg(S.CONFIG_PATH)), hint: '远端无设置，本地保持不变' }));
      process.exit(0);
    }
    // 白名单过滤：只收 schema 里的可写键、且值合法，避免脏配置污染本地
    const changes = {};
    const skipped = [];
    for (const k of Object.keys(r.config)) {
      if (!Object.prototype.hasOwnProperty.call(S.KEYS, k)) { skipped.push(k); continue; }
      const v = r.config[k];
      if (typeof v !== 'string' || S.KEYS[k].indexOf(v) === -1) { skipped.push(k + '(非法值)'); continue; }
      changes[k] = v;
    }
    const before = S.publicCfg(S.loadCfg(S.CONFIG_PATH));
    const data = S.applyCfg(S.loadCfg(S.CONFIG_PATH), changes);
    S.saveCfg(S.CONFIG_PATH, data);
    const cfg = S.publicCfg(data);
    const changed = Object.keys(changes).some(k => before[k] !== cfg[k]);
    console.log(JSON.stringify({
      ok: true, action: 'pull', backend, changed, config: cfg, applied: changes,
      skipped, baseline_synced: syncBaseline(cfg),
      source: { title: r.title || r.file, note_id: r.note_id || null, modify_time: r.modify_time || null },
    }));
    process.exit(0);
  }
  failCfg('用法：node xs.cjs cfg push | cfg pull');
}

/* ---------- 全量数据迁移：node xs.cjs sync [--from ima|local] [--to ima|local] [--replace]
 *
 * 为什么要有这个命令：backend 一改，历史记忆和聊天记录原本只存在于旧后端，
 * 新后端读不到 → 看起来「换了后端旧对话就没了」。这里把旧后端的全部卷整份搬到新后端。
 *
 * 默认行为：from = 当前配置里的 backend（也就是「改之前」那个），to = 另一个。
 * 两边都支持 dumpall（导出整份）与 loadall（幂等导入），所以双向都能搬。
 * 迁移只搬数据，不动配置——配置由 apply-settings 负责，避免一个命令干两件事。
 */
if (args[0] === 'sync') {
  const failSy = (msg, extra) => {
    console.log(JSON.stringify(Object.assign({ ok: false, error: msg }, extra || {})));
    process.exit(1);
  };
  const opt = (name, dflt) => {
    const i = args.indexOf('--' + name);
    return i >= 0 && args[i + 1] ? args[i + 1] : dflt;
  };
  const cur = cfg.backend;
  const from = opt('from', cur);
  const to = opt('to', from === 'ima' ? 'local' : 'ima');
  const replace = args.includes('--replace');

  if (!['ima', 'local'].includes(from) || !['ima', 'local'].includes(to)) {
    failSy('--from / --to 只能是 ima 或 local');
  }
  if (from === to) {
    console.log(JSON.stringify({ ok: true, skipped: true, reason: '源与目标相同（' + from + '），无需迁移', from, to }));
    process.exit(0);
  }
  if (from === 'ima' && !credOk()) {
    failSy('要从 IMA 迁出但没有 IMA 凭证：设置 IMA_CLIENT_ID / IMA_API_KEY，或 ~/.config/ima/{client_id,api_key}');
  }

  const scriptOf = b => (b === 'ima' ? SCRIPT_IMA : SCRIPT_LOCAL);
  const run = (b, cmd, payload) => spawnSync(
    process.execPath,
    [scriptOf(b), cmd].concat(payload ? [payload] : []),
    { encoding: 'utf8', env, cwd: process.cwd(), maxBuffer: 64 * 1024 * 1024 }
  );
  const parse = (r, label) => {
    if (r.error) failSy(label + ' 启动失败：' + String(r.error));
    if (r.status !== 0) failSy(label + ' 报错：' + String(r.stderr || r.stdout || '').slice(0, 300));
    try { return JSON.parse(r.stdout); } catch (e) { failSy(label + ' 返回非 JSON：' + String(r.stdout || '').slice(0, 200)); }
  };

  // 1) 从源端导出整份
  const dump = parse(run(from, 'dumpall'), from + '.dumpall');
  const tmpFile = path.join(os.tmpdir(), 'xs-sync-' + process.pid + '-' + Date.now() + '.json');
  fs.writeFileSync(tmpFile, JSON.stringify({
    from, to,
    memories: dump.memories || [],
    messages: dump.messages || [],
  }, null, 2), 'utf8');

  // 2) 导入目标端
  const loadArgs = [tmpFile].concat(replace ? ['--replace'] : []);
  const loaded = parse(run(to, 'loadall', tmpFile + (replace ? ' --replace' : '')), to + '.loadall');

  // 3) 清临时文件
  try { fs.unlinkSync(tmpFile); } catch {}

  const memIn = dump.memory_count != null ? dump.memory_count : (dump.memories || []).length;
  const msgIn = dump.message_count != null ? dump.message_count : (dump.messages || []).length;
  console.log(JSON.stringify({
    ok: true,
    action: 'sync',
    from, to, replace,
    source_counts: { memories: memIn, messages: msgIn },
    source_volumes: {
      memory: (dump.memory_volumes || []).map(v => v.title),
      log: (dump.log_volumes || []).map(v => v.title),
    },
    imported: {
      memories_added: loaded.memories_added != null ? loaded.memories_added : loaded.memories_in,
      messages_added: loaded.messages_added != null ? loaded.messages_added : loaded.messages_in,
    },
    note: '数据已整份搬到 ' + to + '；配置切换请用 apply-settings，两者互不干扰。',
  }));
  process.exit(0);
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
