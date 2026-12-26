// 一次性使用日志：只在用户主动打开时记录「本次」会话，关掉即清空，不落盘、不跨次。
//
// 为什么不做长期日志：这是一个给人看圣诞场景的桌面小程序，没有后台、没有服务器，
// 长期记录只会变成隐私负担。这里要解决的具体问题是——用户说「刚才那个手势没反应」时，
// 我们没有任何现场可查。所以做成：打开 → 本次全程记录 → 一键导出 txt → 关掉即清空。
//
// 记录范围：手势识别结果、音乐指令与结果、形态切换、照片/视频导入、异常。
// 不记录：摄像头画面、照片内容、文件路径、音乐文件名（只记首数与序号）。
//
// 内存上限：条数与字符数双限，超出丢弃最旧的，避免长时间挂着把标签页拖死。

import {t} from './i18n.js';
const MAX_ENTRIES = 3000;
const MAX_CHARS = 800_000;

// 开关状态故意不持久化：每次打开都是「新的一份」，刷新/重开一定是关闭状态。
// 不然用户上次忘了关，下次一启动就在后台记录，虽然不落盘也会让人不安。
let enabled = false;
let lines = [];
let chars = 0;
let dropped = 0;
let startedAt = 0;
let changeCb = null;
let notifyTimer = 0;

// 界面上的「已记录 N 条」要跟着条数走，否则开关上写着 2 条、实际已经 12 条，看着像没记上。
// 记录本身可能连续发生，所以节流 250ms 合并一次通知。
export function onUsageLogChange(fn) {
  changeCb = typeof fn === 'function' ? fn : null;
  notify();
}

function notify() {
  if (!changeCb || notifyTimer) return;
  notifyTimer = setTimeout(() => { notifyTimer = 0; if (changeCb) changeCb(); }, 250);
}

export function isUsageLogEnabled() {
  return enabled;
}

export function setUsageLogEnabled(on) {
  const next = !!on;
  if (next === enabled) return enabled;
  enabled = next;
  if (enabled) {
    lines = [];
    chars = 0;
    dropped = 0;
    startedAt = Date.now();
    logLine('日志', '开始记录本次使用（关掉开关或关闭页面即清空，不长期保存）');
  } else {
    lines = [];
    chars = 0;
    dropped = 0;
    startedAt = 0;
  }
  notify();
  return enabled;
}

function stamp(ms) {
  const d = new Date(ms);
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
}

export function logLine(tag, msg) {
  if (!enabled) return;
  if (!startedAt) startedAt = Date.now();
  const now = Date.now();
  const rel = ((now - startedAt) / 1000).toFixed(1);
  const line = `[${stamp(now)} +${rel}s] ${tag} ${msg}`;
  lines.push(line);
  chars += line.length + 1;
  while (lines.length > MAX_ENTRIES || (chars > MAX_CHARS && lines.length > 1)) {
    const old = lines.shift();
    chars -= old.length + 1;
    dropped++;
  }
  notify();
}

export function usageLogInfo() {
  return { enabled, count: lines.length, dropped, startedAt };
}

function describeEnv() {
  const nav = typeof navigator === 'object' ? navigator : {};
  const scr = typeof screen === 'object' ? screen : {};
  const parts = [
    `时间：${new Date().toLocaleString()}`,
    `页面：${location.href}`,
    `浏览器：${nav.userAgent || '未知'}`,
    `屏幕：${scr.width || '?'}×${scr.height || '?'} @${window.devicePixelRatio || 1}x · 窗口 ${innerWidth}×${innerHeight}`,
    `语言：${nav.language || '?'}`,
    `记录上限：${MAX_ENTRIES} 条 / ${Math.round(MAX_CHARS / 1000)}k 字符`,
  ];
  return parts.join('\n');
}

export function usageLogText() {
  const head = [
    t('usageLogHeader') || '拾光圣诞 · 本次使用日志',
    t('usageLogHeaderNote') || '',
    '—'.repeat(46),
    describeEnv(),
    `本次记录：${lines.length} 条${dropped ? `（超出上限已丢弃 ${dropped} 条较早记录）` : ''}`,
    '—'.repeat(46),
    '',
  ];
  return head.join('\n') + (lines.length ? lines.join('\n') : (t('usageLogNoEvents') || '')) + '\n';
}

export function downloadUsageLog() {
  const stampName = (() => {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
  })();
  logLine('日志', '导出日志');
  const text = usageLogText();
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = t('usageLogFilename',{stamp:stampName}) || `拾光圣诞使用日志_${stampName}.txt`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return text.length;
}
