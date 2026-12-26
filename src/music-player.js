// 本地音乐播放器：内置曲目 + 多选导入音频，支持单曲循环 / 顺序播放 / 随机播放 / 停止。
// 用户导入的音频只在浏览器本地用 object URL 播放，不上传、不写服务器；
// 内置曲目是随安装包一起发布的文件（music/ 目录），用相对路径当 src，不需要 object URL。

import {t} from './i18n.js';

export const MUSIC_MODES = Object.freeze({
  single: 'single',
  sequential: 'sequential',
  shuffle: 'shuffle',
});
export const MUSIC_MODE_LABELS = Object.freeze({
  get single() { return t('musicModes.single') || '单曲循环'; },
  get sequential() { return t('musicModes.sequential') || '顺序播放'; },
  get shuffle() { return t('musicModes.shuffle') || '随机播放'; },
});
const AUDIO_PATTERN = /\.(mp3|wav|ogg|oga|m4a|aac|flac|webm|opus)$/i;
const DEFAULT_VOLUME = 0.8;

export class MusicPlayer {
  constructor({ onChange = () => {} } = {}) {
    this.audio = new Audio();
    this.audio.preload = 'auto';
    this.tracks = [];
    this.index = -1;
    this.mode = MUSIC_MODES.sequential;
    this.volume = DEFAULT_VOLUME;
    this.playing = false;
    this.onChange = onChange;
    this.audio.addEventListener('play', () => { this.playing = true; this._emit(); });
    this.audio.addEventListener('pause', () => { this.playing = false; this._emit(); });
    this.audio.addEventListener('ended', () => this._onEnded());
    this._emit();
  }

  // 内置曲目：{id, name, url, artist}，插到列表最前面（用户导入的排在后面）。
  // 用相对路径，不能用 URL.revokeObjectURL 释放。
  addBuiltins(list) {
    let added = 0;
    for (const item of [...(list || [])].reverse()) {
      if (!item?.url) continue;
      if (this.tracks.some(t => t.builtin && t.id === item.id)) continue;
      this.tracks.unshift({
        id: item.id || item.url,
        name: item.name || t('defaultMusicName') || '未命名音乐',
        url: item.url,
        artist: item.artist || '',
        builtin: true,
      });
      added++;
    }
    if (added) {
      if (this.index < 0) this.index = 0;
      if (!this.audio.src) this._load();
      this._emit();
    }
    return added;
  }

  addFiles(fileList) {
    const files = [...(fileList || [])].filter(file =>
      (file.type && file.type.startsWith('audio/')) || AUDIO_PATTERN.test(file.name || ''));
    if (!files.length) return 0;
    for (const file of files) {
      this.tracks.push({
        name: (file.name || t('defaultMusicName') || '未命名音乐').replace(/\.[^.]+$/, ''),
        url: URL.createObjectURL(file),
        builtin: false,
      });
    }
    if (this.index < 0) this.index = 0;
    this._load();
    this._emit();
    return files.length;
  }

  // 删掉列表里的某一首（导错了 / 不想要内置曲目了）。
  // 返回被删的曲目本身，调用方据此决定要不要把「内置曲目已删」记进设置。
  removeTrack(index) {
    const track = this.tracks[index];
    if (!track) return null;
    const wasCurrent = index === this.index;
    if (!track.builtin) {
      try { URL.revokeObjectURL(track.url); } catch {}
    }
    this.tracks.splice(index, 1);
    if (!this.tracks.length) {
      this.audio.pause();
      this.audio.removeAttribute('src');
      this.audio.load();
      this.index = -1;
      this.playing = false;
    } else if (index < this.index) {
      this.index--;
    } else if (wasCurrent) {
      const wasPlaying = this.playing;
      this.audio.pause();
      this.index = Math.min(index, this.tracks.length - 1);
      this._load();
      if (wasPlaying) this.play();
    }
    this._emit();
    return track;
  }

  clear() {
    this.audio.pause();
    for (const track of this.tracks) {
      if (track.builtin) continue;
      try { URL.revokeObjectURL(track.url); } catch {}
    }
    this.tracks = [];
    this.index = -1;
    this.audio.removeAttribute('src');
    this.audio.load();
    this.playing = false;
    this._emit();
  }

  _load() {
    const track = this.tracks[this.index];
    if (!track) {
      this.audio.removeAttribute('src');
      this.audio.load();
      return;
    }
    this.audio.src = track.url;
    this.audio.volume = this.volume;
  }

  async play() {
    if (!this.tracks.length) return false;
    if (this.index < 0) this.index = 0;
    if (!this.audio.src) this._load();
    try {
      await this.audio.play();
      return true;
    } catch {
      // 浏览器自动播放策略会拒绝无用户手势的 play()，按钮/手势触发时一般正常。
      this.playing = false;
      this._emit();
      return false;
    }
  }

  pause() {
    this.audio.pause();
  }

  stop() {
    this.audio.pause();
    if (this.audio.src) this.audio.currentTime = 0;
    this.playing = false;
    this._emit();
  }

  toggle() {
    if (this.playing) this.pause();
    else this.play();
  }

  next() {
    if (!this.tracks.length) return;
    const wasPlaying = this.playing;
    this.index = (this.index + 1) % this.tracks.length;
    this._load();
    if (wasPlaying) this.play();
    else this._emit();
  }

  // 点列表切歌：正在播就接着播这一首，没播就只切换选中项。
  playIndex(index) {
    if (!Number.isInteger(index) || index < 0 || index >= this.tracks.length) return false;
    const wasPlaying = this.playing;
    this.index = index;
    this._load();
    if (wasPlaying) this.play();
    else this._emit();
    return true;
  }

  prev() {
    if (!this.tracks.length) return;
    const wasPlaying = this.playing;
    this.index = (this.index - 1 + this.tracks.length) % this.tracks.length;
    this._load();
    if (wasPlaying) this.play();
    else this._emit();
  }

  setMode(mode) {
    if (!Object.hasOwn(MUSIC_MODES, mode)) return;
    this.mode = mode;
    this._emit();
  }

  cycleMode() {
    const modes = Object.values(MUSIC_MODES);
    this.setMode(modes[(modes.indexOf(this.mode) + 1) % modes.length]);
  }

  setVolume(value) {
    this.volume = Math.max(0, Math.min(1, Number(value) || 0));
    this.audio.volume = this.volume;
    this._emit();
  }

  _onEnded() {
    if (!this.tracks.length) return;
    if (this.mode === MUSIC_MODES.single) {
      this.audio.currentTime = 0;
      this.play();
      return;
    }
    if (this.mode === MUSIC_MODES.sequential) {
      if (this.index < this.tracks.length - 1) {
        this.index++;
        this._load();
        this.play();
      } else {
        this.stop();
      }
      return;
    }
    let next = this.index;
    if (this.tracks.length > 1) {
      while (next === this.index) next = Math.floor(Math.random() * this.tracks.length);
    }
    this.index = next;
    this._load();
    this.play();
  }

  snapshot() {
    return {
      count: this.tracks.length,
      index: this.index,
      name: this.tracks[this.index]?.name || '',
      playing: this.playing,
      mode: this.mode,
      modeLabel: MUSIC_MODE_LABELS[this.mode],
      volume: this.volume,
      // 列表渲染用：带 id/builtin，界面据此画删除按钮、并区分「内置」标签。
      tracks: this.tracks.map((track, i) => ({
        index: i,
        id: track.id || '',
        name: track.name,
        artist: track.artist || '',
        builtin: !!track.builtin,
        current: i === this.index,
      })),
    };
  }

  _emit() {
    this.onChange(this.snapshot());
  }

  dispose() {
    this.clear();
    this.onChange = () => {};
  }
}
