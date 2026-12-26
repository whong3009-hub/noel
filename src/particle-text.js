import * as THREE from 'three';

// 粒子文字动画（比心彩蛋用）。
// 用与圣诞树星芒粒子一致的星形几何体 + 金色自发光材质，在相机前方拼出「爱心」和一句文字。
// 每个元素经历 汇聚成字 → 停留 → 散开消散 三个阶段，风格与爱心/花圈/圣诞树粒子统一。
// 文字支持中英文混排、标点与空格：整句一次排版采样，最长排两行。

const GATHER = 1.15;   // 汇聚时长（秒）
const HOLD = 0.95;     // 停留时长（秒）
const SCATTER = 0.85;  // 散开时长（秒）
// —— 密度控制 ——
// 以前是「不论多少字都用固定 12000 颗、固定 6.3 宽」，结果字一多就挤成一团：
// 字越多，每个字分到的粒子越少、笔画越糊。现在改成两头自适应：
//   1) 采样画布随字数加宽（每个字固定占 30px），笔画粗细不随字数变；
//   2) 粒子数按「墨点数量」给，单颗大小按「平均间距」反推，视觉密度基本恒定。
const MAX_PARTICLES = 24000;   // 粒子缓冲上限（长句最多用到这么多）
const MIN_PARTICLES = 2600;    // 短句也要够密，笔画才连得起来
const INK_TO_PARTICLE = 0.55;  // 每个墨点像素配多少颗粒子
const SAMPLE_PX_PER_CHAR = 30; // 采样画布上每个字的宽度：字数越多画布越宽
const SAMPLE_W_MIN = 560;
const SAMPLE_W_MAX = 1180;
const DOT_GAP_RATIO = 0.95;    // 圆点半径 = 平均间距 × 这个系数（略小于 1：颗粒更细、笔画不糊）
const TEXT_WIDTH_MIN = 4.6;    // 少字时占的世界宽度
const TEXT_WIDTH_MAX = 7.4;    // 多字时占的世界宽度（再宽会顶到屏幕两侧的说明文字）
const TEXT_HEIGHT_MAX = 2.7;   // 文字整块的高度上限：行数多了要等比缩小，不能顶满屏幕
const HEART_WIDTH = 3.2;       // 爱心占世界坐标的宽度
const HEART_PARTICLES = 1200;  // 爱心用少一些：和文字一样密会过曝成一团白
const TEXT_CENTER = new THREE.Vector3(0.9, 2.3, 5.2);  // 相机前方偏右上，避开左侧标题

// 中英文混排、带标点与空格的整句。旧版是「一个汉字拼一次」，
// 英文按字母逐个拼会拖到几十秒、而且读不出词形，所以改成整句一次排版采样。
const FONT_FAMILY = '"Microsoft YaHei","PingFang SC","Noto Sans SC",Arial,sans-serif';
const MAX_LINES = 2;         // 最多两行，多了字太小
const MAX_CANVAS_W = 1500;   // 排版画布宽度上限（长句先缩字号，再换行）
const CANVAS_PAD = 40;

// 按宽度折行：中文可任意断行，英文尽量在空格处断，不把单词劈开。
function wrapText(ctx, text, maxWidth) {
  const out = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const ch of para) {
      const test = line + ch;
      if (line && ctx.measureText(test).width > maxWidth) {
        const cut = line.lastIndexOf(' ');
        if (cut > 0 && ch !== ' ') {
          out.push(line.slice(0, cut));
          line = line.slice(cut + 1) + ch;
        } else {
          out.push(line);
          line = ch === ' ' ? '' : ch;
        }
      } else {
        line = test;
      }
    }
    out.push(line);
  }
  const kept = out.filter(l => l.trim() !== '');
  return kept.length ? kept : [''];
}

// 拆两行时尽量「在标点处断开、两行差不多长」，比默认的贪心折行好看。
function splitTwoLines(ctx, text) {
  const chars = Array.from(text);
  const punct = new Set(['，', ',', '。', '、', '！', '!', '？', '?', '；', ';', '：', ':']);
  const widthOf = (a, b) => ctx.measureText(chars.slice(a, b).join('')).width;
  const mid = Math.max(1, Math.min(chars.length - 1, Math.round(chars.length / 2)));
  let best = null;
  for (let i = 1; i < chars.length; i++) {
    const left = chars[i - 1];
    const right = chars[i];
    if (!String(left).trim() || !String(right).trim()) continue;       // 不在空格处断
    if (/[A-Za-z]$/.test(left) && /^[A-Za-z]/.test(right)) continue;   // 不把英文单词劈开
    const w1 = widthOf(0, i), w2 = widthOf(i, chars.length);
    let score = Math.abs(w1 - w2);
    if (punct.has(left)) score *= 0.55;        // 标点处断行优先
    score += Math.abs(i - mid) * 2;            // 大致居中，避免一行太短
    if (!best || score < best.score) best = { score, i };
  }
  if (!best) return null;
  return [chars.slice(0, best.i).join(''), chars.slice(best.i).join('')].filter(l => l.trim() !== '');
}

// 按「这次要分几行」把整句切成 n 段：优先在标点处断，其次各行宽度尽量接近。
// n 最多 3，直接枚举断点即可（一句最多 40 字，穷举很快，只在开始播时算一次）。
function splitBalanced(ctx, text, n, maxTextW) {
  const chars = Array.from(text);
  const punct = new Set(['，', ',', '。', '、', '！', '!', '？', '?', '；', ';', '：', ':']);
  const widthOf = (a, b) => ctx.measureText(chars.slice(a, b).join('')).width;
  const len = chars.length;
  if (n <= 1) return widthOf(0, len) <= maxTextW ? [text] : null;
  // 断点合法性：不放行首/行尾的空格，不把英文单词劈开。
  const okBreak = (i) => {
    const left = chars[i - 1], right = chars[i];
    // 空行不行：断点两侧全是空白说明这里没有实际内容。
    if (!String(left).trim() && !String(right).trim()) return false;
    // 英文空格处可以断（空格会被 trim 掉），但不许把单词劈开。
    if (/[A-Za-z]$/.test(left) && /^[A-Za-z]/.test(right)) return false;
    return true;
  };
  const scoreOf = (ws) => {
    if (ws.some(w => w > maxTextW)) return Infinity;
    const min = Math.min(...ws), max = Math.max(...ws);
    // 行宽越接近越好；断在标点后面额外加分（读起来更像自然断句）。
    return (max - min) / Math.max(1, max);
  };
  let best = null;
  if (n === 2) {
    for (let i = 1; i < len; i++) {
      if (!okBreak(i)) continue;
      const ws = [widthOf(0, i), widthOf(i, len)];
      let sc = scoreOf(ws);
      if (punct.has(chars[i - 1])) sc *= 0.6;
      // 只接受「放得下」的切法：sc 为 Infinity 表示这一行已经超出画布宽度。
      if (Number.isFinite(sc) && (!best || sc < best.sc)) best = { sc, cuts: [i] };
    }
  } else {
    for (let i = 1; i < len - 1; i++) {
      if (!okBreak(i)) continue;
      for (let j = i + 1; j < len; j++) {
        if (!okBreak(j)) continue;
        const ws = [widthOf(0, i), widthOf(i, j), widthOf(j, len)];
        let sc = scoreOf(ws);
        if (punct.has(chars[i - 1])) sc *= 0.75;
        if (punct.has(chars[j - 1])) sc *= 0.75;
        if (Number.isFinite(sc) && (!best || sc < best.sc)) best = { sc, cuts: [i, j] };
      }
    }
  }
  if (!best) return null;
  const cuts = [0, ...best.cuts, len];
  const lines = [];
  for (let k = 0; k < cuts.length - 1; k++) lines.push(chars.slice(cuts[k], cuts[k + 1]).join(''));
  return lines.map(l => l.trim()).filter(l => l !== '');
}

// 把整句排成 1~3 行（字数越多行数越多），选能放下的最大字号，
// 返回 { points, aspect, width, count, dotPx }。
// points 归一化到 [-.5,.5]（x 按画布宽、y 按画布高），aspect = 画布高/宽，
// 供三维里按同一比例放大，避免长句被拉扁。
function sampleText(text, count) {
  const measure = document.createElement('canvas').getContext('2d');
  const maxTextW = MAX_CANVAS_W - CANVAS_PAD * 2;
  const charsTotal = Array.from(text).length;
  // 行数随字数增加：字多了继续缩字号只会变成蝇头小字，不如多分一行。
  const maxLines = charsTotal <= 10 ? 1 : charsTotal <= 22 ? 2 : 3;
  let px = 0;
  let lines = null;
  for (let size = 240; size >= 54; size -= 4) {
    measure.font = `bold ${size}px ${FONT_FAMILY}`;
    const fitted = splitBalanced(measure, text, maxLines, maxTextW);
    if (fitted && fitted.length <= maxLines) { px = size; lines = fitted; break; }
  }
  if (!lines) {
    // 兜底：贪心折行，保证哪怕长到离谱也有东西可显示。
    px = 54;
    measure.font = `bold ${px}px ${FONT_FAMILY}`;
    lines = wrapText(measure, text, maxTextW);
  }
  measure.font = `bold ${px}px ${FONT_FAMILY}`;
  const lineH = px * 1.34;
  const textW = Math.max(...lines.map(l => measure.measureText(l).width), 1);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(Math.min(MAX_CANVAS_W, textW + CANVAS_PAD * 2));
  canvas.height = Math.ceil(lines.length * lineH + CANVAS_PAD * 2);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold ${px}px ${FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((line, i) => ctx.fillText(line, canvas.width / 2, CANVAS_PAD + lineH * (i + 0.5)));
  // 采样画布宽度按「最长一行」的字数算：每行 30px 的字宽，笔画粗细与行数无关。
  const perLine = Math.max(...lines.map(l => Array.from(l).length), 1);
  const sampleW = Math.round(Math.min(SAMPLE_W_MAX, Math.max(SAMPLE_W_MIN, SAMPLE_PX_PER_CHAR * perLine + 220)));
  const scale = Math.min(1, sampleW / canvas.width);
  const sw = Math.max(2, Math.round(canvas.width * scale));
  const sh = Math.max(2, Math.round(canvas.height * scale));
  const small = document.createElement('canvas');
  small.width = sw; small.height = sh;
  const sctx = small.getContext('2d', { willReadFrequently: true });
  sctx.drawImage(canvas, 0, 0, sw, sh);

  // 先数「墨点」，再按墨点决定粒子数与单颗大小 —— 视觉密度和字数无关。
  const ink = readInkPixels(small);
  const wanted = Math.max(MIN_PARTICLES, Math.min(MAX_PARTICLES, Math.round(ink.total * INK_TO_PARTICLE)));
  const spacing = ink.total ? Math.sqrt(ink.total / Math.max(1, wanted)) : 2;
  return {
    points: pickPoints(ink, wanted),
    aspect: sh / sw,
    width: sw,
    count: wanted,
    lines: lines.length,
    lineTexts: lines.map(l=>l.length),
    perLine,
    textW: Math.round(textW),
    fontPx: px,
    dotPx: Math.max(1.1, Math.min(3.4, spacing * DOT_GAP_RATIO)),
  };
}

// 采样一个「爱心」图形（用 Canvas 心形路径填充后取像素），返回归一化坐标点数组。
function sampleHeart(count) {
  const size = 220;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = '#ffffff';
  // 经典心形参数方程：x = 16sin³t ∈ [-16,16]；y = 13cost - 5cos2t - 2cos3t - cos4t ∈ [-17,13]。
  // 数值范围约 ±17，须除以约 17 才落进 [-1,1]，再乘画布半径并留边距，让心形完整居中。
  const scale = size * 0.36;   // 单侧约 0.36*220 = 79px，心形 max 16/17 映射后约 79*16/17≈74px，安全留边
  ctx.beginPath();
  const cx = size / 2, cy = size / 2;
  const steps = 180;
  const norm = 17;             // 心形方程最大幅度（|y| 可达 17）
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const x = (16 * Math.pow(Math.sin(t), 3)) / norm;
    const y = (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / norm;
    const px = cx + x * scale;
    const py = cy - y * scale;   // 翻转 y 使其正立
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  const ink = readInkPixels(canvas);
  return { points: pickPoints(ink, count), aspect: 1, width: size, count, dotPx: 2.4 };
}

// 读出画布上的「墨点」（不透明像素），返回扁平坐标数组供后续挑点。
function readInkPixels(canvas) {
  const w = canvas.width, h = canvas.height;
  const data = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  const pixels = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 128) pixels.push(x, y);
    }
  }
  return { pixels, w, h, total: pixels.length / 2 };
}

// 从墨点里挑 count 个，归一化到 [-.5,.5]（y 翻转成正立）。
// 够用时按步长均匀抽（避免随机重复造成局部堆叠），不够用时先铺满每个墨点再补随机。
function pickPoints(ink, count) {
  const { pixels, w, h, total } = ink;
  if (!total) return [];
  const push = (i) => {
    const idx = i * 2;
    return [pixels[idx] / w - 0.5, 0.5 - pixels[idx + 1] / h, (Math.random() - 0.5) * 0.12];
  };
  const out = [];
  if (count >= total) {
    for (let i = 0; i < total; i++) out.push(push(i));
    for (let i = total; i < count; i++) out.push(push(Math.floor(Math.random() * total)));
    return out;
  }
  const stride = total / count;
  for (let i = 0; i < count; i++) {
    out.push(push(Math.min(total - 1, Math.floor(i * stride + Math.random() * stride))));
  }
  return out;
}

// 生成散开/汇聚时的随机初始位置（围绕文字中心的一团稀疏星尘）。
function scatterPosition(rng, scale) {
  const theta = rng() * Math.PI * 2;
  const phi = Math.acos(rng() * 2 - 1);
  const r = scale * (0.6 + rng() * 0.9);
  return [
    Math.sin(phi) * Math.cos(theta) * r,
    Math.sin(phi) * Math.sin(theta) * r * 0.7,
    Math.cos(phi) * r * 0.5,
  ];
}

function makeRng() {
  let s = 2026;
  return () => {
    s |= 0; s = s + 0x6D2B79F5 | 0;
    let t = Math.imul(s ^ s >>> 15, 1 | s);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

export class ParticleText {
  constructor(scene, theme, style = {}) {
    this.scene = scene;
    this.sizeScale = Number.isFinite(style.size) && style.size > 0 ? style.size : 1;
    this.playing = false;
    this.chars = [];
    this.charIndex = 0;
    this.phase = 'idle';   // gather | hold | scatter
    this.elapsed = 0;
    this.onDone = null;
    this.rng = null;

    // 与 scene.js 中星芒一致的八芒星几何体（爱心用）。
    const star = new THREE.Shape();
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4, r = i % 2 ? 0.19 : 1.45;
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      if (i === 0) star.moveTo(x, y); else star.lineTo(x, y);
    }
    star.closePath();
    this.starGeometry = new THREE.ShapeGeometry(star);
    // 文字用圆点：星芒是带尖角的形状，同尺寸只填住很小一块，笔画会碎成沙；
    // 圆点能连成连续笔画，近看仍是颗粒，整体是发光字。
    this.dotGeometry = new THREE.CircleGeometry(1, 12);

    const color = style.color
      ? new THREE.Color(style.color)
      : theme && theme.basePalette && theme.basePalette.bright
        ? new THREE.Color(theme.basePalette.bright[0])
        : new THREE.Color(0xffe6b4);
    const material = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });

    this.mesh = new THREE.InstancedMesh(this.starGeometry, material, MAX_PARTICLES);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.dummy = new THREE.Object3D();
    this.scene.add(this.mesh);

    this.count = MAX_PARTICLES;
    // 当前这一屏实际用多少颗，其余缩到 0 隐藏（爱心不能和文字一样密）。
    this.activeCount = this.count;
    this.particleScale = 0.052;
    this.targets = new Float32Array(this.count * 3);
    this.starts = new Float32Array(this.count * 3);
  }

  // 实时改字体颜色与大小（来自设置面板），播放中也会立即生效。
  setStyle({ color, size } = {}) {
    if (typeof color === 'string' && /^#[\da-f]{6}$/i.test(color)) this.mesh.material.color.set(color);
    if (Number.isFinite(size) && size > 0) this.sizeScale = size;
  }

  // 播放一句话（如「你好世界，Hello World」），整句一次拼出，完成后回调 onDone。
  play(text, onDone) {
    const phrase = Array.isArray(text) ? text.join('') : String(text || '');
    if (!phrase.trim()) { onDone && onDone(); return; }
    this.chars = [{ kind: 'text', value: phrase }];
    this.charIndex = 0;
    this.onDone = onDone;
    this.rng = makeRng();
    this.playing = true;
    this.mesh.visible = true;
    this._prepareChar();
  }

  // 播放「先一颗爱心、再一句话」的粒子序列（比心彩蛋用）。
  playHeart(text, onDone) {
    // 兼容老写法 playHeart(onDone)：第一个参数是函数时当作回调。
    if (typeof text === 'function') { onDone = text; text = ''; }
    const phrase = Array.isArray(text) ? text.join('') : String(text || '');
    this.chars = [{ kind: 'heart' }];
    if (phrase.trim()) this.chars.push({ kind: 'text', value: phrase });
    this.charIndex = 0;
    this.onDone = onDone;
    this.rng = makeRng();
    this.playing = true;
    this.mesh.visible = true;
    this._prepareChar();
  }

  // 准备当前这一屏的汇聚目标与散开起点，进入 gather 阶段。
  _prepareChar() {
    const item = this.chars[this.charIndex] || { kind: 'text', value: '' };
    const isHeart = item.kind === 'heart';
    const sampled = isHeart ? sampleHeart(Math.min(HEART_PARTICLES, this.count)) : sampleText(item.value, this.count);
    // 这一屏实际用多少颗：短句也有下限，长句不超过缓冲上限。
    this.activeCount = Math.max(1, Math.min(this.count, sampled.count || this.count, sampled.points.length || this.count));
    // 宽度随字数走：字少时紧凑，字多时铺开，避免全挤在中间看不清。
    const chars = isHeart ? 0 : Array.from(item.value || '').length;
    const width0 = isHeart
      ? HEART_WIDTH
      : Math.max(TEXT_WIDTH_MIN, Math.min(TEXT_WIDTH_MAX, 2.4 + chars * 0.26));
    const aspect = sampled.aspect || 1;
    // 行数多时整块会变高：超过上限就等比缩小，宁可窄一点也不顶到屏幕外。
    const width = !isHeart && width0 * aspect > TEXT_HEIGHT_MAX
      ? width0 * (TEXT_HEIGHT_MAX / (width0 * aspect))
      : width0;

    // 爱心用加色混合（发光）+ 星芒；文字用普通混合 + 圆点，压在亮的圣诞树上也不会糊成一片白。
    this.mesh.material.blending = isHeart ? THREE.AdditiveBlending : THREE.NormalBlending;
    this.mesh.material.needsUpdate = true;
    this.mesh.geometry = isHeart ? this.starGeometry : this.dotGeometry;

    // 单颗大小由「采样间距」反推：间距大（长句粒子被上限摊薄）就放大圆点，
    // 这样不论多少字，笔画的视觉浓度都差不多，不会越密越糊。
    const worldPerPx = width / (sampled.width || 1);
    this.particleScale = isHeart
      ? 0.052
      : Math.max(0.003, Math.min(0.05, (sampled.dotPx || 1.5) * worldPerPx));

    let points = sampled.points;
    // 采样失败（画布里没有任何像素）时，退化为一个居中的圆形散点，避免空值崩溃、也避免黑屏。
    if (!points || points.length === 0) {
      console.warn('[ParticleText] 采样失败，字符/图形:', item.value || 'heart', '→ 退化为中心圆点');
      points = [];
      for (let i = 0; i < this.activeCount; i++) {
        const a = (i / this.activeCount) * Math.PI * 2;
        const r = 0.6 + (i % 7) * 0.08;
        points.push([Math.cos(a) * r, Math.sin(a) * r, (Math.random() - 0.5) * 0.12]);
      }
    }
    for (let i = 0; i < this.count; i++) {
      let p;
      if (i < points.length) p = points[i];
      else p = points[i % points.length];
      const tx = TEXT_CENTER.x + p[0] * width;
      const ty = TEXT_CENTER.y + p[1] * width * aspect;
      const tz = TEXT_CENTER.z + p[2] * width;
      this.targets[i * 3] = tx;
      this.targets[i * 3 + 1] = ty;
      this.targets[i * 3 + 2] = tz;
      const s = scatterPosition(this.rng, 5.2);
      this.starts[i * 3] = TEXT_CENTER.x + s[0];
      this.starts[i * 3 + 1] = TEXT_CENTER.y + s[1];
      this.starts[i * 3 + 2] = TEXT_CENTER.z + s[2];
    }
    // 供自检/售后查看这一屏的排版参数（不参与渲染）。
    this.lastLayout = {
      chars, kind: isHeart ? 'heart' : 'text', lines: sampled.lines || 1, perLine: sampled.perLine || 0, fontPx: sampled.fontPx || 0, lens: sampled.lineTexts || [], lens: sampled.lineTexts || [],
      width: +width.toFixed(2), aspect: +aspect.toFixed(3),
      activeCount: this.activeCount, dotPx: +(sampled.dotPx || 0).toFixed(2),
      particleScale: +this.particleScale.toFixed(4), sampleW: sampled.width,
    };
    this.phase = 'gather';
    this.elapsed = 0;
  }

  stop() {
    this.playing = false;
    this.phase = 'idle';
    this.mesh.visible = false;
  }

  _advance() {
    this.charIndex++;
    if (this.charIndex >= this.chars.length) {
      this.playing = false;
      this.phase = 'idle';
      this.mesh.visible = false;
      const done = this.onDone;
      this.onDone = null;
      done && done();
      return;
    }
    this._prepareChar();
  }

  update(dt) {
    if (!this.playing) return;
    this.elapsed += dt;
    const ease = u => u * u * (3 - 2 * u);

    if (this.phase === 'gather') {
      const u = Math.min(1, this.elapsed / GATHER);
      const e = ease(u);
      this._blend(this.starts, this.targets, e, 1, 1);
      if (u >= 1) { this.phase = 'hold'; this.elapsed = 0; }
    } else if (this.phase === 'hold') {
      this._blend(this.targets, this.targets, 1, 1, 1 + 0.06 * Math.sin(this.elapsed * 6));
      if (this.elapsed >= HOLD) { this.phase = 'scatter'; this.elapsed = 0; }
    } else if (this.phase === 'scatter') {
      const u = Math.min(1, this.elapsed / SCATTER);
      const e = ease(u);
      // 散开：向随机远处漂移 + 缩小淡出。
      this._scatterBlend(e, 1 - e);
      if (u >= 1) this._advance();
    }
  }

  // 把粒子插值到 targets（scale 控制缩放），base 用于停留时的轻微呼吸。
  _blend(from, to, t, scaleFrom, scaleTo) {
    const active = this.activeCount;
    for (let i = 0; i < this.count; i++) {
      const ix = i * 3;
      const x = from[ix] + (to[ix] - from[ix]) * t;
      const y = from[ix + 1] + (to[ix + 1] - from[ix + 1]) * t;
      const z = from[ix + 2] + (to[ix + 2] - from[ix + 2]) * t;
      const s = scaleFrom + (scaleTo - scaleFrom) * t;
      this._setInstance(i, x, y, z, i < active ? s : 0);
    }
  }

  // 散开：从 targets 向随机方向漂移，同时缩小。
  _scatterBlend(t, scale) {
    const active = this.activeCount;
    for (let i = 0; i < this.count; i++) {
      const ix = i * 3;
      // 用稳定散开方向（基于索引的伪随机，避免每帧抖动方向）。
      const dir = this._scatterDir(i);
      const x = this.targets[ix] + dir[0] * t;
      const y = this.targets[ix + 1] + dir[1] * t;
      const z = this.targets[ix + 2] + dir[2] * t;
      this._setInstance(i, x, y, z, i < active ? Math.max(0, scale) : 0);
    }
  }

  _scatterDir(i) {
    const a = i * 2.3999 + 1.7;
    const b = i * 0.618;
    return [
      Math.cos(a) * 4.5,
      Math.sin(a) * 3.2 + Math.sin(b) * 1.2,
      Math.sin(b) * 3.5,
    ];
  }

  _setInstance(i, x, y, z, s) {
    this.dummy.position.set(x, y, z);
    this.dummy.scale.setScalar(Math.max(0, s) * this.particleScale * this.sizeScale);
    // 星形/圆点几何体默认在 XY 平面、面向 +z（即相机方向），保持正对相机让文字清晰。
    this.dummy.rotation.set(0, 0, 0);
    this.dummy.updateMatrix();
    this.mesh.setMatrixAt(i, this.dummy.matrix);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.scene.remove(this.mesh);
    this.starGeometry.dispose();
    this.dotGeometry.dispose();
    this.mesh.material.dispose();
  }
}
