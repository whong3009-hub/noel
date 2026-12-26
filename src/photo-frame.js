const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, x) => a + (b - a) * x;

/**
 * Computes layout and HiDPI backing metrics for the physical Christmas gallery frame.
 * At 1920x1080 with standard lightbox images (>= 220px short edge), uScale is 1.0,
 * matching the video frame geometry pixel-for-pixel.
 */
export function computeFrameMetrics(photoWidth, photoHeight, viewportWidth = 1920, viewportHeight = 1080) {
  const rawScale = Math.min(viewportWidth / 1920, viewportHeight / 1080);
  const shortSide = Math.min(photoWidth, photoHeight);
  const uScale = clamp(Math.min(rawScale, shortSide / 220), 0.55, 1.35);

  const matSide = 15 * uScale;
  const matBot = 27 * uScale;
  const mw = 20 * uScale;
  const bleed = Math.ceil(124 * uScale);

  const fw = photoWidth;
  const fh = photoHeight;
  const x0 = bleed;
  const y0 = bleed;
  const canvasW = Math.ceil(fw + bleed * 2);
  const canvasH = Math.ceil(fh + bleed * 2);

  return {
    uScale,
    matSide,
    matBot,
    mw,
    bleed,
    canvasW,
    canvasH,
    x0,
    y0,
    fw,
    fh,
    closeSize: 37 * uScale,
    closeOffset: 2.5 * uScale,
    bottomOffset: matBot + mw,
  };
}

function drawOgeeRail(g, p1x, p1y, p2x, p2y, p3x, p3y, p4x, p4y, gx0, gy0, gx1, gy1, stops) {
  const grad = g.createLinearGradient(gx0, gy0, gx1, gy1);
  for (const [pos, col] of stops) grad.addColorStop(pos, col);
  g.fillStyle = grad;
  g.beginPath();
  g.moveTo(p1x, p1y);
  g.lineTo(p2x, p2y);
  g.lineTo(p3x, p3y);
  g.lineTo(p4x, p4y);
  g.closePath();
  g.fill();
}

function drawPearlBeadRow(g, xA, yA, xB, yB, r, spacing, uScale) {
  const dist = Math.hypot(xB - xA, yB - yA);
  const count = Math.max(2, Math.floor(dist / spacing));
  for (let i = 1; i < count; i++) {
    const f = i / count;
    const px = mix(xA, xB, f);
    const py = mix(yA, yB, f);
    g.fillStyle = 'rgba(42, 26, 7, 0.48)';
    g.beginPath();
    g.arc(px + 0.6 * uScale, py + 0.8 * uScale, r, 0, Math.PI * 2);
    g.fill();

    g.fillStyle = '#E8C478';
    g.beginPath();
    g.arc(px, py, r, 0, Math.PI * 2);
    g.fill();

    g.fillStyle = '#FFFDF0';
    g.beginPath();
    g.arc(px - r * 0.34, py - r * 0.34, r * 0.38, 0, Math.PI * 2);
    g.fill();
  }
}

function drawFiligreeCornerScrolls(g, mx, my, dx, dy, mw, uScale) {
  const ox = mx + dx * mw * 0.50;
  const oy = my + dy * mw * 0.50;
  const arm = 30 * uScale;
  const wave = 4.6 * uScale;

  g.save();
  g.lineCap = 'round';
  const rails = [
    { ax: 1, ay: 0, nx: 0, ny: 1 },
    { ax: 0, ay: 1, nx: 1, ny: 0 },
  ];
  for (const rl of rails) {
    const p0x = ox, p0y = oy;
    const p1x = ox + dx * rl.ax * (arm * 0.45) + dy * rl.nx * wave * 1.1;
    const p1y = oy + dy * rl.ay * (arm * 0.45) + dx * rl.ny * wave * 1.1;
    const p2x = ox + dx * rl.ax * (arm * 0.82) - dy * rl.nx * wave * 0.85;
    const p2y = oy + dy * rl.ay * (arm * 0.82) - dx * rl.ny * wave * 0.85;
    const p3x = ox + dx * rl.ax * arm;
    const p3y = oy + dy * rl.ay * arm;

    g.strokeStyle = 'rgba(66, 42, 10, 0.55)';
    g.lineWidth = 2.0 * uScale;
    g.beginPath();
    g.moveTo(p0x + 0.7 * uScale, p0y + 0.9 * uScale);
    g.bezierCurveTo(p1x + 0.7 * uScale, p1y + 0.9 * uScale, p2x + 0.7 * uScale, p2y + 0.9 * uScale, p3x + 0.7 * uScale, p3y + 0.9 * uScale);
    g.stroke();

    g.strokeStyle = '#FFF3CC';
    g.lineWidth = 1.35 * uScale;
    g.beginPath();
    g.moveTo(p0x, p0y);
    g.bezierCurveTo(p1x, p1y, p2x, p2y, p3x, p3y);
    g.stroke();

    g.fillStyle = '#FFF8E0';
    g.beginPath();
    g.arc(p3x, p3y, 1.7 * uScale, 0, Math.PI * 2);
    g.fill();
  }

  g.fillStyle = '#6A4614';
  g.beginPath();
  g.arc(ox, oy, 3.2 * uScale, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#FFF4CE';
  g.beginPath();
  g.arc(ox, oy, 2.2 * uScale, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

function drawTopCenterCrest(g, cx, topEdgeY, mw, uScale) {
  const cy = topEdgeY + mw * 0.44;
  g.save();
  g.lineCap = 'round';
  for (const side of [-1, 1]) {
    const sx = cx + side * 9 * uScale;
    const ex = cx + side * 34 * uScale;
    const c1x = cx + side * 18 * uScale, c1y = cy - 6.5 * uScale;
    const c2x = cx + side * 28 * uScale, c2y = cy + 4.5 * uScale;

    g.strokeStyle = 'rgba(66, 42, 10, 0.55)';
    g.lineWidth = 2.1 * uScale;
    g.beginPath();
    g.moveTo(sx, cy + 0.8 * uScale);
    g.bezierCurveTo(c1x, c1y + 0.8 * uScale, c2x, c2y + 0.8 * uScale, ex, cy - 1.2 * uScale);
    g.stroke();

    g.strokeStyle = '#FFF4CE';
    g.lineWidth = 1.35 * uScale;
    g.beginPath();
    g.moveTo(sx, cy);
    g.bezierCurveTo(c1x, c1y, c2x, c2y, ex, cy - 2.0 * uScale);
    g.stroke();

    g.fillStyle = '#FFF6D8';
    g.beginPath();
    g.arc(ex, cy - 2.0 * uScale, 1.6 * uScale, 0, Math.PI * 2);
    g.fill();
  }

  g.fillStyle = '#FFFDF2';
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 4;
    const rad = i % 2 ? 2.6 * uScale : 8.4 * uScale;
    g.lineTo(cx + rad * Math.cos(a), cy + rad * Math.sin(a));
  }
  g.closePath();
  g.fill();
  g.restore();
}

function drawPineBough(g, x, y, angle, len, spread, uScale) {
  g.save();
  const ex = x + Math.cos(angle) * len;
  const ey = y + Math.sin(angle) * len;

  g.strokeStyle = '#2B1F14';
  g.lineWidth = 2.2 * uScale;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(ex * 0.92 + x * 0.08, ey * 0.92 + y * 0.08);
  g.stroke();

  const steps = Math.max(10, Math.round(len / (4.8 * uScale)));
  for (let i = 1; i <= steps; i++) {
    const f = i / steps;
    const px = mix(x, ex, f);
    const py = mix(y, ey, f);
    const nLen = len * spread * (0.34 + 0.16 * Math.sin(f * Math.PI)) * (1 - 0.35 * f);
    for (const side of [-1, 1]) {
      const na = angle + side * (0.48 + 0.14 * (i % 2));
      const nx = px + Math.cos(na) * nLen;
      const ny = py + Math.sin(na) * nLen;
      g.strokeStyle = i % 3 === 0 ? '#0E3824' : (i % 2 === 0 ? '#185437' : '#2C7B53');
      g.lineWidth = 1.6 * uScale;
      g.beginPath();
      g.moveTo(px, py);
      g.lineTo(nx, ny);
      g.stroke();

      if (i % 4 === 0) {
        g.strokeStyle = 'rgba(232, 248, 255, 0.38)';
        g.lineWidth = 1.0 * uScale;
        g.beginPath();
        g.moveTo(mix(px, nx, 0.7), mix(py, ny, 0.7));
        g.lineTo(nx, ny);
        g.stroke();
      }
    }
  }
  g.restore();
}

function drawScallopedHollyLeaf(g, lx, ly, angle, len, wid, uScale) {
  g.save();
  g.translate(lx, ly);
  g.rotate(angle);

  const buildPath = (ox, oy) => {
    g.beginPath();
    g.moveTo(ox, oy);
    g.quadraticCurveTo(ox + len * 0.22, oy - wid * 0.85, ox + len * 0.26, oy - wid * 1.05);
    g.quadraticCurveTo(ox + len * 0.40, oy - wid * 0.45, ox + len * 0.56, oy - wid * 0.92);
    g.quadraticCurveTo(ox + len * 0.72, oy - wid * 0.38, ox + len * 0.84, oy - wid * 0.58);
    g.quadraticCurveTo(ox + len * 0.92, oy - wid * 0.16, ox + len, oy);
    g.quadraticCurveTo(ox + len * 0.92, oy + wid * 0.16, ox + len * 0.84, oy + wid * 0.58);
    g.quadraticCurveTo(ox + len * 0.72, oy + wid * 0.38, ox + len * 0.56, oy + wid * 0.92);
    g.quadraticCurveTo(ox + len * 0.40, oy + wid * 0.45, ox + len * 0.26, oy + wid * 1.05);
    g.quadraticCurveTo(ox + len * 0.22, oy + wid * 0.85, ox, oy);
    g.closePath();
  };

  buildPath(2.0 * uScale, 2.8 * uScale);
  g.fillStyle = 'rgba(6, 10, 6, 0.45)';
  g.fill();

  buildPath(0, 0);
  const lg = g.createLinearGradient(0, -wid, len, wid);
  lg.addColorStop(0, '#0F3D26');
  lg.addColorStop(0.5, '#1B613E');
  lg.addColorStop(1, '#31895B');
  g.fillStyle = lg;
  g.fill();

  g.strokeStyle = 'rgba(255, 232, 175, 0.52)';
  g.lineWidth = 0.9 * uScale;
  g.stroke();

  g.strokeStyle = 'rgba(246, 218, 146, 0.62)';
  g.lineWidth = 0.9 * uScale;
  g.beginPath();
  g.moveTo(2 * uScale, 0);
  g.lineTo(len * 0.88, 0);
  g.stroke();

  g.restore();
}

function drawRubyBerry(g, bx, by, r) {
  g.fillStyle = 'rgba(0, 0, 0, 0.42)';
  g.beginPath();
  g.arc(bx + r * 0.28, by + r * 0.36, r, 0, Math.PI * 2);
  g.fill();

  const rg = g.createRadialGradient(bx - r * 0.32, by - r * 0.32, r * 0.08, bx, by, r);
  rg.addColorStop(0, '#FF7578');
  rg.addColorStop(0.45, '#D11E28');
  rg.addColorStop(1, '#6A0910');
  g.fillStyle = rg;
  g.beginPath();
  g.arc(bx, by, r, 0, Math.PI * 2);
  g.fill();

  g.fillStyle = 'rgba(255, 255, 255, 0.90)';
  g.beginPath();
  g.arc(bx - r * 0.34, by - r * 0.34, r * 0.26, 0, Math.PI * 2);
  g.fill();
}

function drawGoldenBell(g, x, y, size, tilt, uScale) {
  g.save();
  g.translate(x, y);
  g.rotate(tilt);

  g.strokeStyle = '#FCE6AC';
  g.lineWidth = 2.1 * uScale;
  g.beginPath();
  g.arc(0, -size * 0.08, size * 0.14, 0, Math.PI * 2);
  g.stroke();

  const bellPath = (ox, oy) => {
    g.beginPath();
    g.moveTo(ox - size * 0.22, oy);
    g.bezierCurveTo(
      ox - size * 0.34, oy + size * 0.12,
      ox - size * 0.36, oy + size * 0.56,
      ox - size * 0.54, oy + size * 0.80
    );
    g.quadraticCurveTo(ox, oy + size * 0.94, ox + size * 0.54, oy + size * 0.80);
    g.bezierCurveTo(
      ox + size * 0.36, oy + size * 0.56,
      ox + size * 0.34, oy + size * 0.12,
      ox + size * 0.22, oy
    );
    g.quadraticCurveTo(ox, oy - size * 0.10, ox - size * 0.22, oy);
    g.closePath();
  };

  bellPath(2.4 * uScale, 3.6 * uScale);
  g.fillStyle = 'rgba(10, 6, 2, 0.48)';
  g.fill();

  g.fillStyle = '#3E2506';
  g.beginPath();
  g.ellipse(0, size * 0.82, size * 0.44, size * 0.12, 0, 0, Math.PI * 2);
  g.fill();

  const cg = g.createRadialGradient(-size * 0.05, size * 0.86, 1, 0, size * 0.89, size * 0.14);
  cg.addColorStop(0, '#FFF1BE');
  cg.addColorStop(0.55, '#D49A3A');
  cg.addColorStop(1, '#5D3A08');
  g.fillStyle = cg;
  g.beginPath();
  g.arc(0, size * 0.89, size * 0.14, 0, Math.PI * 2);
  g.fill();

  bellPath(0, 0);
  const bg = g.createLinearGradient(-size * 0.52, 0, size * 0.52, size * 0.85);
  bg.addColorStop(0.00, '#8A5D17');
  bg.addColorStop(0.24, '#FFF6D4');
  bg.addColorStop(0.46, '#E4B85A');
  bg.addColorStop(0.72, '#9A691B');
  bg.addColorStop(0.88, '#F6DA8E');
  bg.addColorStop(1.00, '#623E0A');
  g.fillStyle = bg;
  g.fill();

  g.strokeStyle = 'rgba(255, 248, 224, 0.72)';
  g.lineWidth = 1.1 * uScale;
  g.stroke();

  g.fillStyle = 'rgba(255, 253, 242, 0.65)';
  g.beginPath();
  g.ellipse(-size * 0.16, size * 0.40, size * 0.075, size * 0.30, -0.14, 0, Math.PI * 2);
  g.fill();

  g.strokeStyle = 'rgba(255, 246, 210, 0.85)';
  g.lineWidth = 1.4 * uScale;
  g.beginPath();
  g.moveTo(-size * 0.36, size * 0.66);
  g.quadraticCurveTo(0, size * 0.76, size * 0.36, size * 0.66);
  g.stroke();

  g.restore();
}

function drawCurlingRibbonBand(g, pts, width, uScale) {
  const [x0, y0, x1, y1, x2, y2, x3, y3] = pts;
  const hw = width * 0.5;
  const N = 22;
  const topPts = [];
  const botPts = [];
  let tipTx = 1, tipTy = 0;

  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const inv = 1 - t;
    const px = inv ** 3 * x0 + 3 * inv ** 2 * t * x1 + 3 * inv * t ** 2 * x2 + t ** 3 * x3;
    const py = inv ** 3 * y0 + 3 * inv ** 2 * t * y1 + 3 * inv * t ** 2 * y2 + t ** 3 * y3;
    const dtx = 3 * inv ** 2 * (x1 - x0) + 6 * inv * t * (x2 - x1) + 3 * t ** 2 * (x3 - x2);
    const dty = 3 * inv ** 2 * (y1 - y0) + 6 * inv * t * (y2 - y1) + 3 * t ** 2 * (y3 - y2);
    const mag = Math.hypot(dtx, dty) || 1;
    const tx = dtx / mag, ty = dty / mag;
    const nx = -ty, ny = tx;
    if (i === N) { tipTx = tx; tipTy = ty; }
    topPts.push([px + nx * hw, py + ny * hw]);
    botPts.push([px - nx * hw, py - ny * hw]);
  }
  const notchDepth = width * 0.62;
  const notchPt = [x3 - tipTx * notchDepth, y3 - tipTy * notchDepth];

  const traceRibbonPoly = (ox, oy) => {
    g.beginPath();
    g.moveTo(topPts[0][0] + ox, topPts[0][1] + oy);
    for (let i = 1; i <= N; i++) g.lineTo(topPts[i][0] + ox, topPts[i][1] + oy);
    g.lineTo(notchPt[0] + ox, notchPt[1] + oy);
    for (let i = N; i >= 0; i--) g.lineTo(botPts[i][0] + ox, botPts[i][1] + oy);
    g.closePath();
  };

  g.save();
  traceRibbonPoly(2 * uScale, 3 * uScale);
  g.fillStyle = 'rgba(15, 4, 4, 0.45)';
  g.fill();

  traceRibbonPoly(0, 0);
  const rg = g.createLinearGradient(x0, y0, x3, y3);
  rg.addColorStop(0.0, '#D82230');
  rg.addColorStop(0.35, '#9E0E1A');
  rg.addColorStop(0.65, '#E42C3A');
  rg.addColorStop(1.0, '#850A14');
  g.fillStyle = rg;
  g.fill();

  g.save();
  traceRibbonPoly(0, 0);
  g.clip();
  g.strokeStyle = 'rgba(255, 200, 195, 0.42)';
  g.lineWidth = width * 0.24;
  g.beginPath();
  g.moveTo(x0, y0);
  g.bezierCurveTo(x1, y1, x2, y2, x3, y3);
  g.stroke();
  g.restore();

  g.strokeStyle = '#F7DC94';
  g.lineWidth = 1.65 * uScale;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(topPts[0][0], topPts[0][1]);
  for (let i = 1; i <= N; i++) g.lineTo(topPts[i][0], topPts[i][1]);
  g.lineTo(notchPt[0], notchPt[1]);
  g.lineTo(botPts[N][0], botPts[N][1]);
  for (let i = N - 1; i >= 0; i--) g.lineTo(botPts[i][0], botPts[i][1]);
  g.stroke();

  g.restore();
}

function drawVelvetBow(g, cx, cy, scale, rot, uScale) {
  g.save();
  g.translate(cx, cy);
  g.rotate(rot);

  const lw = 48 * scale * uScale;
  const lh = 26 * scale * uScale;

  g.fillStyle = 'rgba(10, 2, 2, 0.48)';
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(s * 4 * uScale, 3 * uScale);
    g.bezierCurveTo(s * lw * 0.45, -lh * 1.15, s * lw * 1.05, -lh * 0.72, s * lw * 0.96, 2 * uScale);
    g.bezierCurveTo(s * lw * 1.02, lh * 0.86, s * lw * 0.42, lh * 1.05, s * 4 * uScale, 6 * uScale);
    g.closePath();
    g.fill();
  }

  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(0, 0);
    g.bezierCurveTo(s * lw * 0.42, -lh * 1.25, s * lw * 1.08, -lh * 0.78, s * lw * 0.96, 0);
    g.bezierCurveTo(s * lw * 1.04, lh * 0.85, s * lw * 0.38, lh * 1.05, 0, 2 * uScale);
    g.closePath();

    const lg = g.createLinearGradient(0, -lh, s * lw, lh);
    lg.addColorStop(0.0, '#FF4757');
    lg.addColorStop(0.45, '#BA1322');
    lg.addColorStop(1.0, '#6B0711');
    g.fillStyle = lg;
    g.fill();

    g.strokeStyle = '#F7DC94';
    g.lineWidth = 1.9 * uScale * scale;
    g.stroke();

    g.fillStyle = 'rgba(42, 2, 6, 0.55)';
    g.beginPath();
    g.moveTo(s * 4 * uScale, 0);
    g.bezierCurveTo(s * lw * 0.34, -lh * 0.45, s * lw * 0.68, -lh * 0.25, s * lw * 0.72, 0);
    g.bezierCurveTo(s * lw * 0.65, lh * 0.30, s * lw * 0.30, lh * 0.35, s * 4 * uScale, 2 * uScale);
    g.closePath();
    g.fill();

    g.strokeStyle = 'rgba(255, 224, 226, 0.48)';
    g.lineWidth = 2.0 * uScale * scale;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(s * lw * 0.22, -lh * 0.56);
    g.quadraticCurveTo(s * lw * 0.56, -lh * 0.78, s * lw * 0.82, -lh * 0.38);
    g.stroke();
  }

  const kw = 13.5 * scale * uScale;
  const kh = 14.5 * scale * uScale;
  g.fillStyle = 'rgba(10, 2, 2, 0.45)';
  g.beginPath();
  g.roundRect(-kw * 0.5 + 1.5 * uScale, -kh * 0.5 + 2 * uScale, kw, kh, 4.5 * uScale);
  g.fill();

  const kg = g.createRadialGradient(-kw * 0.2, -kh * 0.2, 1, 0, 0, kh);
  kg.addColorStop(0, '#FF5263');
  kg.addColorStop(0.5, '#C41626');
  kg.addColorStop(1, '#680710');
  g.fillStyle = kg;
  g.beginPath();
  g.roundRect(-kw * 0.5, -kh * 0.5, kw, kh, 4.5 * uScale);
  g.fill();

  g.strokeStyle = '#FCE6AC';
  g.lineWidth = 1.8 * uScale * scale;
  g.stroke();

  g.restore();
}

function drawBauble(g, cx, cy, r, styleType, uScale) {
  g.save();

  const capW = r * 0.58;
  const capH = r * 0.40;
  g.fillStyle = '#F0CB74';
  g.strokeStyle = '#6E4914';
  g.lineWidth = 0.9 * uScale;
  g.beginPath();
  g.roundRect(cx - capW * 0.5, cy - r - capH * 0.65, capW, capH, 2 * uScale);
  g.fill();
  g.stroke();

  g.fillStyle = 'rgba(0, 0, 0, 0.45)';
  g.beginPath();
  g.arc(cx + r * 0.16, cy + r * 0.22, r, 0, Math.PI * 2);
  g.fill();

  const bg = g.createRadialGradient(cx - r * 0.34, cy - r * 0.34, r * 0.08, cx, cy, r);
  if (styleType === 'gold') {
    bg.addColorStop(0.0, '#FFFDF0');
    bg.addColorStop(0.32, '#F7D782');
    bg.addColorStop(0.76, '#B88128');
    bg.addColorStop(1.0, '#593909');
  } else {
    bg.addColorStop(0.0, '#FF9E9E');
    bg.addColorStop(0.28, '#DF2431');
    bg.addColorStop(0.75, '#8A0B15');
    bg.addColorStop(1.0, '#3C0307');
  }
  g.fillStyle = bg;
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.fill();

  g.save();
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.clip();
  g.strokeStyle = styleType === 'gold' ? 'rgba(130, 18, 28, 0.70)' : 'rgba(252, 230, 168, 0.85)';
  g.lineWidth = Math.max(1.4, r * 0.14);
  g.beginPath();
  g.moveTo(cx - r, cy - r * 0.08);
  g.quadraticCurveTo(cx, cy + r * 0.32, cx + r, cy - r * 0.08);
  g.stroke();
  g.restore();

  g.fillStyle = 'rgba(255, 255, 255, 0.82)';
  g.beginPath();
  g.ellipse(cx - r * 0.36, cy - r * 0.34, r * 0.22, r * 0.13, -0.55, 0, Math.PI * 2);
  g.fill();

  g.restore();
}

function drawDanglingStarCharm(g, cx, cy, r, uScale) {
  g.save();
  g.fillStyle = 'rgba(0, 0, 0, 0.42)';
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 ? r * 0.42 : r;
    g.lineTo(cx + 2 * uScale + rad * Math.cos(a), cy + 2.5 * uScale + rad * Math.sin(a));
  }
  g.closePath();
  g.fill();

  const sg = g.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  sg.addColorStop(0.0, '#FFFDF2');
  sg.addColorStop(0.45, '#F5D177');
  sg.addColorStop(1.0, '#9A691B');
  g.fillStyle = sg;
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 ? r * 0.42 : r;
    g.lineTo(cx + rad * Math.cos(a), cy + rad * Math.sin(a));
  }
  g.closePath();
  g.fill();

  g.strokeStyle = 'rgba(255, 248, 224, 0.8)';
  g.lineWidth = 0.9 * uScale;
  g.stroke();
  g.restore();
}

function drawTopSnowCaps(g, mx0, my0, mx1, uScale) {
  const span = mx1 - mx0;
  const mounds = [
    { f0: 0.20, f1: 0.39, h: 6.5 },
    { f0: 0.61, f1: 0.80, h: 6.2 },
  ];
  g.save();
  for (const m of mounds) {
    const xA = mx0 + span * m.f0;
    const xB = mx0 + span * m.f1;
    const mid = (xA + xB) * 0.5;
    const pk = m.h * uScale;

    const grad = g.createLinearGradient(0, my0 - pk, 0, my0 + 5 * uScale);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.94)');
    grad.addColorStop(0.55, 'rgba(232, 243, 255, 0.86)');
    grad.addColorStop(1.0, 'rgba(182, 208, 238, 0.0)');
    g.fillStyle = grad;

    g.beginPath();
    g.moveTo(xA, my0 + 2 * uScale);
    g.bezierCurveTo(mix(xA, mid, 0.45), my0 - pk, mix(mid, xB, 0.55), my0 - pk * 0.92, xB, my0 + 2 * uScale);
    g.quadraticCurveTo(mid, my0 + 5.5 * uScale, xA, my0 + 2 * uScale);
    g.closePath();
    g.fill();
  }
  g.restore();
}

function drawFairyLightGarland(g, xA, xB, railY, count, isBottom, filmT, uScale, avoidCenter = false, cx = 0) {
  if (xB <= xA + 16 * uScale) return;
  g.save();
  const sag = (isBottom ? 7.5 : 6.5) * uScale;

  g.strokeStyle = 'rgba(92, 68, 30, 0.78)';
  g.lineWidth = 1.15 * uScale;
  g.beginPath();
  const segs = count - 1;
  for (let i = 0; i < segs; i++) {
    const p0x = mix(xA, xB, i / segs);
    const p1x = mix(xA, xB, (i + 1) / segs);
    const pmx = (p0x + p1x) * 0.5;
    if (avoidCenter && Math.abs(pmx - cx) < 76 * uScale) continue;
    g.moveTo(p0x, railY);
    g.quadraticCurveTo(pmx, railY + (isBottom ? sag : sag * 0.85), p1x, railY);
  }
  g.stroke();

  for (let i = 0; i < count; i++) {
    const f = (i + 0.5) / count;
    const lx = mix(xA, xB, f);
    if (avoidCenter && Math.abs(lx - cx) < 78 * uScale) continue;
    const ly = railY + Math.sin(((f * segs) % 1) * Math.PI) * (sag * 0.52);

    const pulse = 0.62 + 0.38 * Math.sin(filmT * 3.8 + i * 1.45);
    const gr = (12.5 + 3.5 * pulse) * uScale;

    const halo = g.createRadialGradient(lx, ly, 0, lx, ly, gr);
    halo.addColorStop(0.0, `rgba(255, 246, 200, ${(0.88 * pulse).toFixed(4)})`);
    halo.addColorStop(0.32, `rgba(255, 202, 92, ${(0.42 * pulse).toFixed(4)})`);
    halo.addColorStop(1.0, 'rgba(255, 170, 50, 0)');
    g.fillStyle = halo;
    g.beginPath();
    g.arc(lx, ly, gr, 0, Math.PI * 2);
    g.fill();

    g.fillStyle = i % 3 === 1 ? '#FFF4C8' : '#FFFDF2';
    g.beginPath();
    g.arc(lx, ly, 2.7 * uScale, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

function drawFloatingSnowflake(g, x, y, r, rot, alpha, uScale) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.globalAlpha *= alpha;

  const halo = g.createRadialGradient(0, 0, 0, 0, 0, r * 1.6);
  halo.addColorStop(0, 'rgba(232, 246, 255, 0.28)');
  halo.addColorStop(1, 'rgba(200, 228, 255, 0)');
  g.fillStyle = halo;
  g.beginPath();
  g.arc(0, 0, r * 1.6, 0, Math.PI * 2);
  g.fill();

  g.strokeStyle = 'rgba(246, 252, 255, 0.92)';
  g.lineWidth = Math.max(1.0, 1.35 * uScale);
  g.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const cos = Math.cos(a), sin = Math.sin(a);
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(cos * r, sin * r);
    g.stroke();

    const bx = cos * r * 0.56, by = sin * r * 0.56, bl = r * 0.30;
    g.beginPath();
    g.moveTo(bx + Math.cos(a + 0.65) * bl, by + Math.sin(a + 0.65) * bl);
    g.lineTo(bx, by);
    g.lineTo(bx + Math.cos(a - 0.65) * bl, by + Math.sin(a - 0.65) * bl);
    g.stroke();
  }
  g.restore();
}

function drawTopLeftHolidayBouquet(g, cx, cy, filmT, uScale) {
  g.save();
  drawPineBough(g, cx, cy, -0.02, 132 * uScale, 0.26, uScale);
  drawPineBough(g, cx, cy, 1.58, 126 * uScale, 0.25, uScale);
  drawPineBough(g, cx - 4 * uScale, cy - 4 * uScale, 0.72, 74 * uScale, 0.28, uScale);

  drawScallopedHollyLeaf(g, cx - 4 * uScale, cy + 2 * uScale, 0.10, 44 * uScale, 11.5 * uScale, uScale);
  drawScallopedHollyLeaf(g, cx + 2 * uScale, cy - 2 * uScale, -0.28, 38 * uScale, 10.2 * uScale, uScale);
  drawScallopedHollyLeaf(g, cx + 2 * uScale, cy - 4 * uScale, 1.50, 44 * uScale, 11.5 * uScale, uScale);
  drawScallopedHollyLeaf(g, cx - 4 * uScale, cy + 2 * uScale, 1.85, 36 * uScale, 9.8 * uScale, uScale);
  drawScallopedHollyLeaf(g, cx, cy, 0.78, 32 * uScale, 8.8 * uScale, uScale);

  drawCurlingRibbonBand(g, [
    cx + 12 * uScale, cy - 4 * uScale,
    cx + 42 * uScale, cy - 24 * uScale,
    cx + 76 * uScale, cy + 8 * uScale,
    cx + 112 * uScale, cy - 10 * uScale,
  ], 10.5 * uScale, uScale);
  drawCurlingRibbonBand(g, [
    cx - 4 * uScale, cy + 12 * uScale,
    cx - 26 * uScale, cy + 40 * uScale,
    cx + 6 * uScale, cy + 72 * uScale,
    cx - 12 * uScale, cy + 106 * uScale,
  ], 10.5 * uScale, uScale);

  const sway = Math.sin(filmT * 2.8) * 0.045;
  drawGoldenBell(g, cx - 13 * uScale, cy + 15 * uScale, 30 * uScale, 0.24 + sway, uScale);
  drawGoldenBell(g, cx + 11 * uScale, cy + 21 * uScale, 28 * uScale, -0.26 - sway * 0.8, uScale);

  drawVelvetBow(g, cx - 2 * uScale, cy - 2 * uScale, 1.0, -0.45, uScale);

  const berryOffsets = [
    [26, -7, 4.8], [34, -1, 4.4], [29, 6, 4.5],
    [-9, 25, 4.7], [-2, 33, 4.5],
    [-16, -11, 4.5], [14, -14, 4.8],
  ];
  for (const [dx, dy, r] of berryOffsets) {
    drawRubyBerry(g, cx + dx * uScale, cy + dy * uScale, r * uScale);
  }
  g.restore();
}

function drawTopRightHolidayAccent(g, mx1, my0, mw, filmT, uScale) {
  const cx = mx1 - mw * 0.48;
  const cy = my0 + mw * 0.48;
  g.save();
  drawPineBough(g, cx, cy, Math.PI + 0.04, 86 * uScale, 0.24, uScale);
  drawPineBough(g, cx, cy, Math.PI * 0.5 - 0.04, 90 * uScale, 0.24, uScale);

  drawScallopedHollyLeaf(g, cx, cy, Math.PI + 0.14, 34 * uScale, 9.2 * uScale, uScale);
  drawScallopedHollyLeaf(g, cx, cy, Math.PI * 0.5 - 0.14, 34 * uScale, 9.2 * uScale, uScale);

  drawCurlingRibbonBand(g, [
    cx + 2 * uScale, cy + 6 * uScale,
    cx + 22 * uScale, cy + 32 * uScale,
    cx - 2 * uScale, cy + 56 * uScale,
    cx + 14 * uScale, cy + 82 * uScale,
  ], 8.8 * uScale, uScale);

  drawVelvetBow(g, cx + 2 * uScale, cy - 2 * uScale, 0.72, 0.52, uScale);

  drawRubyBerry(g, cx - 18 * uScale, cy - 4 * uScale, 4.2 * uScale);
  drawRubyBerry(g, cx - 10 * uScale, cy - 10 * uScale, 4.0 * uScale);
  drawRubyBerry(g, cx + 12 * uScale, cy + 14 * uScale, 4.2 * uScale);

  const charmX = mx1 + 10 * uScale;
  const charmY = my0 + 96 * uScale;
  g.strokeStyle = 'rgba(249, 224, 154, 0.85)';
  g.lineWidth = 1.2 * uScale;
  g.beginPath();
  g.moveTo(cx + 8 * uScale, cy + 28 * uScale);
  g.lineTo(charmX, charmY - 8 * uScale);
  g.stroke();
  drawDanglingStarCharm(g, charmX + Math.sin(filmT * 2.4) * 1.4 * uScale, charmY, 10.5 * uScale, uScale);
  g.restore();
}

function drawBottomLeftHolidayCluster(g, mx0, my1, mw, uScale) {
  const cx = mx0 + mw * 0.50;
  const cy = my1 - mw * 0.50;
  g.save();
  drawPineBough(g, cx, cy, -Math.PI * 0.5 - 0.03, 98 * uScale, 0.24, uScale);
  drawPineBough(g, cx, cy, 0.02, 108 * uScale, 0.24, uScale);

  drawScallopedHollyLeaf(g, cx, cy, -Math.PI * 0.5 + 0.14, 38 * uScale, 10.2 * uScale, uScale);
  drawScallopedHollyLeaf(g, cx, cy, -0.14, 38 * uScale, 10.2 * uScale, uScale);
  drawScallopedHollyLeaf(g, cx, cy, -0.78, 30 * uScale, 8.6 * uScale, uScale);

  drawCurlingRibbonBand(g, [
    cx + 4 * uScale, cy + 2 * uScale,
    cx + 34 * uScale, cy + 20 * uScale,
    cx + 66 * uScale, cy - 6 * uScale,
    cx + 96 * uScale, cy + 10 * uScale,
  ], 9.2 * uScale, uScale);

  drawBauble(g, cx - 2 * uScale, cy - 2 * uScale, 13.5 * uScale, 'crimson', uScale);
  drawBauble(g, cx + 21 * uScale, cy + 8 * uScale, 10.5 * uScale, 'gold', uScale);

  drawRubyBerry(g, cx - 14 * uScale, cy - 18 * uScale, 4.2 * uScale);
  drawRubyBerry(g, cx + 12 * uScale, cy - 16 * uScale, 4.0 * uScale);
  drawRubyBerry(g, cx - 17 * uScale, cy + 12 * uScale, 4.2 * uScale);
  g.restore();
}

function drawBrassCartouche(g, cx, cy, uScale) {
  const pw = 136 * uScale;
  const ph = 17 * uScale;
  const ch = 3.2 * uScale;
  const x0 = cx - pw * 0.5, y0 = cy - ph * 0.5;
  const x1 = x0 + pw, y1 = y0 + ph;

  const cartouchePath = (ox, oy, inset = 0) => {
    const c = Math.max(1, ch - inset * 0.4);
    const ix0 = x0 + ox + inset, iy0 = y0 + oy + inset;
    const ix1 = x1 + ox - inset, iy1 = y1 + oy - inset;
    g.beginPath();
    g.moveTo(ix0 + c, iy0);
    g.lineTo(ix1 - c, iy0);
    g.lineTo(ix1, iy0 + c);
    g.lineTo(ix1, iy1 - c);
    g.lineTo(ix1 - c, iy1);
    g.lineTo(ix0 + c, iy1);
    g.lineTo(ix0, iy1 - c);
    g.lineTo(ix0, iy0 + c);
    g.closePath();
  };

  g.save();
  cartouchePath(1.2 * uScale, 1.8 * uScale, 0);
  g.fillStyle = 'rgba(38, 25, 9, 0.38)';
  g.fill();

  cartouchePath(0, 0, 0);
  const bg = g.createLinearGradient(x0, y0, x1, y1);
  bg.addColorStop(0.0, '#F8E2A6');
  bg.addColorStop(0.35, '#D4A552');
  bg.addColorStop(0.65, '#F2D48E');
  bg.addColorStop(1.0, '#AC7D31');
  g.fillStyle = bg;
  g.fill();

  g.strokeStyle = 'rgba(255, 248, 224, 0.65)';
  g.lineWidth = 0.8 * uScale;
  g.stroke();

  cartouchePath(0, 0, 2.2 * uScale);
  g.strokeStyle = 'rgba(66, 42, 10, 0.72)';
  g.lineWidth = 0.85 * uScale;
  g.stroke();

  g.fillStyle = '#4A300B';
  for (const rx of [x0 + 6.5 * uScale, x1 - 6.5 * uScale]) {
    g.beginPath();
    g.arc(rx, cy, 1.15 * uScale, 0, Math.PI * 2);
    g.fill();
  }

  g.fillStyle = '#422A0A';
  g.font = `600 ${(8.5 * uScale).toFixed(2)}px Georgia, serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('✦  MERRY CHRISTMAS  ✦', cx, cy + 0.4 * uScale);
  g.restore();
}

function drawSnowflakeSeal(g, cx, cy, r, t) {
  g.save();
  g.fillStyle = 'rgba(0, 0, 0, 0.45)';
  g.beginPath();
  g.arc(cx + r * 0.06, cy + r * 0.10, r * 1.06, 0, Math.PI * 2);
  g.fill();

  const bg = g.createRadialGradient(cx - r * 0.25, cy - r * 0.25, r * 0.1, cx, cy, r);
  bg.addColorStop(0, '#1B3831');
  bg.addColorStop(1, '#0B1714');
  g.fillStyle = bg;
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.fill();

  const rimGrad = g.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  rimGrad.addColorStop(0, '#FFF1C9');
  rimGrad.addColorStop(0.5, '#C89643');
  rimGrad.addColorStop(1, '#F9E4B0');
  g.strokeStyle = rimGrad;
  g.lineWidth = r * 0.12;
  g.beginPath();
  g.arc(cx, cy, r * 0.94, 0, Math.PI * 2);
  g.stroke();

  g.strokeStyle = 'rgba(249, 228, 176, 0.45)';
  g.lineWidth = r * 0.05;
  g.beginPath();
  g.arc(cx, cy, r * 0.78, 0, Math.PI * 2);
  g.stroke();

  const sr = r * 0.62;
  const rot = Math.sin(t * 1.1) * 0.05;
  g.strokeStyle = '#FFF3CE';
  g.lineCap = 'round';
  g.lineWidth = Math.max(1.2, r * 0.095);
  for (let i = 0; i < 6; i++) {
    const a = rot + (i * Math.PI) / 3;
    const cos = Math.cos(a), sin = Math.sin(a);
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(cx + cos * sr, cy + sin * sr);
    g.stroke();

    const bx = cx + cos * sr * 0.56, by = cy + sin * sr * 0.56, bl = sr * 0.28;
    g.beginPath();
    g.moveTo(bx + Math.cos(a + 0.62) * bl, by + Math.sin(a + 0.62) * bl);
    g.lineTo(bx, by);
    g.lineTo(bx + Math.cos(a - 0.62) * bl, by + Math.sin(a - 0.62) * bl);
    g.stroke();

    g.fillStyle = '#FFF8E2';
    g.beginPath();
    g.arc(cx + cos * sr * 0.96, cy + sin * sr * 0.96, r * 0.065, 0, Math.PI * 2);
    g.fill();
  }

  g.fillStyle = '#FFFFFF';
  g.beginPath();
  g.arc(cx, cy, r * 0.11, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

/**
 * Renders the 7-layer physical Christmas gallery picture frame onto `g` around `(x0, y0, fw, fh)`.
 * Keeps the central photo aperture 100% untouched so original brightness is preserved.
 */
export function renderChristmasFrame(g, metrics, timeSeconds = 0) {
  const { uScale, matSide, matBot, mw, canvasW, canvasH, x0, y0, fw, fh } = metrics;
  const cx = x0 + fw * 0.5;
  const cy = y0 + fh * 0.5;
  const x1 = x0 + fw;
  const y1 = y0 + fh;

  const ix0 = x0 - matSide;
  const iy0 = y0 - matSide;
  const ix1 = x1 + matSide;
  const iy1 = y1 + matBot;

  const mx0 = ix0 - mw;
  const my0 = iy0 - mw;
  const mx1 = ix1 + mw;
  const my1 = iy1 + mw;
  const ow = mx1 - mx0;
  const oh = my1 - my0;

  g.save();

  // 1. Deep cast gallery shadow + warm breathing aura STRICTLY OUTSIDE the photo aperture
  g.save();
  g.beginPath();
  g.rect(0, 0, canvasW, canvasH);
  g.rect(x0, y0, fw, fh);
  g.clip('evenodd');

  const breathe = 0.85 + 0.15 * Math.sin(timeSeconds * 4.2);
  for (let i = 5; i >= 0; i--) {
    const pad = (i * 5.2 + 2.5) * uScale;
    g.fillStyle = `rgba(0, 0, 0, ${(0.12 - i * 0.015).toFixed(4)})`;
    g.fillRect(mx0 - pad + 4 * uScale, my0 - pad + 11 * uScale, ow + pad * 2, oh + pad * 2);
  }
  g.strokeStyle = `rgba(244, 208, 130, ${(0.14 * breathe).toFixed(4)})`;
  g.lineWidth = 6 * uScale;
  g.strokeRect(mx0 - 2 * uScale, my0 - 2 * uScale, ow + 4 * uScale, oh + 4 * uScale);
  g.restore();

  // 2. French champagne-parchment museum mat board (evenodd keeps center photo aperture pure)
  g.beginPath();
  g.rect(ix0, iy0, ix1 - ix0, iy1 - iy0);
  g.rect(x0, y0, fw, fh);
  const matGrad = g.createLinearGradient(ix0, iy0, ix1, iy1);
  matGrad.addColorStop(0.0, '#F2E9D8');
  matGrad.addColorStop(0.55, '#E6D9C2');
  matGrad.addColorStop(1.0, '#D7C6A7');
  g.fillStyle = matGrad;
  g.fill('evenodd');

  // Crisp 45-degree beveled cutout lip outside the photo aperture
  g.lineWidth = 2.4 * uScale;
  g.strokeStyle = '#9A8A6E';
  g.beginPath();
  g.moveTo(x0 - 1.2 * uScale, y1 + 1.2 * uScale);
  g.lineTo(x0 - 1.2 * uScale, y0 - 1.2 * uScale);
  g.lineTo(x1 + 1.2 * uScale, y0 - 1.2 * uScale);
  g.stroke();

  g.strokeStyle = '#FFFDF7';
  g.beginPath();
  g.moveTo(x1 + 1.2 * uScale, y0 - 1.2 * uScale);
  g.lineTo(x1 + 1.2 * uScale, y1 + 1.2 * uScale);
  g.lineTo(x0 - 1.2 * uScale, y1 + 1.2 * uScale);
  g.stroke();

  // Double fine French gold pinstripes on the mat
  const outerPin = 4.0 * uScale;
  g.strokeStyle = 'rgba(182, 138, 62, 0.55)';
  g.lineWidth = 0.8 * uScale;
  g.strokeRect(ix0 + outerPin, iy0 + outerPin, (ix1 - ix0) - outerPin * 2, (iy1 - iy0) - outerPin * 2);

  const innerPin = 5.0 * uScale;
  g.strokeStyle = '#D2A656';
  g.lineWidth = 1.5 * uScale;
  g.strokeRect(x0 - innerPin, y0 - innerPin, fw + innerPin * 2, fh + innerPin * 2);

  // 3. 45-degree mitered sculpted gilt ogee molding rails
  drawOgeeRail(g, mx0, my0, mx1, my0, ix1, iy0, ix0, iy0, 0, my0, 0, iy0, [
    [0.00, '#6E4C1B'], [0.10, '#FFF0C6'], [0.25, '#9B6F2A'], [0.44, '#FFF7DE'],
    [0.64, '#DFB668'], [0.80, '#8A6021'], [0.91, '#F7DE9E'], [1.00, '#4E3410'],
  ]);
  drawOgeeRail(g, mx0, my0, ix0, iy0, ix0, iy1, mx0, my1, mx0, 0, ix0, 0, [
    [0.00, '#654417'], [0.10, '#FFEBC0'], [0.25, '#946926'], [0.44, '#FFF3D3'],
    [0.64, '#D7AC5F'], [0.80, '#81591D'], [0.91, '#EFCF8C'], [1.00, '#472E0D'],
  ]);
  drawOgeeRail(g, ix0, iy1, ix1, iy1, mx1, my1, mx0, my1, 0, iy1, 0, my1, [
    [0.00, '#4A310E'], [0.10, '#F4D796'], [0.24, '#7E571E'], [0.46, '#C89848'],
    [0.68, '#916625'], [0.86, '#5A3C12'], [0.94, '#B98A3C'], [1.00, '#362107'],
  ]);
  drawOgeeRail(g, mx1, my0, mx1, my1, ix1, iy1, ix1, iy0, ix1, 0, mx1, 0, [
    [0.00, '#4E3410'], [0.10, '#F5DA9A'], [0.24, '#845D22'], [0.46, '#D0A151'],
    [0.68, '#9A6E29'], [0.86, '#624214'], [0.94, '#C59546'], [1.00, '#3D2609'],
  ]);

  // Continuous miniature gold pearl-bead trim along inner molding cove
  const cov = mw * 0.24;
  const pSpacing = 8.5 * uScale;
  const pRad = 1.65 * uScale;
  drawPearlBeadRow(g, ix0 - cov, iy0 - cov, ix1 + cov, iy0 - cov, pRad, pSpacing, uScale);
  drawPearlBeadRow(g, ix0 - cov, iy1 + cov, ix1 + cov, iy1 + cov, pRad, pSpacing, uScale);
  drawPearlBeadRow(g, ix0 - cov, iy0 - cov, ix0 - cov, iy1 + cov, pRad, pSpacing, uScale);
  drawPearlBeadRow(g, ix1 + cov, iy0 - cov, ix1 + cov, iy1 + cov, pRad, pSpacing, uScale);

  // Subtle 45-degree miter seams + crisp upper-left outer rim catchlight
  g.strokeStyle = 'rgba(46, 28, 8, 0.56)';
  g.lineWidth = 1.0 * uScale;
  g.beginPath();
  g.moveTo(mx0, my0); g.lineTo(ix0, iy0);
  g.moveTo(mx1, my0); g.lineTo(ix1, iy0);
  g.moveTo(mx0, my1); g.lineTo(ix0, iy1);
  g.moveTo(mx1, my1); g.lineTo(ix1, iy1);
  g.stroke();

  g.strokeStyle = 'rgba(255, 248, 224, 0.72)';
  g.lineWidth = 1.1 * uScale;
  g.beginPath();
  g.moveTo(mx0, my1); g.lineTo(mx0, my0); g.lineTo(mx1, my0);
  g.stroke();

  // 4. Filigree corner scrolls + frosted top-rail snow caps + warm fairy lights
  drawFiligreeCornerScrolls(g, mx0, my0,  1,  1, mw, uScale);
  drawFiligreeCornerScrolls(g, mx1, my0, -1,  1, mw, uScale);
  drawFiligreeCornerScrolls(g, mx0, my1,  1, -1, mw, uScale);
  drawFiligreeCornerScrolls(g, mx1, my1, -1, -1, mw, uScale);

  drawTopSnowCaps(g, mx0, my0, mx1, uScale);
  drawTopCenterCrest(g, cx, my0, mw, uScale);

  drawFairyLightGarland(g, mx0 + 96 * uScale, mx1 - 74 * uScale, my0 + mw * 0.30, 8, false, timeSeconds, uScale);
  drawFairyLightGarland(g, mx0 + 78 * uScale, mx1 - 40 * uScale, iy1 + mw * 0.55, 6, true, timeSeconds, uScale, true, cx);

  // 5. Lush 3-corner Christmas ornaments, velvet bow, twin golden bells, ribbons & baubles
  drawTopRightHolidayAccent(g, mx1, my0, mw, timeSeconds, uScale);
  drawBottomLeftHolidayCluster(g, mx0, my1, mw, uScale);
  drawTopLeftHolidayBouquet(g, mx0 + mw * 0.50, my0 + mw * 0.50, timeSeconds, uScale);

  // 6. Floating crystalline snowflakes strictly outside the frame
  const flakes = [
    { x: mx0 - 30 * uScale, y: my0 + 18 * uScale, r: 9.5,  spd: 0.7 },
    { x: mx0 - 26 * uScale, y: my1 - 36 * uScale, r: 8.5,  spd: -0.6 },
    { x: cx - ow * 0.28,    y: my0 - 24 * uScale, r: 10.5, spd: 0.5 },
    { x: cx + ow * 0.28,    y: my0 - 22 * uScale, r: 8.0,  spd: -0.8 },
    { x: mx1 + 28 * uScale, y: cy - 30 * uScale,  r: 10.0, spd: 0.6 },
    { x: cx - ow * 0.30,    y: my1 + 22 * uScale, r: 9.0,  spd: -0.5 },
  ];
  for (let i = 0; i < flakes.length; i++) {
    const fl = flakes[i];
    const driftY = Math.sin(timeSeconds * 1.4 + i * 1.7) * 4.5 * uScale;
    const tw = 0.55 + 0.45 * Math.sin(timeSeconds * 2.2 + i * 2.1);
    drawFloatingSnowflake(g, fl.x, fl.y + driftY, fl.r * uScale, timeSeconds * fl.spd + i, tw, uScale);
  }

  // 7. Brushed-brass bottom cartouche + dark-emerald snowflake seal
  drawBrassCartouche(g, cx, (y1 + iy1) * 0.5 + 0.5 * uScale, uScale);
  drawSnowflakeSeal(g, x1 - 21 * uScale, y0 + 21 * uScale, 18.5 * uScale, timeSeconds);

  g.restore();
}

/**
 * Manages canvas sizing, responsive scaling, and live animation for #photo-dialog.
 * Uses offsetWidth/offsetHeight instead of getBoundingClientRect() so CSS fly-in
 * transforms never distort frame sizing.
 */
export class ChristmasPhotoFrame {
  constructor(dialogEl, frameEl, imgEl, canvasEl, { reducedMotion = false } = {}) {
    this.dialog = dialogEl;
    this.frame = frameEl;
    this.img = imgEl;
    this.observed = imgEl;
    this.canvas = canvasEl;
    this.ctx = canvasEl.getContext('2d');
    this.reducedMotion = reducedMotion;
    this.active = false;
    this.startTime = 0;
    this.rafId = 0;
    this.lastMetrics = null;

    this.onResize = () => { if (this.active) this.sync(); };
    this.onImageLoad = () => { if (this.active) this.sync(); };
    window.addEventListener('resize', this.onResize);
    this.img.addEventListener('load', this.onImageLoad);

    if (typeof ResizeObserver === 'function') {
      this.observer = new ResizeObserver(() => {
        if (this.active) this.sync();
      });
      this.observer.observe(this.img);
    } else {
      this.observer = null;
    }
  }

  // 换「大图」的来源：静态图用 <img>，视频用 <video>（同一个元素搬进相框）。
  // 尺寸与观察目标都要跟着换，否则相框会按上一张的尺寸画。
  retarget(el) {
    if (!el || el === this.img) return;
    const prev = this.img;
    prev.removeEventListener('load', this.onImageLoad);
    prev.removeEventListener('loadedmetadata', this.onImageLoad);
    prev.removeEventListener('resize', this.onImageLoad);
    this.observer?.unobserve(this.observed || prev);
    this.img = el;
    this.observed = el;
    el.addEventListener('load', this.onImageLoad);
    el.addEventListener('loadedmetadata', this.onImageLoad);
    el.addEventListener('resize', this.onImageLoad);
    this.observer?.observe(el);
    if (this.active) this.sync();
  }

  currentTime() {
    return this.startTime ? (performance.now() - this.startTime) / 1000 : 0;
  }

  sync(timeSeconds = this.currentTime()) {
    if (!this.ctx) return false;
    const fw = this.img.offsetWidth;
    const fh = this.img.offsetHeight;
    if (fw < 2 || fh < 2) return false;

    const metrics = computeFrameMetrics(fw, fh, window.innerWidth, window.innerHeight);
    const prev = this.lastMetrics;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const backingW = Math.round(metrics.canvasW * dpr);
    const backingH = Math.round(metrics.canvasH * dpr);

    if (!prev || prev.canvasW !== metrics.canvasW || prev.canvasH !== metrics.canvasH || prev.bleed !== metrics.bleed) {
      this.canvas.style.left = `${-metrics.bleed}px`;
      this.canvas.style.top = `${-metrics.bleed}px`;
      this.canvas.style.width = `${metrics.canvasW}px`;
      this.canvas.style.height = `${metrics.canvasH}px`;
    }

    if (!prev || prev.uScale !== metrics.uScale) {
      this.dialog.style.setProperty('--frame-scale', metrics.uScale.toFixed(4));
      this.dialog.style.setProperty('--frame-bottom-offset', `${metrics.bottomOffset.toFixed(2)}px`);
    }

    if (this.canvas.width !== backingW || this.canvas.height !== backingH) {
      this.canvas.width = backingW;
      this.canvas.height = backingH;
    }

    this.lastMetrics = metrics;

    const g = this.ctx;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    g.filter = 'none';
    g.clearRect(0, 0, metrics.canvasW, metrics.canvasH);
    renderChristmasFrame(g, metrics, timeSeconds);
    return true;
  }

  start() {
    this.active = true;
    this.startTime = performance.now();
    this.sync(0);
    if (this.reducedMotion || this.rafId) return;

    const tick = () => {
      if (!this.active || !this.dialog.open) {
        this.rafId = 0;
        return;
      }
      this.sync(this.currentTime());
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stop() {
    this.active = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  dispose() {
    this.stop();
    window.removeEventListener('resize', this.onResize);
    this.img.removeEventListener('load', this.onImageLoad);
    this.img.removeEventListener('loadedmetadata', this.onImageLoad);
    this.img.removeEventListener('resize', this.onImageLoad);
    this.observer?.disconnect();
    this.observer = null;
  }
}
