import React, { useEffect, useId, useRef, useState } from 'react';
import { CircleHelp } from 'lucide-react';
import type { MathAccent } from '../types/experiments';

export interface HudMetricChipProps {
  label: string;
  value?: string;
  tooltip: string;
  accent?: MathAccent | 'neutral';
  align?: 'left' | 'right';
  className?: string;
}

const CHIP_STYLES: Record<MathAccent | 'neutral', { button: string; tipBorder: string; value: string }> = {
  neutral: {
    button: 'border-white/12 bg-neutral-950/76 text-neutral-200 hover:border-white/25 hover:bg-neutral-900/90',
    tipBorder: 'border-white/20',
    value: 'text-white',
  },
  cyan: {
    button: 'border-cyan-400/35 bg-neutral-950/78 text-cyan-200 hover:border-cyan-300/60 hover:bg-cyan-950/70',
    tipBorder: 'border-cyan-400/35',
    value: 'text-cyan-100',
  },
  purple: {
    button: 'border-purple-400/35 bg-purple-950/65 text-purple-200 hover:border-purple-300/60 hover:bg-purple-950/85',
    tipBorder: 'border-purple-400/35',
    value: 'text-purple-100',
  },
  amber: {
    button: 'border-amber-400/35 bg-neutral-950/78 text-amber-200 hover:border-amber-300/60 hover:bg-amber-950/70',
    tipBorder: 'border-amber-400/35',
    value: 'text-amber-100',
  },
  emerald: {
    button: 'border-emerald-400/35 bg-neutral-950/78 text-emerald-200 hover:border-emerald-300/60 hover:bg-emerald-950/70',
    tipBorder: 'border-emerald-400/35',
    value: 'text-emerald-100',
  },
  rose: {
    button: 'border-rose-400/35 bg-neutral-950/78 text-rose-200 hover:border-rose-300/60 hover:bg-rose-950/70',
    tipBorder: 'border-rose-400/35',
    value: 'text-rose-100',
  },
};

const HudMetricChip: React.FC<HudMetricChipProps> = ({
  label,
  value,
  tooltip,
  accent = 'neutral',
  align = 'left',
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const tipId = useId();
  const style = CHIP_STYLES[accent];

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  return (
    <div
      ref={rootRef}
      className={`pointer-events-auto relative inline-flex ${className}`}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-describedby={open ? tipId : undefined}
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex min-h-7 sm:min-h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1 text-[10px] sm:text-[11px] font-mono tabular-nums backdrop-blur-md transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 ${style.button}`}
      >
        <span className="truncate">{label}</span>
        {value !== undefined && (
          <strong className={`font-semibold whitespace-nowrap ${style.value}`}>
            {value}
          </strong>
        )}
        <CircleHelp className="h-3 w-3 shrink-0 opacity-65" aria-hidden="true" />
      </button>

      {open && (
        <div
          id={tipId}
          role="tooltip"
          className={`absolute top-full z-40 mt-1.5 w-60 max-w-[78vw] rounded-xl border ${style.tipBorder} bg-neutral-950/95 px-3 py-2 text-left font-sans text-[11px] leading-relaxed text-neutral-200 shadow-[0_12px_32px_rgba(0,0,0,0.8)] backdrop-blur-xl ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {tooltip}
        </div>
      )}
    </div>
  );
};

export default HudMetricChip;
