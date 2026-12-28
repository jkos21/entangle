import React, { useEffect, useRef } from 'react';
import { Trash2 } from 'lucide-react';

export interface DetectorHitPoint {
  y: number;
  bornAt: number;
}

interface DetectorHistogramProps {
  profileRef: React.RefObject<Float32Array | null>;
  histogramRef: React.RefObject<Uint32Array | null>;
  recentHitsRef: React.RefObject<DetectorHitPoint[]>;
  redrawRef: React.RefObject<(() => void) | null>;
  totalHits: number;
  isTunneling: boolean;
  onClear: () => void;
}

const DetectorHistogram: React.FC<DetectorHistogramProps> = ({
  profileRef,
  histogramRef,
  recentHitsRef,
  redrawRef,
  totalHits,
  isTunneling,
  onClear,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawFnRef = useRef<() => void>(() => {});
  const isTunnelingRef = useRef(isTunneling);

  useEffect(() => {
    isTunnelingRef.current = isTunneling;
    drawFnRef.current();
  }, [isTunneling, totalHits]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.floor(rect.width));
      const h = Math.max(1, Math.floor(rect.height));
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const draw = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.width / dpr;
      const h = canvas.height / dpr;
      if (w <= 2 || h <= 2) return;

      ctx.clearRect(0, 0, w, h);

      const accentMain = isTunnelingRef.current ? '251, 191, 36' : '34, 211, 238';
      const accentSoft = isTunnelingRef.current ? '245, 158, 11' : '56, 189, 248';
      const dotStripW = Math.max(14, Math.min(26, w * 0.24));
      const plotX = dotStripW + 4;
      const plotW = Math.max(12, w - plotX - 4);

      // Subtle guide rail separating particle impact plate and histogram bars
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.10)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(dotStripW + 0.5, 0);
      ctx.lineTo(dotStripW + 0.5, h);
      ctx.stroke();

      // Subtle center tick on detector plate
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.beginPath();
      ctx.moveTo(0, h * 0.5);
      ctx.lineTo(w, h * 0.5);
      ctx.stroke();

      // 80-bin live accumulated histogram bars
      const hist = histogramRef.current;
      if (hist && hist.length > 0) {
        let maxBin = 1;
        for (let i = 0; i < hist.length; i += 1) {
          if (hist[i] > maxBin) maxBin = hist[i];
        }
        const binH = h / hist.length;
        ctx.fillStyle = `rgba(${accentSoft}, 0.48)`;
        for (let i = 0; i < hist.length; i += 1) {
          const val = hist[i];
          if (val === 0) continue;
          const frac = val / maxBin;
          const barW = frac * plotW;
          const yTop = i * binH;
          ctx.fillRect(plotX, yTop, barW, Math.max(1, binH - 0.6));
        }
      }

      // Smooth theoretical normalized |ψ(x_det, y)|² envelope curve
      const profile = profileRef.current;
      if (profile && profile.length > 1) {
        ctx.save();
        ctx.beginPath();
        for (let i = 0; i < profile.length; i += 1) {
          const y = (i / (profile.length - 1)) * h;
          const x = plotX + Math.min(1, Math.max(0, profile[i])) * plotW;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = `rgba(${accentMain}, 0.92)`;
        ctx.lineWidth = 1.6;
        ctx.shadowColor = `rgba(${accentMain}, 0.65)`;
        ctx.shadowBlur = 6;
        ctx.stroke();

        // Subtle fill under curve
        ctx.lineTo(plotX, h);
        ctx.lineTo(plotX, 0);
        ctx.closePath();
        ctx.shadowBlur = 0;
        const grad = ctx.createLinearGradient(plotX, 0, plotX + plotW, 0);
        grad.addColorStop(0, `rgba(${accentMain}, 0.04)`);
        grad.addColorStop(1, `rgba(${accentMain}, 0.16)`);
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.restore();
      }

      // Recent quantized Born-rule particle impact dots on the vertical plate
      const hits = recentHitsRef.current;
      if (hits && hits.length > 0) {
        const now = performance.now();
        for (let i = 0; i < hits.length; i += 1) {
          const hit = hits[i];
          const ageSec = (now - hit.bornAt) * 0.001;
          const flash = Math.max(0, 1 - ageSec / 0.85);
          const alpha = 0.24 + flash * 0.72;
          // Deterministic horizontal scatter across the narrow impact strip
          const scatter = (((i * 73 + 19) % 100) / 100) * (dotStripW - 6) + 3;
          const y = hit.y * h;
          const r = 1.15 + flash * 1.45;

          ctx.fillStyle =
            flash > 0.25
              ? `rgba(255, 252, 235, ${alpha})`
              : `rgba(${accentMain}, ${alpha})`;
          ctx.beginPath();
          ctx.arc(scatter, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    drawFnRef.current = draw;
    redrawRef.current = draw;

    const ro = new ResizeObserver(() => {
      resize();
      draw();
    });
    ro.observe(container);
    resize();
    draw();

    return () => {
      ro.disconnect();
      if (redrawRef.current === draw) {
        redrawRef.current = null;
      }
    };
  }, [histogramRef, profileRef, recentHitsRef, redrawRef]);

  return (
    <aside
      aria-label="Particle detector plate and live histogram"
      className="pointer-events-auto absolute inset-y-0 right-0 z-10 flex w-[74px] flex-col border-l border-white/15 bg-neutral-950/68 backdrop-blur-md sm:w-[104px] lg:w-[128px]"
    >
      <div className="flex shrink-0 items-center justify-between gap-1 border-b border-white/10 px-1.5 py-1.5 sm:px-2">
        <div className="min-w-0 leading-tight">
          <div className="truncate text-[9px] font-semibold uppercase tracking-wider text-neutral-400 sm:text-[10px]">
            <span className="sm:hidden">Hits</span>
            <span className="hidden sm:inline">Detector</span>
          </div>
          <div
            className={`font-mono text-[11px] font-bold tabular-nums sm:text-xs ${
              isTunneling ? 'text-amber-300' : 'text-cyan-300'
            }`}
          >
            {totalHits.toLocaleString()}
          </div>
        </div>
        <button
          type="button"
          onClick={onClear}
          title="Clear detector histogram"
          aria-label="Clear detector histogram"
          className="flex min-h-8 min-w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-neutral-300 transition-colors hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-cyan-400 sm:min-h-9 sm:min-w-9"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      <div ref={containerRef} className="relative min-h-0 flex-1 overflow-hidden">
        <canvas
          ref={canvasRef}
          className="block h-full w-full"
          aria-hidden="true"
        />
      </div>

      <div className="hidden shrink-0 items-center justify-between border-t border-white/10 px-2 py-1 text-[9px] text-neutral-400 sm:flex">
        <span className="truncate">80 bins</span>
        <span className={isTunneling ? 'text-amber-300/90' : 'text-cyan-300/90'}>
          |ψ|² curve
        </span>
      </div>
    </aside>
  );
};

export default DetectorHistogram;
