// 统一的设置存储：所有「会记住」的东西都写进程序目录里的 user-settings.json。
//
// 以前设置散落在 localStorage 里，好处是简单，坏处是：
//   · 看不见、改不了、备份不了（想手动改个文字得开控制台）；
//   · 清缓存就全丢；
//   · 换了打开方式（换端口、换目录）就变回默认。
// 现在改成「一个 JSON 文件」：本地服务提供 GET/POST /settings，
// 文件就在程序目录下（和 custom-config.json 并排），用记事本就能改。
//
// 用 file:// 或纯静态托管打开（没有本地服务）时，自动退回 localStorage，
// 保证同一份代码在开发预览、U 盘直接双击等场景下也不崩。

import { DEFAULT_LOVE_TEXT, LEGACY_LOVE_TEXT } from './lighting-settings.js';

const ENDPOINT = '/settings';
const FALLBACK_KEY = 'christmas-settings-fallback';
// 老版本散落在 localStorage 的键，只在「JSON 里还没有这一项」时迁移一次。
const LEGACY_KEYS = {
  lighting: 'christmas-lighting-v1',
  hudVisible: 'christmas-gesture-hud-visible',
  musicGestures: 'christmas-music-gesture-enabled',
};

let data = null;
let backend = 'local';     // 'json'（本地服务）或 'local'（localStorage 回退）
let saveTimer = 0;
let migrated = false;

function readLegacy() {
  const ui = {};
  let lighting = null;
  try {
    const hud = localStorage.getItem(LEGACY_KEYS.hudVisible);
    if (hud !== null) ui.hudVisible = hud === '1';
    const gesture = localStorage.getItem(LEGACY_KEYS.musicGestures);
    if (gesture !== null) ui.musicGesturesEnabled = gesture === '1';
    lighting = JSON.parse(localStorage.getItem(LEGACY_KEYS.lighting) || 'null');
  } catch {}
  return { lighting, ui };
}

function normalize(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const out = { ...source };
  out.version = 2;
  out.lighting = source.lighting && typeof source.lighting === 'object' ? { ...source.lighting } : {};
  out.ui = source.ui && typeof source.ui === 'object' ? { ...source.ui } : {};
  out.extra = source.extra && typeof source.extra === 'object' ? { ...source.extra } : {};
  return out;
}

// 页面启动时调用一次：把 JSON 读进来，并把老版本 localStorage 里的配置搬过去。
export async function loadSettings() {
  let remote = null;
  try {
    const response = await fetch(ENDPOINT, { cache: 'no-store' });
    if (response.ok) {
      const parsed = await response.json();
      if (parsed && typeof parsed === 'object') {
        remote = parsed;
        backend = 'json';
      }
    }
  } catch {}
  if (!remote) {
    backend = 'local';
    let cached = null;
    try { cached = JSON.parse(localStorage.getItem(FALLBACK_KEY) || 'null'); } catch {}
    remote = cached && typeof cached === 'object' ? cached : {};
  }
  data = normalize(remote);

  const legacy = readLegacy();
  if (!data.lighting || Object.keys(data.lighting).length === 0) {
    if (legacy.lighting) {
      data.lighting = { ...legacy.lighting };
      // 老版本把「我爱你」当默认值存进了本地配置。搬进 JSON 时顺手换成新默认，
      // 否则升级后看到的还是那句旧默认（JSON 一旦写下来，就不会再被默认值覆盖了）。
      if (data.lighting.loveText === LEGACY_LOVE_TEXT) data.lighting.loveText = DEFAULT_LOVE_TEXT;
      migrated = true;
    }
  }
  if (typeof data.ui.hudVisible !== 'boolean' && typeof legacy.ui.hudVisible === 'boolean') {
    data.ui.hudVisible = legacy.ui.hudVisible; migrated = true;
  }
  if (typeof data.ui.musicGesturesEnabled !== 'boolean' && typeof legacy.ui.musicGesturesEnabled === 'boolean') {
    data.ui.musicGesturesEnabled = legacy.ui.musicGesturesEnabled; migrated = true;
  }
  if (migrated) scheduleSave();
  return data;
}

export function settingsBackend() {
  return backend;
}

export function getLighting() {
  return data?.lighting ?? null;
}

export function getUi() {
  return data?.ui ?? {};
}

// 杂项设置（音乐内置曲目删除记录等）。单独一个袋子，避免和外观设置混在一起。
export function getExtra() {
  return data?.extra ?? {};
}

export function uiValue(name, fallback) {
  const value = data?.ui?.[name];
  return value === undefined ? fallback : value;
}

// 局部更新并安排一次落盘（350ms 内的连续改动合并成一次写文件）。
export function patchSettings(patch) {
  if (!data) data = normalize({});
  if (patch.lighting) data.lighting = { ...data.lighting, ...patch.lighting };
  if (patch.ui) data.ui = { ...data.ui, ...patch.ui };
  if (patch.extra) data.extra = { ...(data.extra || {}), ...patch.extra };
  scheduleSave();
  return data;
}

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { saveTimer = 0; flushSettings(); }, 350);
}

export function flushSettings() {
  if (!data) return Promise.resolve();
  clearTimeout(saveTimer);
  saveTimer = 0;
  data.updatedAt = new Date().toISOString();
  const body = JSON.stringify(data, null, 1);
  try { localStorage.setItem(FALLBACK_KEY, body); } catch {}
  if (backend !== 'json') return Promise.resolve();
  return fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
  }).catch(() => {});
}

// 关页面时把还没写完的设置补一次：sendBeacon 不阻塞卸载。
if (typeof addEventListener === 'function') {
  addEventListener('pagehide', () => {
    if (!data) return;
    clearTimeout(saveTimer);
    saveTimer = 0;
    data.updatedAt = new Date().toISOString();
    const body = JSON.stringify(data, null, 1);
    try { localStorage.setItem(FALLBACK_KEY, body); } catch {}
    if (backend === 'json' && navigator.sendBeacon) {
      try { navigator.sendBeacon(ENDPOINT, new Blob([body], { type: 'application/json' })); } catch {}
    }
  });
}
