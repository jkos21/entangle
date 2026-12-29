import React, { useEffect, useRef } from 'react';
import { ArrowUpRight } from 'lucide-react';
import type { ExperimentId } from '../types/experiments';

export interface InstrumentPreviewProps {
  experimentId: ExperimentId;
  instrumentTitle: string;
  onLaunch: () => void;
}

interface PreviewMeta {
  ariaLabel: string;
  hudTag: string;
  accentClass: string;
  badgeText: string;
}

const PREVIEW_META: Record<ExperimentId, PreviewMeta> = {
  'kerr-lensing': {
    ariaLabel:
      'Animated Boyer-Lindquist schematic showing an asymmetric Kerr black hole shadow, photon ring, Doppler-beamed accretion arc, and curved null geodesic rays.',
    hudTag: 'RK4 NULL GEODESICS · #version 300 es',
    accentClass: 'text-cyan-300 border-cyan-400/30 bg-cyan-950/60',
    badgeText: 'a* = 0.94 · Equatorial Slice',
  },
  'quantum-wave': {
    ariaLabel:
      'Animated 2D double-slit wave-packet schematic showing coherent cylindrical wavefront interference, a barrier with two slits, and a Born-rule detector interference pattern with discrete particle hits.',
    hudTag: '2D TDSE FDTD · Rust/WASM',
    accentClass: 'text-purple-300 border-purple-400/30 bg-purple-950/60',
    badgeText: 'η = 0.00 · Born |ψ|² Profile',
  },
  'bell-chsh': {
    ariaLabel:
      'Animated Bell inequality schematic showing an EPR singlet source emitting counter-propagating spin pairs toward Alice and Bob rotatable Stern-Gerlach analyzer rings with coincidence correlation arc.',
    hudTag: 'CHSH MONTE CARLO · Rust/WASM',
    accentClass: 'text-emerald-300 border-emerald-400/30 bg-emerald-950/60',
    badgeText: '|S| = 2√2 · Werner |Ψ⁻⟩',
  },
  'special-relativity': {
    ariaLabel:
      'Animated special relativity schematic showing forward relativistic aberration compressing starfield rings into a cyan headlight cone alongside contracted frame markers and proper time dilation.',
    hudTag: 'LORENTZ KINEMATICS · #version 300 es',
    accentClass: 'text-amber-300 border-amber-400/30 bg-amber-950/60',
    badgeText: 'β = 0.90c · γ = 2.29',
  },
};

function drawReticle(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  color: string,
) {
  const pad = 10;
  const len = 10;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  // Top-left
  ctx.moveTo(pad, pad + len);
  ctx.lineTo(pad, pad);
  ctx.lineTo(pad + len, pad);
  // Top-right
  ctx.moveTo(w - pad - len, pad);
  ctx.lineTo(w - pad, pad);
  ctx.lineTo(w - pad, pad + len);
  // Bottom-left
  ctx.moveTo(pad, h - pad - len);
  ctx.lineTo(pad, h - pad);
  ctx.lineTo(pad + len, h - pad);
  // Bottom-right
  ctx.moveTo(w - pad - len, h - pad);
  ctx.lineTo(w - pad, h - pad);
  ctx.lineTo(w - pad, h - pad - len);
  ctx.stroke();
  ctx.restore();
}

function drawGrid(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const step = 28;
  ctx.save();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.07)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = step; x < w; x += step) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, h);
  }
  for (let y = step; y < h; y += step) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(w, y + 0.5);
  }
  ctx.stroke();
  ctx.restore();
}

function drawKerrSchematic(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
) {
  // Background radial depth
  const bg = ctx.createRadialGradient(w * 0.5, h * 0.5, 10, w * 0.5, h * 0.5, Math.max(w, h) * 0.65);
  bg.addColorStop(0, '#0b1324');
  bg.addColorStop(0.55, '#060a14');
  bg.addColorStop(1, '#04060c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  drawGrid(ctx, w, h);

  const cx = w * 0.49;
  const cy = h * 0.52;
  const unit = Math.min(w, h) * 0.14;

  // Polar Boyer-Lindquist coordinate rings
  ctx.save();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.12)';
  ctx.lineWidth = 1;
  for (const mult of [1.5, 2.25, 3.0]) {
    ctx.beginPath();
    ctx.arc(cx, cy, unit * mult, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // Ergosphere dashed ellipse (flattened oblate spheroid projection)
  ctx.save();
  ctx.strokeStyle = 'rgba(129, 140, 248, 0.45)';
  ctx.lineWidth = 1.25;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.ellipse(cx + unit * 0.08, cy, unit * 1.48, unit * 1.18, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Doppler-beamed accretion arc (prograde approaching cyan-white left, receding amber right)
  ctx.save();
  ctx.lineCap = 'round';
  const diskRx = unit * 2.55;
  const diskRy = unit * 0.72;
  const diskGrad = ctx.createLinearGradient(cx - diskRx, cy, cx + diskRx, cy);
  diskGrad.addColorStop(0, 'rgba(224, 242, 254, 0.95)');
  diskGrad.addColorStop(0.24, 'rgba(34, 211, 238, 0.85)');
  diskGrad.addColorStop(0.55, 'rgba(251, 191, 36, 0.5)');
  diskGrad.addColorStop(1, 'rgba(234, 88, 12, 0.25)');

  // Outer glow arc
  ctx.strokeStyle = diskGrad;
  ctx.globalAlpha = 0.28;
  ctx.lineWidth = unit * 0.42;
  ctx.beginPath();
  ctx.ellipse(cx, cy, diskRx, diskRy, -0.06, 0, Math.PI * 2);
  ctx.stroke();

  // Core luminous ring
  ctx.globalAlpha = 0.88;
  ctx.lineWidth = unit * 0.14;
  ctx.beginPath();
  ctx.ellipse(cx, cy, diskRx * 0.88, diskRy * 0.84, -0.06, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // 7 animated equatorial null-geodesic rays entering from the left
  const raySpecs = [
    { b: -2.4, kind: 'escaped' as const, bend: 0.95 },
    { b: -1.75, kind: 'escaped' as const, bend: 1.4 },
    { b: -1.2, kind: 'ring' as const, bend: 1.9 },
    { b: -0.55, kind: 'captured' as const, bend: 0.8 },
    { b: 0.42, kind: 'captured' as const, bend: -0.7 },
    { b: 1.38, kind: 'ring' as const, bend: -1.8 },
    { b: 2.25, kind: 'escaped' as const, bend: -1.05 },
  ];

  const pulse = (t * 0.55) % 1;

  for (let i = 0; i < raySpecs.length; i++) {
    const ray = raySpecs[i];
    const startX = 12;
    const startY = cy + ray.b * unit * 0.95;

    ctx.save();
    const color =
      ray.kind === 'captured'
        ? 'rgba(244, 63, 94, 0.72)'
        : ray.kind === 'ring'
          ? 'rgba(251, 191, 36, 0.9)'
          : 'rgba(56, 189, 248, 0.7)';

    ctx.strokeStyle = color;
    ctx.lineWidth = ray.kind === 'ring' ? 1.8 : 1.25;
    ctx.beginPath();

    const samples = 48;
    let tipX = startX;
    let tipY = startY;
    const tipIndex = Math.floor(((pulse + i * 0.13) % 1) * (samples - 1));

    for (let s = 0; s <= samples; s++) {
      const u = s / samples;
      let px: number;
      let py: number;

      if (ray.kind === 'captured') {
        px = startX + (cx - unit * 0.35 - startX) * u;
        const curve = Math.pow(u, 1.8) * (cy - startY);
        const swirl = Math.sin(u * Math.PI) * ray.bend * unit * 0.32;
        py = startY + curve + swirl * (1 - u * 0.65);
      } else if (ray.kind === 'ring') {
        const sign = ray.b < 0 ? -1 : 1;
        const rad = unit * 1.18;
        const theta0 = sign < 0 ? -Math.PI * 0.5 : Math.PI * 0.5;
        const entryX = cx + Math.cos(theta0) * rad;
        const entryY = cy + Math.sin(theta0) * rad * 0.96;
        if (u < 0.44) {
          const v = u / 0.44;
          const inv = 1 - v;
          const c1x = startX + (entryX - startX) * 0.45;
          const c1y = startY;
          const c2x = entryX - unit * 1.1;
          const c2y = entryY;
          px =
            inv * inv * inv * startX +
            3 * inv * inv * v * c1x +
            3 * inv * v * v * c2x +
            v * v * v * entryX;
          py =
            inv * inv * inv * startY +
            3 * inv * inv * v * c1y +
            3 * inv * v * v * c2y +
            v * v * v * entryY;
        } else {
          const v = (u - 0.44) / 0.56;
          const angle = theta0 + (sign < 0 ? 1 : -1) * v * Math.PI * 1.6;
          const rOrb = unit * (1.18 - v * 0.08 + 0.03 * Math.sin(v * Math.PI * 2));
          px = cx + Math.cos(angle) * rOrb;
          py = cy + Math.sin(angle) * rOrb * 0.96;
        }
      } else {
        px = startX + (w - 14 - startX) * u;
        const deflection = Math.exp(-Math.pow((u - 0.52) / 0.22, 2)) * ray.bend * unit * 0.65;
        py = startY + deflection + Math.pow(Math.max(0, u - 0.48), 1.4) * ray.bend * unit * 0.55;
      }

      if (s === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);

      if (s === tipIndex) {
        tipX = px;
        tipY = py;
      }
    }
    ctx.stroke();

    // Animated photon packet bead
    ctx.fillStyle = ray.kind === 'captured' ? '#fb7185' : ray.kind === 'ring' ? '#fde68a' : '#e0f2fe';
    ctx.shadowColor = ctx.fillStyle;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(tipX, tipY, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Asymmetric D-shaped Kerr shadow & critical photon ring (b_crit+ flattened on left prograde side)
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i <= 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const flatLeft = Math.cos(a) < 0 ? 0.8 + 0.2 * (1 + Math.cos(a)) : 1.04;
    const r = unit * 1.06 * flatLeft;
    const x = cx + unit * 0.08 + Math.cos(a) * r;
    const y = cy + Math.sin(a) * unit * 1.02;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = '#020307';
  ctx.fill();
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
  ctx.lineWidth = 1.6;
  ctx.shadowColor = 'rgba(251, 191, 36, 0.65)';
  ctx.shadowBlur = 10;
  ctx.stroke();
  ctx.restore();

  // Monospace engineering callouts
  ctx.save();
  ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  ctx.fillStyle = 'rgba(226, 232, 240, 0.82)';
  ctx.textAlign = 'left';
  ctx.fillText('r₊ = 0.67 rₛ', 22, h - 32);
  ctx.fillStyle = 'rgba(34, 211, 238, 0.88)';
  ctx.fillText('r_ISCO⁺ = 1.01 rₛ', 22, h - 18);

  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(251, 191, 36, 0.85)';
  ctx.fillText('b_crit⁻ / b_crit⁺', w - 22, h - 18);
  ctx.restore();

  drawReticle(ctx, w, h, 'rgba(34, 211, 238, 0.42)');
}

function drawQuantumSchematic(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
) {
  const bg = ctx.createRadialGradient(w * 0.56, h * 0.5, 10, w * 0.5, h * 0.5, Math.max(w, h) * 0.7);
  bg.addColorStop(0, '#130b24');
  bg.addColorStop(0.58, '#070612');
  bg.addColorStop(1, '#04050b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  drawGrid(ctx, w, h);

  const barrierX = w * 0.42;
  const screenX = w * 0.8;
  const slitOffset = Math.min(h * 0.16, 40);
  const slitHalf = Math.min(h * 0.045, 11);
  const s1Y = h * 0.5 - slitOffset;
  const s2Y = h * 0.5 + slitOffset;
  const phase = t * 2.2;

  // Incident plane-wave packet approaching the barrier from the left
  ctx.save();
  for (let i = 0; i < 6; i++) {
    const waveX = ((phase * 14 + i * 26) % (barrierX - 28)) + 16;
    const env = Math.sin(((waveX - 16) / (barrierX - 28)) * Math.PI);
    ctx.strokeStyle = `rgba(167, 139, 250, ${0.18 + env * 0.48})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(waveX, h * 0.24);
    ctx.lineTo(waveX, h * 0.76);
    ctx.stroke();
  }
  ctx.restore();

  // Dual coherent cylindrical wavefronts emerging from the two slits
  ctx.save();
  ctx.beginPath();
  ctx.rect(barrierX + 4, 0, Math.max(0, screenX - barrierX - 4), h);
  ctx.clip();

  const maxR = Math.hypot(screenX - barrierX, h * 0.55);
  const spacing = 20;
  const rStart = ((phase * 14) % spacing + spacing) % spacing;
  for (let r = rStart; r < maxR; r += spacing) {
    if (r <= 0.5) continue;
    const alpha = Math.max(0.06, 0.55 * (1 - r / maxR));
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = `rgba(192, 132, 252, ${alpha})`;
    ctx.beginPath();
    ctx.arc(barrierX, s1Y, r, -Math.PI * 0.48, Math.PI * 0.48);
    ctx.stroke();

    ctx.strokeStyle = `rgba(56, 189, 248, ${alpha * 0.9})`;
    ctx.beginPath();
    ctx.arc(barrierX, s2Y, r, -Math.PI * 0.48, Math.PI * 0.48);
    ctx.stroke();
  }
  ctx.restore();

  // Double-slit barrier wall
  ctx.save();
  ctx.fillStyle = '#1e293b';
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.35)';
  ctx.lineWidth = 1;
  const bw = 8;
  const segments: Array<[number, number]> = [
    [16, s1Y - slitHalf],
    [s1Y + slitHalf, s2Y - slitHalf],
    [s2Y + slitHalf, h - 16],
  ];
  for (const [y0, y1] of segments) {
    if (y1 > y0) {
      ctx.fillRect(barrierX - bw / 2, y0, bw, y1 - y0);
      ctx.strokeRect(barrierX - bw / 2, y0, bw, y1 - y0);
    }
  }
  ctx.restore();

  // Detector screen vertical axis
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(screenX, 18);
  ctx.lineTo(screenX, h - 18);
  ctx.stroke();

  // Live Born-rule |psi(y)|^2 interference envelope plotted to the right of the detector
  const profileMaxW = w - screenX - 18;
  ctx.beginPath();
  ctx.moveTo(screenX, 20);
  for (let y = 20; y <= h - 20; y += 2) {
    const yn = (y - h * 0.5) / (h * 0.38);
    const envelope = Math.exp(-yn * yn * 1.9);
    const fringes = Math.cos(yn * 7.5) ** 2;
    const prob = envelope * (0.08 + 0.92 * fringes);
    ctx.lineTo(screenX + prob * profileMaxW, y);
  }
  ctx.lineTo(screenX, h - 20);
  ctx.closePath();

  const fillGrad = ctx.createLinearGradient(screenX, 0, screenX + profileMaxW, 0);
  fillGrad.addColorStop(0, 'rgba(192, 132, 252, 0.22)');
  fillGrad.addColorStop(1, 'rgba(34, 211, 238, 0.55)');
  ctx.fillStyle = fillGrad;
  ctx.fill();

  ctx.strokeStyle = 'rgba(216, 180, 254, 0.92)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let y = 20; y <= h - 20; y += 2) {
    const yn = (y - h * 0.5) / (h * 0.38);
    const envelope = Math.exp(-yn * yn * 1.9);
    const fringes = Math.cos(yn * 7.5) ** 2;
    const prob = envelope * (0.08 + 0.92 * fringes);
    const px = screenX + prob * profileMaxW;
    if (y === 20) ctx.moveTo(px, y);
    else ctx.lineTo(px, y);
  }
  ctx.stroke();

  // Discrete single-quanta detector hits aligned to constructive interference maxima
  const hitCount = 26;
  const activeHit = Math.floor(t * 5) % hitCount;
  for (let i = 0; i < hitCount; i++) {
    const fringeIdx = ((i * 7) % 5) - 2;
    const jitter = Math.sin(i * 19.7 + 1.3) * 0.085;
    const yn = fringeIdx * 0.38 + jitter;
    const hy = h * 0.5 + yn * (h * 0.38);
    const isFresh = i === activeHit;
    ctx.fillStyle = isFresh ? '#fef08a' : i % 2 === 0 ? '#67e8f9' : '#d8b4fe';
    ctx.globalAlpha = isFresh ? 1 : 0.72;
    ctx.beginPath();
    ctx.arc(screenX + (i % 3 - 1) * 2.2, hy, isFresh ? 3 : 1.7, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Monospace engineering callouts
  ctx.save();
  ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(226, 232, 240, 0.82)';
  ctx.fillText('224×160 FDTD', 22, h - 32);
  ctx.fillStyle = 'rgba(192, 132, 252, 0.92)';
  ctx.fillText('V² + D² = 1', 22, h - 18);

  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(103, 232, 249, 0.86)';
  ctx.fillText('P(y) = |ψ|²', w - 22, h - 18);
  ctx.restore();

  drawReticle(ctx, w, h, 'rgba(192, 132, 252, 0.45)');
}

function drawBellSchematic(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
) {
  const bg = ctx.createRadialGradient(w * 0.5, h * 0.5, 10, w * 0.5, h * 0.5, Math.max(w, h) * 0.65);
  bg.addColorStop(0, '#091f1d');
  bg.addColorStop(0.55, '#050c12');
  bg.addColorStop(1, '#04060c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  drawGrid(ctx, w, h);

  const cx = w * 0.5;
  const cy = h * 0.52;
  const offset = Math.min(w * 0.30, 145);
  const aliceX = cx - offset;
  const bobX = cx + offset;
  const r = Math.min(h * 0.22, 34);

  // Beamline guide
  ctx.save();
  ctx.strokeStyle = 'rgba(52, 211, 153, 0.32)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(aliceX, cy);
  ctx.lineTo(bobX, cy);
  ctx.stroke();

  // Pulsing coincidence arc
  const arcPulse = 0.35 + 0.5 * Math.pow(0.5 + 0.5 * Math.sin(t * 2.6), 2);
  ctx.strokeStyle = `rgba(52, 211, 153, ${arcPulse.toFixed(2)})`;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(aliceX, cy - r * 0.6);
  ctx.quadraticCurveTo(cx, cy - r * 2.1, bobX, cy - r * 0.6);
  ctx.stroke();

  // Travelling counter-propagating spin packets
  for (let i = 0; i < 3; i++) {
    const phase = (t * 0.6 + i / 3) % 1;
    const dx = phase * (offset - r);
    const alpha = Math.sin(phase * Math.PI);
    ctx.fillStyle = `rgba(110, 231, 183, ${(0.85 * alpha).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(cx - dx, cy, 3.2, 0, Math.PI * 2);
    ctx.arc(cx + dx, cy, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // EPR Source diamond
  ctx.fillStyle = 'rgba(52, 211, 153, 0.9)';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 8);
  ctx.lineTo(cx + 8, cy);
  ctx.lineTo(cx, cy + 8);
  ctx.lineTo(cx - 8, cy);
  ctx.closePath();
  ctx.fill();

  // Analyzer rings & rotating needles
  const drawDial = (x: number, angle: number, color: string) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(x, cy, r, 0, Math.PI * 2);
    ctx.stroke();

    const nx = Math.sin(angle) * r * 0.8;
    const ny = -Math.cos(angle) * r * 0.8;
    ctx.strokeStyle = '#ecfeff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - nx, cy - ny);
    ctx.lineTo(x + nx, cy + ny);
    ctx.stroke();
    ctx.fillStyle = '#34d399';
    ctx.beginPath();
    ctx.arc(x + nx, cy + ny, 3.5, 0, Math.PI * 2);
    ctx.fill();
  };

  drawDial(aliceX, Math.sin(t * 0.5) * 0.35, 'rgba(34, 211, 238, 0.8)');
  drawDial(bobX, Math.PI / 4 + Math.cos(t * 0.45) * 0.25, 'rgba(52, 211, 153, 0.8)');
  ctx.restore();

  ctx.save();
  ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(226, 232, 240, 0.82)';
  ctx.fillText('Alice (a, a′)', 22, h - 32);
  ctx.fillStyle = 'rgba(52, 211, 153, 0.92)';
  ctx.fillText('E(Δθ) = −p cos Δθ', 22, h - 18);
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(251, 191, 36, 0.9)';
  ctx.fillText('CHSH |S| ≤ 2 < 2√2', w - 22, h - 18);
  ctx.restore();

  drawReticle(ctx, w, h, 'rgba(52, 211, 153, 0.45)');
}

function drawRelativitySchematic(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
) {
  const bg = ctx.createRadialGradient(w * 0.5, h * 0.5, 8, w * 0.5, h * 0.5, Math.max(w, h) * 0.65);
  bg.addColorStop(0, '#1e1609');
  bg.addColorStop(0.5, '#090b12');
  bg.addColorStop(1, '#04060c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  drawGrid(ctx, w, h);

  const cx = w * 0.5;
  const cy = h * 0.5;
  const baseR = Math.min(w, h) * 0.42;

  ctx.save();
  // Animated aberrated corridor rings rushing toward viewer
  for (let i = 0; i < 6; i++) {
    const z = (i / 6 + (t * 0.35) % (1 / 6));
    const radius = Math.pow(z, 1.85) * baseR * 1.45 + 6;
    const alpha = Math.sin(z * Math.PI) * 0.72;
    const rCol = Math.round(130 + 125 * (1 - z));
    const gCol = Math.round(220 - 45 * (1 - z));
    const bCol = Math.round(255 - 120 * (1 - z));
    ctx.strokeStyle = `rgba(${rCol}, ${gCol}, ${bCol}, ${alpha.toFixed(2)})`;
    ctx.lineWidth = 1.1 + z * 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Highlighted 90° rest-equator cone
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.arc(cx, cy, baseR * 0.48, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Forward velocity crosshair
  ctx.strokeStyle = 'rgba(253, 224, 71, 0.7)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(cx - 12, cy);
  ctx.lineTo(cx - 4, cy);
  ctx.moveTo(cx + 4, cy);
  ctx.lineTo(cx + 12, cy);
  ctx.moveTo(cx, cy - 12);
  ctx.lineTo(cx, cy - 4);
  ctx.moveTo(cx, cy + 4);
  ctx.lineTo(cx, cy + 12);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(251, 191, 36, 0.92)';
  ctx.fillText('θ½ = arccos(β) = 25.8°', 22, h - 32);
  ctx.fillStyle = 'rgba(226, 232, 240, 0.82)';
  ctx.fillText('L = L₀ / γ · Δt = γ Δτ', 22, h - 18);
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(103, 232, 249, 0.9)';
  ctx.fillText('D₊ = 4.36×', w - 22, h - 18);
  ctx.restore();

  drawReticle(ctx, w, h, 'rgba(251, 191, 36, 0.45)');
}

const InstrumentPreview: React.FC<InstrumentPreviewProps> = ({
  experimentId,
  instrumentTitle,
  onLaunch,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const meta = PREVIEW_META[experimentId];

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = 1;
    let height = 1;
    let rafId: number | null = null;
    let lastElapsed = prefersReduced ? 1.25 : 0;
    const start = performance.now();

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const nextW = Math.max(1, Math.floor(rect.width));
      const nextH = Math.max(1, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.floor(nextW * dpr);
      const targetH = Math.floor(nextH * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      width = nextW;
      height = nextH;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const drawFrame = (elapsedSec: number) => {
      const safeT = Math.max(0, elapsedSec);
      lastElapsed = safeT;
      if (experimentId === 'kerr-lensing') {
        drawKerrSchematic(ctx, width, height, safeT);
      } else if (experimentId === 'quantum-wave') {
        drawQuantumSchematic(ctx, width, height, safeT);
      } else if (experimentId === 'bell-chsh') {
        drawBellSchematic(ctx, width, height, safeT);
      } else {
        drawRelativitySchematic(ctx, width, height, safeT);
      }
    };

    resize();
    drawFrame(lastElapsed);

    const observer = new ResizeObserver(() => {
      resize();
      drawFrame(lastElapsed);
    });
    observer.observe(container);

    if (!prefersReduced) {
      const tick = (now: number) => {
        drawFrame(Math.max(0, (now - start) / 1000));
        rafId = window.requestAnimationFrame(tick);
      };
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      observer.disconnect();
    };
  }, [experimentId]);

  return (
    <div
      ref={containerRef}
      className="group relative w-full h-40 sm:h-44 lg:h-44 rounded-xl overflow-hidden border border-white/12 bg-[#04060c] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
    >
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={meta.ariaLabel}
        className="absolute inset-0 block w-full h-full"
      />

      <div className="pointer-events-none absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-black/65 border border-white/10 font-mono text-[10px] tracking-wide text-neutral-300 backdrop-blur-sm">
          {meta.hudTag}
        </span>
        <span
          className={`hidden sm:inline-flex items-center px-2 py-0.5 rounded-md border font-mono text-[10px] backdrop-blur-sm ${meta.accentClass}`}
        >
          {meta.badgeText}
        </span>
        <span
          className={`sm:hidden inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md border font-mono text-[10px] backdrop-blur-sm ${meta.accentClass}`}
        >
          Tap to open
          <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
        </span>
      </div>

      <button
        type="button"
        onClick={onLaunch}
        aria-label={`Open ${instrumentTitle} interactive canvas`}
        className="absolute inset-0 flex items-center justify-center bg-black/0 hover:bg-black/35 focus-visible:bg-black/40 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-cyan-400"
      >
        <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-black/75 border border-white/20 text-xs font-semibold text-white opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity backdrop-blur-md">
          Open Interactive Canvas
          <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
        </span>
      </button>
    </div>
  );
};

export default InstrumentPreview;
