#!/usr/bin/env node
/* 小深通用包 · 设置项单一数据源。
 *
 * 服务端（settings_server.cjs）、命令端（xs.cjs apply-settings）、页面（setup.html）、
 * 装配端（bootstrap.cjs 的 plan / doctor）全部从这一份表生成，避免「加一个键要改五处」。
 *
 * 字段说明：
 *   key      配置键名（写入 xs.config.json 的键）
 *   type     'select'（默认，可写开关）| 'readonly'（只读展示，不可改、不进 X3、POST 拒绝）
 *   values   合法取值（仅 select 项；服务端与编码解析都按它校验）
 *   default  键缺失时使用的默认值（仅 select 项）
 *   label    页面上显示的中文名
 *   text     取值 → 中文显示文本（选项标题）
 *   desc     取值 → 中文说明（选项下方的灰色小字）
 *   sub      卡片标题后的灰色小字（可选）
 *   hint     一句话说明「改了会影响什么」，页面显示在卡片底部
 *   group    分组：storage / behavior / info（页面按组排布）
 *
 * 加一个新开关：只改本文件 + 跑 node scripts/xs.cjs sync-schema。
 * 加一个只读展示项：同样只改本文件（type: 'readonly'），它不会进 ORDER、不会进 X3、
 * 也不会被 POST 写入——加只读项不会让已有的短码失效。
 */
'use strict';

const SCHEMA = [
  {
    key: 'backend',
    values: ['ima', 'local'],
    default: 'ima',   // 与随包 xs.config.json 一致；没凭证时 bootstrap 会降级 local 并在页面标出来
    label: '存储后端',
    text: { ima: 'IMA 云端', local: '本地离线' },
    desc: { ima: '需要 IMA 凭证', local: '存 .xs_local/，免账号' },
    hint: '记忆存哪里。没有凭证时 ima 会自动降级 local。',
    group: 'storage',
  },
  {
    key: 'scope',
    values: ['session', 'shared'],
    default: 'session',
    label: '对话作用域',
    text: { session: '单对话', shared: '多对话' },
    desc: { session: '每会话各一卷', shared: '共用一卷，换端续聊' },
    hint: '多对话＝不同会话共用同一份记忆。',
    group: 'storage',
  },
  {
    key: 'vision',
    values: ['auto', 'on', 'off'],
    default: 'auto',
    label: '视觉核对',
    text: { auto: '自动', on: '开启', off: '关闭' },
    desc: { auto: '能截图就核对，否则算数值', on: '总是截图核对', off: '只看数值，不截图' },
    hint: '关掉后只读文字，不再看截图。',
    group: 'behavior',
  },
  {
    key: 'log_granularity',
    values: ['month', 'week', 'day'],
    default: 'month',
    label: '聊天笔记分卷',
    sub: '多久存一篇',
    text: { month: '一个月一篇', week: '一周一篇', day: '一天一篇' },
    desc: { month: '篇数少，好维护', week: '折中', day: '篇数多，难清理' },
    hint: '分得越细笔记越多，IMA 删不干净，建议 month。',
    group: 'behavior',
  },

  /* ---------- 只读展示项：看得见，改不了 ---------- */
  {
    key: 'artifact',
    type: 'readonly',
    label: '产物文件名',
    text: '微信.html',
    hint: '红线固定：平台预览卡按这个名字识别，不能改。',
    group: 'info',
  },
  {
    key: 'kb_folder',
    type: 'readonly',
    label: 'IMA 知识库目录',
    hint: '只有 backend=ima 时生效；填了才写进这个目录。',
    group: 'info',
  },
];

const KEYS = {};
const DEFAULTS = {};
const ORDER = [];      // 可写项，决定 X3 位序
const READONLY = [];   // 只读项，不进 X3、不写配置
for (const s of SCHEMA) {
  if (s.type === 'readonly') { READONLY.push(s.key); continue; }
  KEYS[s.key] = s.values.slice();
  DEFAULTS[s.key] = s.default;
  ORDER.push(s.key);
}

// 页面烘焙用的紧凑形式（保持单行可正则替换）
function bakedJson() {
  return JSON.stringify(SCHEMA.map((s) => ({
    k: s.key, ty: s.type || 'select', v: s.values || [], d: s.default,
    l: s.label, sub: s.sub || '', t: s.text || {}, h: s.hint || '',
    g: s.group || '', ds: s.desc || {},
  })));
}

module.exports = { SCHEMA, KEYS, DEFAULTS, ORDER, READONLY, bakedJson };
