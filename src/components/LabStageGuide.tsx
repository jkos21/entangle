import React, { useState } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  Lightbulb,
  ListChecks,
  X,
} from 'lucide-react';
import type { MathAccent, MissionStepSpec } from '../types/experiments';

export interface LabStageGuideProps {
  accent: MathAccent;
  narratorHeadline: string;
  narratorText: string;
  steps: MissionStepSpec[];
}

const ACCENT_STYLES: Record<
  MathAccent,
  { icon: string; badge: string; activeStep: string; ahaBox: string; restore: string }
> = {
  cyan: {
    icon: 'text-cyan-300',
    badge: 'border-cyan-400/35 bg-cyan-500/12 text-cyan-100 hover:bg-cyan-500/20',
    activeStep: 'border-cyan-400/55 bg-cyan-500/20 text-cyan-100',
    ahaBox: 'border-cyan-400/35 bg-cyan-950/40 text-cyan-100',
    restore: 'border-cyan-400/40 bg-neutral-950/88 text-cyan-200 hover:bg-cyan-950/70',
  },
  purple: {
    icon: 'text-purple-300',
    badge: 'border-purple-400/35 bg-purple-500/12 text-purple-100 hover:bg-purple-500/20',
    activeStep: 'border-purple-400/55 bg-purple-500/20 text-purple-100',
    ahaBox: 'border-purple-400/35 bg-purple-950/40 text-purple-100',
    restore: 'border-purple-400/40 bg-neutral-950/88 text-purple-200 hover:bg-purple-950/70',
  },
  amber: {
    icon: 'text-amber-300',
    badge: 'border-amber-400/35 bg-amber-500/12 text-amber-100 hover:bg-amber-500/20',
    activeStep: 'border-amber-400/55 bg-amber-500/20 text-amber-100',
    ahaBox: 'border-amber-400/35 bg-amber-950/40 text-amber-100',
    restore: 'border-amber-400/40 bg-neutral-950/88 text-amber-200 hover:bg-amber-950/70',
  },
  emerald: {
    icon: 'text-emerald-300',
    badge: 'border-emerald-400/35 bg-emerald-500/12 text-emerald-100 hover:bg-emerald-500/20',
    activeStep: 'border-emerald-400/55 bg-emerald-500/20 text-emerald-100',
    ahaBox: 'border-emerald-400/35 bg-emerald-950/40 text-emerald-100',
    restore: 'border-emerald-400/40 bg-neutral-950/88 text-emerald-200 hover:bg-emerald-950/70',
  },
  rose: {
    icon: 'text-rose-300',
    badge: 'border-rose-400/35 bg-rose-500/12 text-rose-100 hover:bg-rose-500/20',
    activeStep: 'border-rose-400/55 bg-rose-500/20 text-rose-100',
    ahaBox: 'border-rose-400/35 bg-rose-950/40 text-rose-100',
    restore: 'border-rose-400/40 bg-neutral-950/88 text-rose-200 hover:bg-rose-950/70',
  },
};

const LabStageGuide: React.FC<LabStageGuideProps> = ({
  accent,
  narratorHeadline,
  narratorText,
  steps,
}) => {
  const [isDismissed, setIsDismissed] = useState(false);
  const [isMissionsOpen, setIsMissionsOpen] = useState(false);
  const [selectedStepIdx, setSelectedStepIdx] = useState(0);

  const style = ACCENT_STYLES[accent];
  const completedCount = steps.filter((s) => s.isComplete).length;
  const allComplete = steps.length > 0 && completedCount === steps.length;
  const safeIdx = Math.min(Math.max(0, selectedStepIdx), Math.max(0, steps.length - 1));
  const activeStep = steps[safeIdx];

  if (isDismissed) {
    return (
      <div className="pointer-events-none relative z-25 h-0 w-full shrink-0">
        <button
          type="button"
          onClick={() => setIsDismissed(false)}
          className={`pointer-events-auto absolute top-2 left-1/2 -translate-x-1/2 inline-flex min-h-7 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium backdrop-blur-md shadow-[0_6px_18px_rgba(0,0,0,0.65)] transition-colors focus-visible:outline-2 focus-visible:outline-cyan-400 ${style.restore}`}
        >
          <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Show Guide</span>
        </button>
      </div>
    );
  }

  return (
    <section
      aria-label="Live explanation and guided mini-missions"
      className="z-20 shrink-0 border-b border-white/10 bg-neutral-950/90 px-2.5 py-1.5 backdrop-blur-md sm:px-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-start gap-2 sm:items-center">
          <Lightbulb
            className={`mt-0.5 h-3.5 w-3.5 shrink-0 sm:mt-0 ${style.icon}`}
            aria-hidden="true"
          />
          <p className="min-w-0 text-[11px] sm:text-xs leading-snug text-neutral-300 line-clamp-2 sm:line-clamp-1">
            <strong className="font-semibold text-white">{narratorHeadline}:</strong>{' '}
            {narratorText}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {steps.length > 0 && (
            <button
              type="button"
              aria-expanded={isMissionsOpen}
              onClick={() => setIsMissionsOpen((prev) => !prev)}
              className={`inline-flex min-h-7 sm:min-h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2 sm:px-2.5 text-[11px] font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-cyan-400 ${
                allComplete
                  ? 'border-emerald-400/45 bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/30'
                  : style.badge
              }`}
            >
              <ListChecks className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden min-[400px]:inline">Try This ·</span>
              <span className="font-mono tabular-nums">
                {completedCount}/{steps.length}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsDismissed(true)}
            aria-label="Hide live guide"
            className="flex min-h-7 min-w-7 cursor-pointer items-center justify-center rounded-lg border border-transparent text-neutral-400 transition-colors hover:border-white/10 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-cyan-400"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {isMissionsOpen && activeStep && (
        <div className="mt-1.5 rounded-xl border border-white/12 bg-black/60 p-2.5 space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {steps.map((step, idx) => {
              const selected = idx === safeIdx;
              return (
                <button
                  key={step.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setSelectedStepIdx(idx)}
                  className={`inline-flex min-h-7 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-cyan-400 ${
                    selected
                      ? style.activeStep
                      : step.isComplete
                        ? 'border-emerald-400/30 bg-emerald-500/12 text-emerald-200 hover:bg-emerald-500/20'
                        : 'border-white/10 bg-white/[0.03] text-neutral-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {step.isComplete ? (
                    <CheckCircle2
                      className="h-3.5 w-3.5 shrink-0 text-emerald-300"
                      aria-hidden="true"
                    />
                  ) : (
                    <span className="font-mono text-[10px] opacity-75">{idx + 1}.</span>
                  )}
                  <span>{step.title}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="text-xs leading-relaxed text-neutral-200">
                {activeStep.prompt}
              </p>

              {activeStep.isComplete && (
                <p
                  className={`rounded-lg border px-2.5 py-1.5 text-[11px] leading-relaxed ${style.ahaBox}`}
                >
                  <strong className="font-semibold">Aha!</strong> {activeStep.aha}
                </p>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {!activeStep.isComplete ? (
                <button
                  type="button"
                  onClick={activeStep.onAutoApply}
                  className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-3 text-[11px] font-semibold text-white transition-colors hover:bg-white/18 focus-visible:outline-2 focus-visible:outline-cyan-400"
                >
                  Set for me: {activeStep.autoApplyLabel}
                </button>
              ) : (
                safeIdx < steps.length - 1 && (
                  <button
                    type="button"
                    onClick={() => setSelectedStepIdx(safeIdx + 1)}
                    className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-lg border border-emerald-400/40 bg-emerald-500/20 px-3 text-[11px] font-semibold text-emerald-100 transition-colors hover:bg-emerald-500/30 focus-visible:outline-2 focus-visible:outline-emerald-400"
                  >
                    <span>Next Step</span>
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

export default LabStageGuide;
