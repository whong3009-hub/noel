import * as THREE from 'three';

// 视频照片（MP4 / WebM / MOV 等）。
//
// 和动图（animated-photo.js）是两条完全不同的路子：
//   动图 = 把每一帧都解出来存成位图 → 内存随帧数线性增长，所以只能限制到 120 帧；
//   视频 = 只留一个 <video> 常驻播放，每帧把「当前画面」缩绘到 384 见方的 canvas，
//          再喂给 CanvasTexture → 内存恒定（只有一张 384 贴图），4K 也不会撑爆。
//
// 球面上的贴图只有 0.225 半径，384px 足够；弹窗里看的是同一个 <video> 元素本身
// （mount/unmount 搬进弹窗），所以全片只有 1 个解码器，不会为了「球面 + 弹窗」解两遍。

const TEXTURE_SIZE = 384;
const MAX_DRAW_FPS = 24;            // 球面贴图 24fps 足够，视频本身仍按原帧率解码
const MAX_VIDEO_BYTES = 400 * 1024 * 1024;
const READY_TIMEOUT_MS = 12000;

// 4K 解码很吃 CPU/显存：球面上同时「动」的 4K 视频只留 1 个，
// 1080p 及以下最多 3 个。超出的仍然完整可播放（点开弹窗），只是球面上取首帧。
const HEAVY_PIXELS = 2560 * 1440;

export const VIDEO_LIMITS = Object.freeze({
  maxBytes: MAX_VIDEO_BYTES,
  maxCount: 3,
  maxHeavy: 1,
  heavyPixels: HEAVY_PIXELS,
  maxDrawFps: MAX_DRAW_FPS,
  textureSize: TEXTURE_SIZE,
});

const active = new Set();
let rafId = 0;
let hostEl = null;

function ensureHost() {
  if (hostEl || typeof document === 'undefined') return hostEl;
  if (!document.body) return null;
  // 挂一个 1px 的容器在文档里：video 元素脱离文档时部分浏览器会降频解码，
  // display:none 更会被优化掉，所以用「极小、透明、不可见但仍参与合成」的宿主。
  hostEl = document.createElement('div');
  hostEl.id = 'video-photo-host';
  hostEl.setAttribute('aria-hidden', 'true');
  hostEl.style.cssText =
    'position:fixed;left:0;top:0;width:1px;height:1px;overflow:hidden;opacity:.01;pointer-events:none;z-index:-1';
  document.body.appendChild(hostEl);
  return hostEl;
}

function tickAll(ts) {
  for (const item of active) item.tick(ts);
  rafId = active.size ? requestAnimationFrame(tickAll) : 0;
}

function register(item) {
  active.add(item);
  if (!rafId) rafId = requestAnimationFrame(tickAll);
}

export function isVideoFile(file) {
  if (!file) return false;
  if ((file.type || '').startsWith('video/')) return true;
  return /\.(mp4|m4v|webm|mov|ogv|ogg|avi|mkv)$/i.test(file.name || '');
}

export class VideoPhoto {
  constructor({ url, video, canvas, ctx, texture, size, width, height, duration, animate }) {
    this.url = url;
    this.video = video;          // 唯一解码器：球面画它，弹窗里也是它
    this.canvas = canvas;
    this.ctx = ctx;
    this.texture = texture;
    this.size = size;
    this.width = width;
    this.height = height;
    this.duration = duration;
    this.animate = animate;
    this.heavy = width * height >= HEAVY_PIXELS;
    this.lastDrawAt = 0;
    this.lastTime = -1;
    this.autoplayBlocked = false;
    this.decoding = true;
    this.disposed = false;
    this.onEnded = null;         // 剧场里播完一遍时通知调用方
    this.video.addEventListener('ended', () => {
      if (!this.video.loop) this.onEnded?.();
    });
    if (animate) this.start();
  }

  // 先建好（拿到分辨率/时长），再按上限决定要不要真的「动」起来。
  start() {
    if (this.disposed) return;
    this.animate = true;
    register(this);
    this.play();
  }

  // 解不出来时抛错，code='unsupported'（最常见：iPhone 的 HEVC .mov，
  // 或者装了不支持编码的 .avi/.mkv）。调用方据此给出可读提示。
  static async create(file, { size = TEXTURE_SIZE, animate = true, timeoutMs = READY_TIMEOUT_MS } = {}) {
    if (typeof document === 'undefined' || !file || !(file.size > 0)) return null;
    if (file.size > MAX_VIDEO_BYTES) {
      const err = new Error('video-too-large');
      err.code = 'too-large';
      throw err;
    }

    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.muted = true;
    video.defaultMuted = true;
    video.loop = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');
    video.setAttribute('muted', '');
    video.src = url;

    const host = ensureHost();
    if (host) host.appendChild(video);

    let timer = 0;
    const ready = await new Promise((resolve) => {
      let settled = false;
      const cleanup = () => {
        video.removeEventListener('loadeddata', onReady);
        video.removeEventListener('error', onError);
        if (timer) clearTimeout(timer);
      };
      const finish = (ok) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(ok);
      };
      const onReady = () => finish(true);
      const onError = () => finish(false);
      video.addEventListener('loadeddata', onReady);
      video.addEventListener('error', onError);
      timer = setTimeout(() => finish(video.readyState >= 2), timeoutMs);
    });

    if (!ready || !video.videoWidth || !video.videoHeight) {
      URL.revokeObjectURL(url);
      try { video.removeAttribute('src'); video.load(); } catch {}
      video.remove();
      const err = new Error('video-decode-failed');
      err.code = 'unsupported';
      throw err;
    }

    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');

    const width = video.videoWidth;
    const height = video.videoHeight;
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    const side = Math.min(width, height);
    // 先画一帧当底图：即使自动播放被拦，球面上也不会是黑块。
    ctx.drawImage(video, (width - side) / 2, (height - side) / 2, side, side, 0, 0, size, size);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;

    return new VideoPhoto({ url, video, canvas, ctx, texture, size, width, height, duration, animate });
  }

  play() {
    const v = this.video;
    if (!v || this.disposed) return;
    try {
      const p = v.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => { this.autoplayBlocked = true; });
      }
    } catch {
      this.autoplayBlocked = true;
    }
  }

  pause() {
    try { this.video?.pause(); } catch {}
  }

  // 把唯一的 <video> 搬进弹窗（照片框里），避免再开一个解码器。
  // 剧场里只播一遍：loop 关掉、从头开始；播完停在最后一帧等调用方处理。
  mount(parent, { restart = true, play = true } = {}) {
    if (!parent || this.disposed) return this.video;
    this.video.classList.add('photo-video');
    if (this.video.parentElement !== parent) parent.appendChild(this.video);
    this.video.loop = false;
    if (restart) { try { this.video.currentTime = 0; } catch {} }
    if (play) this.play(); else this.pause();
    return this.video;
  }

  // 弹窗关闭 / 切到别的照片时搬回隐藏宿主，恢复循环，继续给球面供帧。
  unmount() {
    if (this.disposed) return;
    this.video.classList.remove('photo-video');
    this.video.loop = true;
    const host = ensureHost();
    if (host && this.video.parentElement !== host) host.appendChild(this.video);
    this.play();
  }

  _draw() {
    const v = this.video;
    const { ctx, size } = this;
    const width = v.videoWidth || this.width;
    const height = v.videoHeight || this.height;
    if (!width || !height) return;
    const side = Math.min(width, height);
    ctx.drawImage(v, (width - side) / 2, (height - side) / 2, side, side, 0, 0, size, size);
    this.texture.needsUpdate = true;
  }

  tick(ts) {
    if (this.disposed || !this.animate) return;
    const v = this.video;
    if (!v || v.readyState < 2 || v.paused || v.ended) return;
    if (ts - this.lastDrawAt < 1000 / MAX_DRAW_FPS) return;
    // 画面没换就不重绘，省掉一次贴图上传。
    if (v.currentTime === this.lastTime) return;
    this.lastDrawAt = ts;
    this.lastTime = v.currentTime;
    this._draw();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    active.delete(this);
    try { this.video.pause(); } catch {}
    this.video.removeAttribute('src');
    try { this.video.load(); } catch {}
    this.video.remove();
    this.texture.dispose();
    URL.revokeObjectURL(this.url);
  }
}
