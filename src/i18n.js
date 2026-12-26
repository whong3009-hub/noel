// 多语言支持（26 种语言）：界面文案、按钮、提示、标题、占位符、错误信息统一由语言包提供。
// 内部手势标识（如 '左手' / '右手' / 'Fist'）保持稳定，只在渲染到界面时做本地化映射。
import L1 from './i18n/locales-1.js';
import L2 from './i18n/locales-2.js';
import L3 from './i18n/locales-3.js';
import L4 from './i18n/locales-4.js';
import L5 from './i18n/locales-5.js';
import L6 from './i18n/locales-6.js';

export const LANGUAGES = Object.freeze([
  { code: 'zh', name: '简体中文', native: '简体中文' },
  { code: 'en', name: '英语', native: 'English' },
  { code: 'fr', name: '法语', native: 'Français' },
  { code: 'de', name: '德语', native: 'Deutsch' },
  { code: 'ja', name: '日语', native: '日本語' },
  { code: 'ru', name: '俄语', native: 'Русский' },
  { code: 'es', name: '西班牙语', native: 'Español' },
  { code: 'pt', name: '葡萄牙语', native: 'Português' },
  { code: 'it', name: '意大利语', native: 'Italiano' },
  { code: 'ko', name: '韩语', native: '한국어' },
  { code: 'ar', name: '阿拉伯语', native: 'العربية' },
  { code: 'hi', name: '印地语', native: 'हिन्दी' },
  { code: 'nl', name: '荷兰语', native: 'Nederlands' },
  { code: 'pl', name: '波兰语', native: 'Polski' },
  { code: 'tr', name: '土耳其语', native: 'Türkçe' },
  { code: 'vi', name: '越南语', native: 'Tiếng Việt' },
  { code: 'th', name: '泰语', native: 'ไทย' },
  { code: 'id', name: '印尼语', native: 'Bahasa Indonesia' },
  { code: 'sv', name: '瑞典语', native: 'Svenska' },
  { code: 'da', name: '丹麦语', native: 'Dansk' },
  { code: 'no', name: '挪威语', native: 'Norsk' },
  { code: 'fi', name: '芬兰语', native: 'Suomi' },
  { code: 'cs', name: '捷克语', native: 'Čeština' },
  { code: 'el', name: '希腊语', native: 'Ελληνικά' },
  { code: 'uk', name: '乌克兰语', native: 'Українська' },
  { code: 'ro', name: '罗马尼亚语', native: 'Română' },
]);

export const LOCALES = Object.freeze({ ...L1, ...L2, ...L3, ...L4, ...L5, ...L6 });
const FALLBACK = 'en';
const STORAGE_KEY = 'christmas-language';
const listeners = new Set();
let current = 'zh';
let loaded = false;

function lookup(locale, path) {
  let value = locale;
  for (const part of String(path).split('.')) {
    if (value == null || typeof value !== 'object' || !Object.hasOwn(value, part)) return undefined;
    value = value[part];
  }
  return value;
}

export function t(path, vars = null) {
  let value = lookup(LOCALES[current], path);
  if (value === undefined) value = lookup(LOCALES[FALLBACK], path);
  if (value === undefined) value = lookup(LOCALES.zh, path);
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') return value;
  if (!vars) return value;
  return value.replace(/\{(\w+)\}/g, (_, name) => (vars[name] === undefined ? `{${name}}` : String(vars[name])));
}

export function getLanguage() {
  return current;
}

export function detectLanguage() {
  const candidates = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language]).filter(Boolean);
  for (const raw of candidates) {
    const tag = String(raw).toLowerCase().replace('_', '-');
    if (LOCALES[tag]) return tag;
    const base = tag.split('-')[0];
    if (LOCALES[base]) return base;
    // 繁体中文统一使用简体中文界面文案，避免缺少繁体语言包时出现英文。
    if (base === 'zh') return 'zh';
  }
  return 'en';
}

function fillLanguageSelect() {
  if (typeof document === 'undefined') return;
  const select = document.getElementById('language-select');
  if (!select) return;
  if (!select.options.length) {
    for (const lang of LANGUAGES) {
      const option = document.createElement('option');
      option.value = lang.code;
      option.textContent = lang.native;
      option.lang = lang.code;
      select.append(option);
    }
  }
  select.value = current;
}

function applyDom() {
  if (typeof document === 'undefined') return;
  const $ = sel => document.querySelectorAll(sel);
  const title = t('appTitle');
  if (typeof title === 'string' && title) document.title = title;
  for (const el of $('[data-i18n]')) {
    const text = t(el.dataset.i18n);
    if (typeof text === 'string') el.textContent = text;
  }
  for (const el of $('[data-i18n-html]')) {
    const text = t(el.dataset.i18nHtml);
    if (typeof text === 'string') el.innerHTML = text;
  }
  for (const el of $('[data-i18n-placeholder]')) {
    const raw = t(el.dataset.i18nPlaceholder);
    if (typeof raw === 'string') {
      el.placeholder = raw.replace(/\{default\}/g, t('defaultLoveText'));
    }
  }
  for (const el of $('[data-i18n-title]')) {
    const text = t(el.dataset.i18nTitle);
    if (typeof text === 'string') el.title = text;
  }
  for (const el of $('[data-i18n-aria]')) {
    const text = t(el.dataset.i18nAria);
    if (typeof text === 'string') el.setAttribute('aria-label', text);
  }
  for (const el of $('[data-i18n-alt]')) {
    const text = t(el.dataset.i18nAlt);
    if (typeof text === 'string') el.alt = text;
  }
  for (const el of $('[data-i18n-value]')) {
    const text = t(el.dataset.i18nValue);
    if (typeof text === 'string') el.value = text;
  }
  // 下拉选项按顺序套用语言包里的数组（如树体颜色、灯带颜色、绿色程度）。
  for (const el of $('[data-i18n-options]')) {
    const list = t(el.dataset.i18nOptions);
    if (!Array.isArray(list)) continue;
    [...el.options].forEach((option, index) => {
      if (typeof list[index] === 'string') option.textContent = list[index];
    });
  }
  // 手势指南：语言包里的 guide 是成对的 [标题, 说明]。
  for (const el of $('[data-i18n-guide]')) {
    const list = t('guide');
    if (!Array.isArray(list)) continue;
    const nodes = [];
    for (const pair of list) {
      if (!Array.isArray(pair)) continue;
      const dt = document.createElement('dt');
      dt.textContent = pair[0] ?? '';
      const dd = document.createElement('dd');
      dd.textContent = pair[1] ?? '';
      nodes.push(dt, dd);
    }
    el.replaceChildren(...nodes);
  }
  // 列表条目：容器内带 data-i18n-item 的子元素按顺序对应语言包数组。
  for (const el of $('[data-i18n-items]')) {
    const list = t(el.dataset.i18nItems);
    if (!Array.isArray(list)) continue;
    [...el.querySelectorAll('[data-i18n-item]')].forEach((item, index) => {
      if (typeof list[index] === 'string') item.textContent = list[index];
    });
  }
  // 语言名在语言选择器里始终用各自的母语写法（不随切换变化）。
  for (const el of $('[data-i18n-native]')) {
    const lang = LANGUAGES.find(item => item.code === el.dataset.i18nNative);
    if (lang) el.textContent = lang.native;
  }
  fillLanguageSelect();
  const dir = current === 'ar' || current === 'he' || current === 'fa' || current === 'ur' ? 'rtl' : 'ltr';
  document.documentElement.lang = current === 'zh' ? 'zh-CN' : current;
  document.documentElement.dir = dir;
}

let domBound = false;
function bindDom() {
  if (domBound || typeof document === 'undefined') return;
  domBound = true;
  const select = document.getElementById('language-select');
  if (select) {
    select.addEventListener('change', () => setLanguage(select.value));
  }
}

export function setLanguage(code, { persist = true } = {}) {
  if (!Object.hasOwn(LOCALES, code)) return false;
  current = code;
  try { localStorage.setItem(STORAGE_KEY, code); } catch {}
  if (persist && typeof window !== 'undefined' && window.__settingsPatchLanguage) {
    window.__settingsPatchLanguage(code);
  }
  bindDom();
  applyDom();
  for (const fn of listeners) {
    try { fn(code); } catch (error) { console.warn('i18n listener error', error); }
  }
  return true;
}

export function onLanguageChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// 启动时由 christmas.js 调用：已保存的语言优先，否则按浏览器语言自动选择（海外用户直接得到对应语言）。
export function initLanguage(savedCode = null) {
  let stored = savedCode;
  if (!stored) {
    try { stored = localStorage.getItem(STORAGE_KEY); } catch {}
  }
  const code = stored && Object.hasOwn(LOCALES, stored) ? stored : detectLanguage();
  loaded = true;
  setLanguage(code, { persist: !savedCode });
  return code;
}

export function isLanguageLoaded() {
  return loaded;
}

// 动态生成的界面文字在语言切换后由调用方重新渲染，再调用这里刷新静态节点。
export function refreshTranslations() {
  applyDom();
}
