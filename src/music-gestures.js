// 音乐手势接口（预留）。
// 现在还不绑定任何手势：用户录好新手势后，把识别出的手势名绑定到下面的动作即可。
// 绑定方式二选一：
//   1）页面控制台：window.__music.registerGesture('手势名', 'toggle')
//   2）代码里：registerMusicGesture('手势名', MUSIC_ACTIONS.TOGGLE)
// 手势帧解析时优先读 detail.musicGesture（采集器可直接给专用字段），
// 再依次读 detail.gesture / detail.action，命中映射即执行对应动作。

import {t} from './i18n.js';

export const MUSIC_ACTIONS = Object.freeze({
  PLAY: 'play',
  PAUSE: 'pause',
  STOP: 'stop',
  TOGGLE: 'toggle',
  NEXT: 'next',
  PREV: 'prev',
  MODE: 'mode',
});

const MUSIC_ACTION_FALLBACK = {
  play: '开始播放',
  pause: '暂停',
  stop: '停止播放',
  toggle: '播放 / 暂停',
  next: '下一首',
  prev: '上一首',
  mode: '切换播放模式',
};
export const MUSIC_ACTION_LABELS = Object.freeze(Object.defineProperties({},
  Object.fromEntries(Object.entries(MUSIC_ACTION_FALLBACK).map(([key, fallback]) => [key, {
    enumerable: true,
    get: () => t('musicActionLabels.' + key) || fallback,
  }]))));

// 默认绑定（由右手「时序手势」触发，都是两下敲击，不与任何形态手势冲突）：
//   拇指敲食指两下   → 播放 / 暂停（开关键：没在播就开始，正在播就停）
//   拇指敲中指两下   → 上一曲
//   拇指敲无名指两下 → 下一曲
//   拇指敲小指两下   → 切换播放模式（顺序 / 随机 / 单曲循环）
// 键名与 src/tap-gestures.js 的 TAP_KEYS 一致。
//
// 2026-12-12 调整：整条链顺延一位——「敲四指」因为手型和握拳几乎一样、经常互相撞车，
// 已整体停用（tap-gestures.js 里注释掉），它原来的「播放/暂停」挪到最好敲的食指位。
// 暂停不再单独占一根手指：食指就是开关，正在播放时敲一下就是暂停，
// 再单独绑一个「暂停」会和食指完全重复（用户指出过），所以小指留给「切换播放模式」。
// 2026-12-12 调整 2：中指/无名指原本被写成「中指=下一曲、无名指=上一曲」，与最初的设计
// （录制样本的文件名就是 `拇指敲中指两下-上一曲`）相反，用户反馈后改回：
// 中指 → 上一曲，无名指 → 下一曲。顺手把顺序排成「食/中/无名/小 = 开关、上一首、下一首、模式」。
export const musicGestureBindings = {
  'tap:index': MUSIC_ACTIONS.TOGGLE,
  'tap:middle': MUSIC_ACTIONS.PREV,
  'tap:ring': MUSIC_ACTIONS.NEXT,
  'tap:pinky': MUSIC_ACTIONS.MODE,
  // 'knock:four': MUSIC_ACTIONS.TOGGLE,   // 已停用：与握拳撞车，见 tap-gestures.js 说明
};

// 开关状态不再自己存：由 settings-store.js 统一写进 user-settings.json，
// 页面启动时读出来后用 setMusicGesturesEnabled() 设进来（见 christmas.js）。
// 这里只保留内存状态，避免「localStorage 和 JSON 各记一份、互相盖回去」。
let gesturesEnabled = true;

export function setMusicGesturesEnabled(enabled) {
  gesturesEnabled = !!enabled;
  return gesturesEnabled;
}

export function areMusicGesturesEnabled() {
  return gesturesEnabled;
}

export function registerMusicGesture(gesture, action) {
  if (typeof gesture !== 'string' || !gesture.trim()) return false;
  if (!Object.values(MUSIC_ACTIONS).includes(action)) return false;
  musicGestureBindings[gesture.trim()] = action;
  return true;
}

export function unregisterMusicGesture(gesture) {
  delete musicGestureBindings[gesture];
}

export function listMusicGestures() {
  return { ...musicGestureBindings };
}

export function resolveMusicAction(detail) {
  if (!gesturesEnabled || !detail) return null;
  for (const key of [detail.musicGesture, detail.gesture, detail.action]) {
    if (key && musicGestureBindings[key]) return musicGestureBindings[key];
  }
  return null;
}
