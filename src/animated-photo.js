import * as THREE from 'three';

// 动图（GIF / APNG / 动态 WebP）支持。
// 原理：用浏览器的 ImageDecoder 把每一帧解出来，预先缩放成方形贴图尺寸，
// 再用一个共享的 canvas 逐帧绘制、更新 CanvasTexture。
// 球面上的照片贴图只有约 0.225 半径，384px 足够清晰；大图看细节时弹窗里用的是
// 原始文件（<img> 原生播放动画），所以不牺牲清晰度。

const MAX_FRAMES = 120;      // 单张动图最多保留帧数，防止几十 MB 的 GIF 撑爆内存
const TEXTURE_SIZE = 384;    // 贴图方形边长
const FRAME_MS_DEFAULT = 100;

const active = new Set();
let rafId = 0;

function tickAll(ts) {
  for (const item of active) item.tick(ts);
  rafId = active.size ? requestAnimationFrame(tickAll) : 0;
}

function register(item) {
  active.add(item);
  if (!rafId) rafId = requestAnimationFrame(tickAll);
}

// 判断是否为动画容器。优先看文件头魔数（不信任 MIME：从本地服务器取预装图时
// 可能被当成 application/octet-stream），再退回声明的类型。
async function detectAnimatedType(blob) {
  const declared = (blob?.type || '').toLowerCase();
  if (/^image\/(jpeg|bmp|tiff|svg\+xml)$/.test(declared)) return null;
  let bytes;
  try { bytes = new Uint8Array(await blob.slice(0, 65536).arrayBuffer()); }
  catch { return declared === 'image/apng' ? 'image/png' : null; }
  const tag = (from, len) => {
    let s = '';
    for (let i = from; i < from + len && i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return s;
  };
  if (tag(0, 6) === 'GIF87a' || tag(0, 6) === 'GIF89a') return 'image/gif';
  if (tag(0, 8) === '\x89PNG\r\n\x1a\n') {
    for (let i = 8; i + 4 <= bytes.length; i++) if (tag(i, 4) === 'acTL') return 'image/png';
    return null;
  }
  if (tag(0, 4) === 'RIFF' && tag(8, 4) === 'WEBP') {
    for (let i = 12; i + 4 <= bytes.length; i++) if (tag(i, 4) === 'ANIM') return 'image/webp';
    return null;
  }
  if (declared === 'image/apng') return 'image/png';
  return null;
}

// 粗略判断（只看声明的 MIME）：用来决定「要不要为它准备动画播放器」。
export function isAnimatedImage(blob) {
  const type = (blob?.type || '').toLowerCase();
  return type === 'image/gif' || type === 'image/apng' || type === 'image/webp' || type === 'image/png';
}

// 可靠判断（看文件头魔数有没有动画块）：静态 PNG/WebP 会被排除，
// 免得为每张静态图都白建一个解码器。
export async function isAnimatedBlob(blob) {
  if (!blob) return false;
  try { return !!(await detectAnimatedType(blob)); } catch { return false; }
}

// 弹窗里的「剧场版」播放器：一遍播完就停住，不再循环。
// 和球面上的 AnimatedPhoto 分开：球面用预解的 384 贴图（循环、省内存），
// 弹窗用这个按需逐帧解（原始尺寸、只留当前一帧），所以能看清细节、也能控制「播一遍就停」。
export class AnimatedPlayer {
  constructor({ decoder, canvas, ctx, count }) {
    this.decoder = decoder;
    this.canvas = canvas;
    this.ctx = ctx;
    this.count = count;
    this.playing = false;
    this.ended = false;
    this.token = 0;
    this.onEnded = null;
    this.disposed = false;
    canvas.classList.add('photo-theater-canvas');
  }

  static async create(blob, { maxSize = 960 } = {}) {
    if (typeof ImageDecoder !== 'function' || !blob) return null;
    const type = await detectAnimatedType(blob);
    if (!type) return null;
    let decoder;
    try { decoder = new ImageDecoder({ data: await blob.arrayBuffer(), type }); } catch { return null; }
    try {
      await decoder.tracks.ready;
      const track = decoder.tracks.selectedTrack;
      const count = track?.frameCount || 0;
      if (count < 2) { decoder.close(); return null; }
      const first = await decoder.decode({ frameIndex: 0, completeFramesOnly: true });
      const w = first.image.displayWidth || first.image.codedWidth || 1;
      const h = first.image.displayHeight || first.image.codedHeight || 1;
      const scale = Math.min(1, maxSize / Math.max(w, h));
      const cw = Math.max(1, Math.round(w * scale));
      const ch = Math.max(1, Math.round(h * scale));
      const canvas = document.createElement('canvas');
      canvas.width = cw;
      canvas.height = ch;
      const ctx = canvas.getContext('2d');
      const bitmap = await createImageBitmap(first.image, { resizeWidth: cw, resizeHeight: ch, resizeQuality: 'high' });
      first.image.close();
      ctx.drawImage(bitmap, 0, 0, cw, ch);
      bitmap.close();
      return new AnimatedPlayer({ decoder, canvas, ctx, count });
    } catch {
      try { decoder.close(); } catch {}
      return null;
    }
  }

  async _frame(index) {
    if (index < 0 || index >= this.count || this.disposed) return null;
    try {
      const { image } = await this.decoder.decode({ frameIndex: index, completeFramesOnly: true });
      const w = image.displayWidth || image.codedWidth || 1;
      const h = image.displayHeight || image.codedHeight || 1;
      const cw = this.canvas.width, ch = this.canvas.height;
      const bitmap = await createImageBitmap(image, { resizeWidth: cw, resizeHeight: ch, resizeQuality: 'high' });
      const dur = Math.max(0.02, (image.duration || 100000) / 1e6);
      image.close();
      return { bitmap, dur };
    } catch {
      return null;
    }
  }

  // 从第一帧开始播一遍；播完停住并回调 onEnded，不自动循环。
  async play() {
    if (this.disposed) return;
    this.stop();
    this.playing = true;
    this.ended = false;
    const token = this.token;
    let index = 0;
    let current = await this._frame(0);
    while (current && this.playing && token === this.token) {
      const { ctx, canvas } = this;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(current.bitmap, 0, 0, canvas.width, canvas.height);
      // 下一帧与当前帧的停留时间并行：解码不拖慢播放节奏。
      const next = this._frame(index + 1);
      await new Promise((r) => setTimeout(r, Math.round(current.dur * 1000)));
      current.bitmap.close();
      index++;
      current = await next;
    }
    if (token === this.token && this.playing) {
      this.playing = false;
      this.ended = true;
      this.onEnded?.();
    }
  }

  stop() {
    this.playing = false;
    this.token++;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.stop();
    try { this.decoder.close(); } catch {}
    this.canvas.remove();
  }
}

export class AnimatedPhoto {
  constructor({ canvas, texture, frames, total, size, blob }) {
    this.canvas = canvas;
    this.blob = blob;
    this.theater = null;
    this.ctx = canvas.getContext('2d');
    this.texture = texture;
    this.frames = frames;
    this.total = total;
    this.size = size;
    this.index = -1;
    this.startedAt = 0;
    this.disposed = false;
    register(this);
  }

  // 弹窗里的高清单遍播放器，第一次召唤时创建并缓存。
  async openTheater() {
    if (this.theater || !this.blob || this.disposed) return this.theater;
    this.theater = await AnimatedPlayer.create(this.blob).catch(() => null);
    return this.theater;
  }

  // 解码失败或不足以构成动画时返回 null，调用方回退到静态首帧。
  static async create(blob, { size = TEXTURE_SIZE, maxFrames = MAX_FRAMES } = {}) {
    if (typeof ImageDecoder !== 'function') return null;
    const type = await detectAnimatedType(blob);
    if (!type) return null;
    let decoder;
    try {
      decoder = new ImageDecoder({ data: await blob.arrayBuffer(), type });
    } catch {
      return null;
    }
    try {
      await decoder.tracks.ready;
      const track = decoder.tracks.selectedTrack;
      const count = track?.frameCount || 0;
      if (count < 2) { decoder.close(); return null; }
      // 帧数远超上限的长动图不强行截断（截断会破坏循环节奏），交给静态首帧兜底。
      if (count > maxFrames * 2) { decoder.close(); return null; }

      const n = Math.min(count, maxFrames);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext('2d');
      const frames = [];
      let cursor = 0;
      for (let i = 0; i < n; i++) {
        const { image } = await decoder.decode({ frameIndex: i, completeFramesOnly: true });
        const w = image.displayWidth || image.codedWidth || size;
        const h = image.displayHeight || image.codedHeight || size;
        const scale = size / Math.min(w, h);
        const rw = Math.max(1, Math.round(w * scale));
        const rh = Math.max(1, Math.round(h * scale));
        const rawDuration = (image.duration || 0) / 1000;
        let bitmap;
        try {
          bitmap = await createImageBitmap(image, { resizeWidth: rw, resizeHeight: rh, resizeQuality: 'medium' });
        } finally {
          image.close();
        }
        const dur = rawDuration > 0 ? rawDuration : FRAME_MS_DEFAULT;
        frames.push({ bitmap, rw, rh, start: cursor, dur });
        cursor += dur;
      }
      if (frames.length < 2) {
        for (const f of frames) f.bitmap.close();
        decoder.close();
        return null;
      }
      // 先画出第一帧，避免贴图初始为空白。
      ctx.drawImage(frames[0].bitmap, (size - frames[0].rw) / 2, (size - frames[0].rh) / 2, frames[0].rw, frames[0].rh);
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      return new AnimatedPhoto({ canvas, texture, frames, total: cursor, size, blob });
    } catch {
      return null;
    } finally {
      try { decoder.close(); } catch {}
    }
  }

  tick(ts) {
    if (this.disposed) return;
    if (!this.startedAt) {
      this.startedAt = ts;
      this.index = 0;
      return;
    }
    const elapsed = (ts - this.startedAt) % this.total;
    let next = 0;
    for (let i = this.frames.length - 1; i >= 0; i--) {
      if (elapsed >= this.frames[i].start) { next = i; break; }
    }
    if (next === this.index) return;
    this.index = next;
    const frame = this.frames[next];
    const { ctx, size } = this;
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(frame.bitmap, (size - frame.rw) / 2, (size - frame.rh) / 2, frame.rw, frame.rh);
    this.texture.needsUpdate = true;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    active.delete(this);
    this.theater?.dispose();
    this.theater = null;
    this.blob = null;
    for (const frame of this.frames) {
      try { frame.bitmap.close(); } catch {}
    }
    this.frames = [];
  }
}
