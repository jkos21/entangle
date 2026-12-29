import React from 'react';
import type { AnatomyCalloutSpec, MathAccent } from '../types/experiments';

export interface AnatomyOverlayProps {
  isOpen: boolean;
  callouts: AnatomyCalloutSpec[];
}

const ACCENT_CLASSES: Record<MathAccent, { dot: string; border: string; title: string }> = {
  cyan: {
    dot: 'bg-cyan-400',
    border: 'border-cyan-400/45',
    title: 'text-cyan-200',
  },
  purple: {
    dot: 'bg-purple-400',
    border: 'border-purple-400/45',
    title: 'text-purple-200',
  },
  amber: {
    dot: 'bg-amber-400',
    border: 'border-amber-400/45',
    title: 'text-amber-200',
  },
  emerald: {
    dot: 'bg-emerald-400',
    border: 'border-emerald-400/45',
    title: 'text-emerald-200',
  },
  rose: {
    dot: 'bg-rose-400',
    border: 'border-rose-400/45',
    title: 'text-rose-200',
  },
};

const AnatomyOverlay: React.FC<AnatomyOverlayProps> = ({ isOpen, callouts }) => {
  if (!isOpen || callouts.length === 0) {
    return null;
  }

  return (
    <div
      role="region"
      aria-label="Canvas visual labels"
      className="pointer-events-none absolute inset-0 z-15 overflow-hidden select-none"
    >
      {callouts.map((c) => {
        const style = ACCENT_CLASSES[c.accent];
        const placement = c.placement ?? 'below';
        const align = c.align ?? 'center';
        const alignClass =
          align === 'left'
            ? '-left-2'
            : align === 'right'
              ? '-right-2'
              : 'left-1/2 -translate-x-1/2';
        const badgePosClass = placement === 'above' ? 'bottom-3.5' : 'top-3.5';
        const tickPosClass =
          placement === 'above'
            ? 'bottom-0.5 -translate-x-1/2'
            : 'top-0.5 -translate-x-1/2';

        return (
          <div
            key={c.id}
            style={{ left: `${c.xPct}%`, top: `${c.yPct}%` }}
            className="absolute"
          >
            {/* Glowing anchor dot */}
            <span
              aria-hidden="true"
              className={`block h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_12px_rgba(255,255,255,0.85)] ${style.dot}`}
            />

            {/* Vertical connector tick */}
            <span
              aria-hidden="true"
              className={`absolute left-0 h-3 w-px bg-white/60 ${tickPosClass}`}
            />

            {/* Callout badge */}
            <div
              className={`absolute ${badgePosClass} ${alignClass} w-max max-w-[165px] sm:max-w-[215px] rounded-xl border ${style.border} bg-neutral-950/90 px-2.5 py-1.5 backdrop-blur-md shadow-[0_10px_28px_rgba(0,0,0,0.8)]`}
            >
              <div className={`text-[11px] font-semibold leading-tight ${style.title}`}>
                {c.title}
              </div>
              <div className="mt-0.5 text-[10px] leading-snug text-neutral-200">
                {c.detail}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default AnatomyOverlay;
