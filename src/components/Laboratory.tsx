import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  ArrowRight,
  Atom,
  Beaker,
  Clock3,
  Link2,
  Orbit,
  Play,
  Rocket,
  X,
} from 'lucide-react';
import InstrumentPreview from './InstrumentPreview';
import { ensureWasm } from '../physics/wasmEngine';
import type { ExperimentId } from '../types/experiments';

export interface LastSessionRecord {
  exp: ExperimentId;
  preset: string | null;
}

export interface LaboratoryProps {
  onSelectExperiment: (id: ExperimentId, preset?: string) => void;
  lastSession?: LastSessionRecord | null;
}

interface PresetTile {
  id: string;
  label: string;
  params: string;
}

interface ExperimentSpec {
  id: ExperimentId;
  moduleCode: string;
  shortTitle: string;
  solverLabel: string;
  description: string;
  accentText: string;
  accentBorder: string;
  accentIconBg: string;
  accentRecent: string;
  launchButton: string;
  icon: React.ReactNode;
  specPills: string[];
  presets: PresetTile[];
}

const EXPERIMENTS: ExperimentSpec[] = [
  {
    id: 'kerr-lensing',
    moduleCode: 'MOD-01 · GR',
    shortTitle: 'Relativistic Spacetime',
    solverLabel: 'Black Holes & Pulsars',
    description:
      'Orbit a spinning black hole or ultra-fast pulsar. Watch extreme gravity bend starlight into halos, drag space itself, and supercharge glowing gas.',
    accentText: 'text-cyan-300',
    accentBorder: 'hover:border-cyan-400/50 focus-visible:outline-cyan-400',
    accentIconBg: 'bg-cyan-500/10 ring-cyan-400/25',
    accentRecent: 'border-cyan-400/45 bg-cyan-500/10',
    launchButton:
      'bg-cyan-400 text-slate-950 hover:bg-cyan-300 focus-visible:outline-cyan-300',
    icon: <Orbit className="w-5 h-5 text-cyan-300" aria-hidden="true" />,
    specPills: [
      'Light Bending',
      'Spin Drag (a*)',
      'Glowing Disk & Jets',
      'Slow-Mo Pulsar',
    ],
    presets: [
      {
        id: 'eht',
        label: 'EHT / Gargantua',
        params: '94% max spin · lopsided glowing ring',
      },
      {
        id: 'einstein-ring',
        label: 'Einstein Ring',
        params: 'Zero spin · starlight bent into a halo',
      },
      {
        id: 'quasar',
        label: 'Quasar Jets',
        params: '99% max spin · twin plasma beams',
      },
      {
        id: 'pulsar',
        label: 'Millisecond Pulsar',
        params: '300 spins/sec · slowed 500× to watch',
      },
    ],
  },
  {
    id: 'quantum-wave',
    moduleCode: 'MOD-02 · QM',
    shortTitle: 'Quantum Wave Lab',
    solverLabel: 'Wave-Particle Duality & Tunneling',
    description:
      'Fire quantum waves at double slits or solid energy walls. Spy on which slit a particle takes and watch wave stripes collapse into particle piles.',
    accentText: 'text-purple-300',
    accentBorder: 'hover:border-purple-400/50 focus-visible:outline-purple-400',
    accentIconBg: 'bg-purple-500/10 ring-purple-400/25',
    accentRecent: 'border-purple-400/45 bg-purple-500/10',
    launchButton:
      'bg-purple-400 text-slate-950 hover:bg-purple-300 focus-visible:outline-purple-300',
    icon: <Atom className="w-5 h-5 text-purple-300" aria-hidden="true" />,
    specPills: [
      'Wave vs. Particle',
      'Peek at Slits (η)',
      '1-Slit · 2-Slit · Wall',
      'Single-Particle Hits',
    ],
    presets: [
      {
        id: 'youngs',
        label: "Young's Interference",
        params: 'No peeking · random dots build wave stripes',
      },
      {
        id: 'decoherence',
        label: 'Partial Decoherence',
        params: '60% slit peek · stripes blur and fade',
      },
      {
        id: 'which-path',
        label: 'Which-Path Collapse',
        params: '100% peek · stripes collapse into 2 piles',
      },
      {
        id: 'tunneling',
        label: 'Sub-Barrier Tunneling',
        params: 'Wall taller than energy · wave ghosts through',
      },
    ],
  },
  {
    id: 'bell-chsh',
    moduleCode: 'MOD-03 · QI',
    shortTitle: "Bell's Inequality (CHSH)",
    solverLabel: 'Quantum Entanglement Test',
    description:
      'Send linked twin particles to Alice and Bob. Rotate their detectors to prove quantum entanglement beats any pre-agreed cheat sheet (|S| > 2).',
    accentText: 'text-emerald-300',
    accentBorder: 'hover:border-emerald-400/50 focus-visible:outline-emerald-400',
    accentIconBg: 'bg-emerald-500/10 ring-emerald-400/25',
    accentRecent: 'border-emerald-400/45 bg-emerald-500/10',
    launchButton:
      'bg-emerald-400 text-slate-950 hover:bg-emerald-300 focus-visible:outline-emerald-300',
    icon: <Link2 className="w-5 h-5 text-emerald-300" aria-hidden="true" />,
    specPills: [
      'Linked Twin Particles',
      'Classical ≤ 2 vs Quantum 2.83',
      'Drag Detector Rings',
      '50/50 Local Coin Flip',
    ],
    presets: [
      {
        id: 'tsirelson',
        label: 'Max Violation',
        params: 'Score |S| = 2.83 · breaks classical 2.00 limit',
      },
      {
        id: 'lhv-ceiling',
        label: 'Hidden-Var Test',
        params: 'Pre-agreed hidden rules · stuck at ≤ 2.00',
      },
      {
        id: 'anti-aligned',
        label: 'EPR Anti-Aligned',
        params: 'Same detector angle · 100% opposite twins',
      },
      {
        id: 'werner-threshold',
        label: 'Noise Threshold',
        params: '71% clean signal · right on the 2.00 tipping point',
      },
    ],
  },
  {
    id: 'special-relativity',
    moduleCode: 'MOD-04 · SR',
    shortTitle: 'Special Relativity',
    solverLabel: 'Near-Light-Speed Flight',
    description:
      'Fly up to 99.5% of light speed. Watch stars bunch ahead like a headlight, compare ground vs. ship clocks side-by-side, and fly the Twin Paradox.',
    accentText: 'text-amber-300',
    accentBorder: 'hover:border-amber-400/50 focus-visible:outline-amber-400',
    accentIconBg: 'bg-amber-500/10 ring-amber-400/25',
    accentRecent: 'border-amber-400/45 bg-amber-500/10',
    launchButton:
      'bg-amber-400 text-slate-950 hover:bg-amber-300 focus-visible:outline-amber-300',
    icon: <Rocket className="w-5 h-5 text-amber-300" aria-hidden="true" />,
    specPills: [
      'Time Slowdown (γ)',
      'Distance Squish',
      'Ground vs. Ship Clocks',
      'Twin Round-Trip',
    ],
    presets: [
      {
        id: 'headlight-cone',
        label: 'Starflight 0.90c',
        params: '90% light speed · time slows 2.3×',
      },
      {
        id: 'muon-transit',
        label: 'Muon Survival',
        params: '99.4% light speed · time slows 9.1×',
      },
      {
        id: 'terrell-gates',
        label: 'Frame Contraction',
        params: '85% light speed · side-by-side clocks',
      },
      {
        id: 'twin-paradox',
        label: 'Twin Paradox',
        params: '24-light-year trip · return younger than Earth',
      },
    ],
  },
];

const UPCOMING = [
  {
    code: 'MOD-05 · QED',
    title: 'Casimir Vacuum Fluctuations',
    desc: 'Radiation-pressure imbalance between parallel conducting plates scaling as 1/d⁴.',
  },
  {
    code: 'MOD-06 · GR',
    title: 'Gravitational Wave Inspiral',
    desc: 'Binary compact objects radiating quadrupole spacetime strain toward merger and ringdown.',
  },
];

type EngineStatus = 'warming' | 'ready' | 'error';

function resolveSessionLabel(session: LastSessionRecord): string {
  const exp = EXPERIMENTS.find((item) => item.id === session.exp);
  if (!exp) return 'Last Session';
  if (session.preset) {
    const preset = exp.presets.find((item) => item.id === session.preset);
    if (preset) return preset.label;
  }
  return exp.shortTitle;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

const Laboratory: React.FC<LaboratoryProps> = ({
  onSelectExperiment,
  lastSession = null,
}) => {
  const [engineStatus, setEngineStatus] = useState<EngineStatus>('warming');

  const idPrefix = useId();
  const roadmapTitleId = `${idPrefix}-roadmap-title`;
  const roadmapDialogRef = useRef<HTMLDialogElement | null>(null);

  // Warm the Rust/WASM kernel in the background while the launcher is idle.
  useEffect(() => {
    let active = true;
    ensureWasm()
      .then(() => {
        if (active) setEngineStatus('ready');
      })
      .catch(() => {
        if (active) setEngineStatus('error');
      });
    return () => {
      active = false;
    };
  }, []);

  // Safari fallback for <dialog closedby="any"> light dismiss
  useEffect(() => {
    const dialog = roadmapDialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;

    const outside = (event: PointerEvent) => {
      const rect = dialog.getBoundingClientRect();
      return (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
      );
    };

    let pressedOutside = false;
    const onPointerDown = (event: PointerEvent) => {
      pressedOutside = outside(event);
    };
    const onPointerUp = (event: PointerEvent) => {
      if (pressedOutside && outside(event)) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, []);

  // Global direct-launch keyboard shortcuts (1 / 2 for instruments, R to resume)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (roadmapDialogRef.current?.open) return;
      if (isEditableElement(event.target)) return;

      const key = event.key;

      if (/^[1-4]$/.test(key)) {
        const exp = EXPERIMENTS[Number(key) - 1];
        if (exp) {
          event.preventDefault();
          onSelectExperiment(exp.id);
        }
        return;
      }

      if ((key === 'r' || key === 'R') && lastSession) {
        event.preventDefault();
        onSelectExperiment(lastSession.exp, lastSession.preset ?? undefined);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lastSession, onSelectExperiment]);

  const openRoadmap = useCallback(() => {
    const dialog = roadmapDialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
  }, []);

  const resumeLabel = lastSession ? resolveSessionLabel(lastSession) : null;

  return (
    <div className="min-h-dvh w-full overflow-x-hidden bg-[#05070d] text-white font-sans flex flex-col">
      {/* Compact Top Application Bar (48px) */}
      <header className="sticky top-0 z-30 h-12 shrink-0 px-3 sm:px-5 border-b border-white/10 bg-[#080c16]/95 backdrop-blur-md flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex items-center justify-center w-7 h-7 rounded-lg bg-gradient-to-br from-cyan-500/25 via-indigo-500/25 to-purple-500/25 ring-1 ring-white/15 shrink-0">
            <Beaker className="w-4 h-4 text-cyan-300" aria-hidden="true" />
          </div>
          <h1 className="text-sm font-bold tracking-tight text-white truncate">Entangle</h1>
          <span className="hidden sm:inline-block text-xs font-mono text-neutral-400">
            Workbench
          </span>
          <span className="hidden md:inline-block h-4 w-px bg-white/15 mx-1" aria-hidden="true" />
          <div
            className="hidden md:inline-flex items-center gap-1.5 text-[11px] font-mono text-neutral-300 bg-white/[0.04] border border-white/10 rounded-full px-2.5 py-0.5"
            aria-live="polite"
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                engineStatus === 'ready'
                  ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]'
                  : engineStatus === 'error'
                    ? 'bg-rose-400'
                    : 'bg-cyan-400 motion-safe:animate-pulse'
              }`}
              aria-hidden="true"
            />
            {engineStatus === 'ready'
              ? 'WASM + WebGL2 Ready'
              : engineStatus === 'error'
                ? 'WASM Init Deferred'
                : 'Warming WASM…'}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {lastSession && resumeLabel && (
            <button
              type="button"
              onClick={() =>
                onSelectExperiment(lastSession.exp, lastSession.preset ?? undefined)
              }
              className="min-h-8 px-2.5 sm:px-3 inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/12 hover:bg-emerald-500/20 border border-emerald-400/35 text-emerald-200 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
            >
              <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              <span className="hidden sm:inline truncate max-w-[180px]">
                Resume · {resumeLabel}
              </span>
              <span className="sm:hidden">Resume</span>
              <kbd className="hidden lg:inline-block ml-0.5 px-1 py-0.2 rounded bg-black/45 border border-emerald-400/25 font-mono text-[10px] text-emerald-200/90">
                R
              </kbd>
            </button>
          )}

          <button
            type="button"
            onClick={openRoadmap}
            className="min-h-8 px-2.5 sm:px-3 inline-flex items-center gap-1.5 rounded-lg bg-white/[0.04] hover:bg-white/10 border border-white/10 text-neutral-200 hover:text-white text-xs font-medium transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
          >
            <Clock3 className="w-3.5 h-3.5 text-neutral-400" aria-hidden="true" />
            <span>Upcoming ({UPCOMING.length})</span>
          </button>
        </div>
      </header>

      {/* Direct-Launch 2×2 Instrument Workspace */}
      <main className="flex-1 p-3 sm:p-4 lg:p-5 grid grid-cols-1 lg:grid-cols-2 gap-3.5 sm:gap-4 lg:gap-5 bg-[radial-gradient(ellipse_at_top_left,rgba(34,211,238,0.06),transparent_50%),radial-gradient(ellipse_at_bottom_right,rgba(168,85,247,0.06),transparent_50%)]">
        {EXPERIMENTS.map((exp, idx) => {
          const headingId = `${idPrefix}-exp-${exp.id}`;
          const isRecentExperiment = lastSession?.exp === exp.id && !lastSession.preset;

          return (
            <section
              key={exp.id}
              aria-labelledby={headingId}
              className="min-h-0 rounded-2xl bg-[#080c16]/90 border border-white/10 p-3.5 sm:p-4 lg:p-5 flex flex-col justify-between gap-3 shadow-[0_12px_40px_rgba(0,0,0,0.45)]"
            >
              {/* Self-contained Instrument Header + Primary Open Button */}
              <div className="flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                  <div className={`p-2 rounded-xl ring-1 shrink-0 ${exp.accentIconBg}`}>
                    {exp.icon}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-[10px] font-mono text-neutral-400">
                      <span className="truncate">{exp.moduleCode}</span>
                      <span className="hidden sm:inline text-white/20" aria-hidden="true">
                        ·
                      </span>
                      <span className="hidden sm:inline truncate">{exp.solverLabel}</span>
                      {isRecentExperiment && (
                        <span className="px-1.5 py-0.2 rounded bg-emerald-500/15 border border-emerald-400/30 text-emerald-200">
                          Recent
                        </span>
                      )}
                    </div>
                    <h2
                      id={headingId}
                      className="text-base sm:text-lg font-bold tracking-tight text-white truncate"
                    >
                      {exp.shortTitle}
                    </h2>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onSelectExperiment(exp.id)}
                  aria-label={`Open ${exp.shortTitle}`}
                  className={`min-h-10 px-3.5 rounded-xl font-semibold text-xs sm:text-sm inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 ${exp.launchButton}`}
                >
                  <span>Open</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  <kbd className="hidden lg:inline-block ml-0.5 px-1.5 py-0.2 rounded bg-black/15 border border-black/20 font-mono text-[10px] font-medium">
                    {idx + 1}
                  </kbd>
                </button>
              </div>

              {/* Clickable Live 2D Schematic Preview */}
              <InstrumentPreview
                experimentId={exp.id}
                instrumentTitle={exp.shortTitle}
                onLaunch={() => onSelectExperiment(exp.id)}
              />

              {/* Compact Summary & Telemetry Pill Strip */}
              <div className="shrink-0 space-y-2">
                <p className="text-xs text-neutral-300 leading-relaxed line-clamp-2">
                  {exp.description}
                </p>

                <ul
                  className="flex flex-wrap gap-1.5"
                  aria-label={`${exp.shortTitle} specifications`}
                >
                  {exp.specPills.map((pill) => (
                    <li
                      key={pill}
                      className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-black/45 border border-white/8 text-neutral-300"
                    >
                      {pill}
                    </li>
                  ))}
                </ul>
              </div>

              {/* Direct-Launch 2×2 Scenario Grid */}
              <div className="shrink-0 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[10px] font-mono uppercase tracking-wider text-neutral-400">
                  <span>Quick-Launch Scenarios</span>
                  <span>1-tap preset</span>
                </div>

                <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2">
                  {exp.presets.map((preset) => {
                    const isLastPreset =
                      lastSession?.exp === exp.id && lastSession?.preset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onSelectExperiment(exp.id, preset.id)}
                        className={`group min-h-12 px-3 py-2 rounded-xl border text-left flex flex-col justify-center gap-0.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 ${
                          isLastPreset
                            ? `${exp.accentRecent} hover:bg-white/[0.08]`
                            : 'bg-white/[0.03] hover:bg-white/[0.07] border-white/10'
                        } ${exp.accentBorder}`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-xs sm:text-[13px] font-semibold text-white truncate">
                            {preset.label}
                          </span>
                          <span className="flex items-center gap-1 shrink-0">
                            {isLastPreset && (
                              <span className="text-[9px] font-mono uppercase px-1 rounded bg-black/45 border border-white/15 text-emerald-200">
                                Last
                              </span>
                            )}
                            <ArrowRight
                              className="w-3.5 h-3.5 text-neutral-400 opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all"
                              aria-hidden="true"
                            />
                          </span>
                        </div>
                        <div className={`font-mono text-[10px] sm:text-[11px] truncate ${exp.accentText}`}>
                          {preset.params}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>
          );
        })}
      </main>

      <footer className="px-3 sm:px-5 py-2 border-t border-white/10 bg-[#080c16]/80 text-[11px] font-mono text-neutral-400 flex flex-wrap items-center justify-between gap-2">
        <span>100% client-side · Rust/WebAssembly + WebGL2 · Zero cookies</span>
        <a
          href="https://kosterman.com/privacy.html"
          target="_blank"
          rel="noopener noreferrer"
          className="text-neutral-300 hover:text-cyan-300 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-cyan-400"
        >
          Privacy
        </a>
      </footer>

      {/* Native <dialog> Modal for Upcoming Modules & Engine Metadata */}
      <dialog
        ref={roadmapDialogRef}
        aria-labelledby={roadmapTitleId}
        {...({ closedby: 'any' } as Record<string, unknown>)}
        className="m-auto w-[min(92vw,42rem)] rounded-2xl bg-[#0b101d] text-white border border-white/15 p-0 shadow-[0_24px_80px_rgba(0,0,0,0.75)] backdrop:bg-black/70 backdrop:backdrop-blur-sm"
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/10">
          <div className="space-y-0.5">
            <h2
              id={roadmapTitleId}
              className="text-base font-bold tracking-tight text-white"
            >
              Upcoming Sandboxes (Phase 3 Roadmap)
            </h2>
            <p className="text-xs text-neutral-400">
              Planned interactive modules for the Entangle workbench
            </p>
          </div>
          <form method="dialog">
            <button
              type="submit"
              aria-label="Close upcoming modules dialog"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-neutral-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-cyan-400"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </form>
        </div>

        <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
          {UPCOMING.map((item) => (
            <div
              key={item.title}
              className="rounded-xl bg-black/40 border border-white/10 p-3.5 space-y-1.5"
            >
              <div className="text-[10px] font-mono tracking-wider text-neutral-400">
                {item.code}
              </div>
              <h3 className="text-sm font-semibold text-white">{item.title}</h3>
              <p className="text-xs text-neutral-400 leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>

        <div className="px-5 py-3.5 border-t border-white/10 bg-black/30 flex flex-wrap items-center justify-between gap-3">
          <span className="text-[11px] font-mono text-neutral-400">
            100% client-side · Rust/WebAssembly + WebGL2 · MIT Licensed
          </span>
          <form method="dialog">
            <button
              type="submit"
              autoFocus
              className="min-h-9 px-4 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-cyan-400"
            >
              Close
            </button>
          </form>
        </div>
      </dialog>
    </div>
  );
};

export default Laboratory;
