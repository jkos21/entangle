import React, { useEffect } from 'react';
import { X, Sigma } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import 'katex/dist/katex.min.css';
import katex from 'katex';
import type { MathAccent, MathCardSpec } from '../types/experiments';

const KaTeXBlock: React.FC<{ math: string }> = ({ math }) => {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!containerRef.current) return;
    katex.render(math, containerRef.current, {
      displayMode: true,
      throwOnError: false,
    });
  }, [math]);
  return <div ref={containerRef} />;
};

interface MathRevealProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle: string;
  cards: MathCardSpec[];
}

const ACCENT_STYLES: Record<
  MathAccent,
  { heading: string; border: string; noteBg: string; noteText: string; chip: string }
> = {
  cyan: {
    heading: 'text-cyan-300',
    border: 'border-cyan-500/25',
    noteBg: 'bg-cyan-950/35 border-cyan-500/25',
    noteText: 'text-cyan-200',
    chip: 'border-cyan-500/35 text-cyan-200 hover:bg-cyan-500/15',
  },
  purple: {
    heading: 'text-purple-300',
    border: 'border-purple-500/25',
    noteBg: 'bg-purple-950/35 border-purple-500/25',
    noteText: 'text-purple-200',
    chip: 'border-purple-500/35 text-purple-200 hover:bg-purple-500/15',
  },
  amber: {
    heading: 'text-amber-300',
    border: 'border-amber-500/25',
    noteBg: 'bg-amber-950/35 border-amber-500/25',
    noteText: 'text-amber-200',
    chip: 'border-amber-500/35 text-amber-200 hover:bg-amber-500/15',
  },
  emerald: {
    heading: 'text-emerald-300',
    border: 'border-emerald-500/25',
    noteBg: 'bg-emerald-950/35 border-emerald-500/25',
    noteText: 'text-emerald-200',
    chip: 'border-emerald-500/35 text-emerald-200 hover:bg-emerald-500/15',
  },
  rose: {
    heading: 'text-rose-300',
    border: 'border-rose-500/25',
    noteBg: 'bg-rose-950/35 border-rose-500/25',
    noteText: 'text-rose-200',
    chip: 'border-rose-500/35 text-rose-200 hover:bg-rose-500/15',
  },
};

const MathReveal: React.FC<MathRevealProps> = ({ isOpen, onClose, title, subtitle, cards }) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  return (
    <AnimatePresence initial={false}>
      {isOpen && (
        <motion.aside
          key="math-reveal-panel"
          role="complementary"
          aria-label={title}
          initial={{ opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 24 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className="fixed inset-x-0 bottom-0 z-40 max-h-[54dvh] flex flex-col bg-neutral-950/95 backdrop-blur-xl border-t border-white/15 rounded-t-3xl shadow-[0_-16px_48px_rgba(0,0,0,0.85)] lg:static lg:inset-auto lg:max-h-none lg:h-full lg:w-[400px] xl:w-[430px] lg:shrink-0 lg:rounded-none lg:border-t-0 lg:border-l lg:border-white/10 lg:shadow-none"
        >
          {/* Mobile grab handle */}
          <div className="lg:hidden flex justify-center pt-2.5 pb-1">
            <span className="w-10 h-1 rounded-full bg-white/25" aria-hidden="true" />
          </div>

          <header className="flex items-start justify-between gap-3 px-5 pt-3 pb-4 border-b border-white/10 shrink-0">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-cyan-300 text-xs font-semibold uppercase tracking-widest mb-1">
                <Sigma className="w-3.5 h-3.5" aria-hidden="true" />
                Live Equations
              </div>
              <h2 className="text-lg font-bold text-white leading-tight">{title}</h2>
              <p className="text-xs text-neutral-400 mt-0.5">{subtitle}</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close physics panel"
              className="min-w-11 min-h-11 -mr-2 flex items-center justify-center rounded-xl text-neutral-400 hover:text-white hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </header>

          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
            {cards.map((card) => {
              const style = ACCENT_STYLES[card.accent];
              return (
                <section
                  key={card.id}
                  className={`rounded-2xl bg-black/55 border ${style.border} p-4 space-y-3`}
                >
                  <h3 className={`text-sm font-semibold tracking-wide ${style.heading}`}>
                    {card.title}
                  </h3>
                  <p className="text-xs leading-relaxed text-neutral-300">{card.summary}</p>

                  <div className="rounded-xl bg-neutral-950/90 border border-white/10 px-3 py-2.5 overflow-x-auto text-center text-white text-sm">
                    <KaTeXBlock math={card.latex} />
                  </div>

                  {card.liveRows.length > 0 && (
                    <dl className="grid grid-cols-1 gap-1.5 text-xs">
                      {card.liveRows.map((row) => (
                        <div
                          key={row.label}
                          className={`flex items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 ${
                            row.highlight ? 'bg-white/10 text-white' : 'bg-white/[0.03] text-neutral-300'
                          }`}
                        >
                          <dt className="text-neutral-400">{row.label}</dt>
                          <dd className="font-mono font-semibold text-right whitespace-nowrap">
                            {row.value}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  )}

                  {card.note && (
                    <p className={`text-[11px] leading-relaxed rounded-lg border px-2.5 py-2 ${style.noteBg} ${style.noteText}`}>
                      {card.note}
                    </p>
                  )}

                  {card.actions && card.actions.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {card.actions.map((action) => (
                        <button
                          key={action.label}
                          type="button"
                          onClick={action.onApply}
                          className={`min-h-9 px-3 py-1.5 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${style.chip}`}
                        >
                          {action.label}
                        </button>
                      ))}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
};

export default MathReveal;
