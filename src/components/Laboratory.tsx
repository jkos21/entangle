import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Atom,
  Beaker,
  Clock3,
  Orbit,
  Play,
  Sparkles,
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
  summary: string;
}

interface TelemetrySpec {
  label: string;
  value: string;
}

interface ExperimentSpec {
  id: ExperimentId;
  moduleCode: string;
  shortTitle: string;
  title: string;
  solverLabel: string;
  kernelTag: string;
  description: string;
  accentBar: string;
  accentText: string;
  accentBorder: string;
  accentBadge: string;
  accentIconBg: string;
  launchButton: string;
  icon: React.ReactNode;
  specs: TelemetrySpec[];
  presets: PresetTile[];
}

const EXPERIMENTS: ExperimentSpec[] = [
  {
    id: 'kerr-lensing',
    moduleCode: 'MOD-01 · GR',
    shortTitle: 'Relativistic Spacetime',
    title: 'Relativistic Spacetime & Compact Objects',
    solverLabel: 'Kerr RK4 + BPT Metric',
    kernelTag: 'General Relativity · Boyer–Lindquist RK4',
    description:
      'Trace curved null geodesics around a spinning Kerr black hole or magnetized millisecond pulsar. Inspect exact Bardeen–Press–Teukolsky ISCO radii, relativistic Doppler beaming (I ∝ g⁴), and live equatorial photon trajectories.',
    accentBar: 'aria-selected:before:bg-cyan-400',
    accentText: 'text-cyan-300',
    accentBorder: 'hover:border-cyan-400/50 focus-visible:outline-cyan-400',
    accentBadge: 'text-cyan-200 bg-cyan-950/60 border-cyan-500/30',
    accentIconBg: 'bg-cyan-500/10 ring-cyan-400/25',
    launchButton:
      'bg-cyan-400 text-slate-950 hover:bg-cyan-300 focus-visible:outline-cyan-300',
    icon: <Orbit className="w-5 h-5 text-cyan-300" aria-hidden="true" />,
    specs: [
      { label: 'Metric', value: 'Boyer–Lindquist Kerr' },
      { label: 'Spin Domain', value: 'a* ∈ [0.00, 0.99]' },
      { label: 'Observables', value: 'r₊, r_ISCO±, b_crit±, g⁴' },
      { label: 'Compact Modes', value: 'Black Hole · Pulsar' },
    ],
    presets: [
      {
        id: 'eht',
        label: 'EHT / Gargantua',
        params: 'a* = 0.94 · M = 100 M☉ · i = 82°',
        summary: 'Asymmetric photon ring & Doppler-boosted prograde disk',
      },
      {
        id: 'einstein-ring',
        label: 'Einstein Ring',
        params: 'a* = 0.00 · M = 180 M☉ · i = 89°',
        summary: 'Pure Schwarzschild gravitational starfield lensing',
      },
      {
        id: 'quasar',
        label: 'Quasar Jets',
        params: 'a* = 0.99 · M = 450 M☉ · i = 71°',
        summary: 'Near-extremal spin with relativistic polar jets',
      },
      {
        id: 'pulsar',
        label: 'Millisecond Pulsar',
        params: '300 Hz · 1.40 M☉ · 500× Slow-Mo',
        summary: 'Time-slowed (2 ms/s) view of lensed dipole beams & z_g=0.31 crust',
      },
    ],
  },
  {
    id: 'quantum-wave',
    moduleCode: 'MOD-02 · QM',
    shortTitle: 'Quantum Wave Lab',
    title: 'Quantum Wave-Packet, Double-Slit & Tunneling',
    solverLabel: '2D TDSE Symplectic FDTD',
    kernelTag: 'Quantum Mechanics · Visscher Leapfrog',
    description:
      'Evolve a live 2D Schrödinger wave packet through single slits, double slits, or finite tunneling barriers. Sweep which-path coupling η continuously from 0 to 1 while quantized detector hits accumulate fringes.',
    accentBar: 'aria-selected:before:bg-purple-400',
    accentText: 'text-purple-300',
    accentBorder: 'hover:border-purple-400/50 focus-visible:outline-purple-400',
    accentBadge: 'text-purple-200 bg-purple-950/60 border-purple-500/30',
    accentIconBg: 'bg-purple-500/10 ring-purple-400/25',
    launchButton:
      'bg-purple-400 text-slate-950 hover:bg-purple-300 focus-visible:outline-purple-300',
    icon: <Atom className="w-5 h-5 text-purple-300" aria-hidden="true" />,
    specs: [
      { label: 'Grid', value: '224 × 160 Symplectic FDTD' },
      { label: 'Duality Law', value: 'V² + D² = 1 (η ∈ [0, 1])' },
      { label: 'Potentials', value: '1-Slit · 2-Slit · Barrier' },
      { label: 'Detector', value: 'Born |ψ|² Inverse-CDF' },
    ],
    presets: [
      {
        id: 'youngs',
        label: "Young's Interference",
        params: 'η = 0.00 · V = 1.00 · 40 hits/s',
        summary: 'Coherent two-slit wavefield & single-quanta fringes',
      },
      {
        id: 'decoherence',
        label: 'Partial Decoherence',
        params: 'η = 0.60 · V = 0.80 · Phase view',
        summary: 'Continuous density-matrix fringe visibility decay',
      },
      {
        id: 'which-path',
        label: 'Which-Path Collapse',
        params: 'η = 1.00 · V = 0.00 · 40 hits/s',
        summary: 'Path measurement collapsing interference fringes',
      },
      {
        id: 'tunneling',
        label: 'Sub-Barrier Tunneling',
        params: 'V₀/E = 1.25 · L = 8 dx · WKB',
        summary: 'Evanescent barrier penetration & transmitted packet',
      },
    ],
  },
];

const UPCOMING = [
  {
    code: 'MOD-03 · QI',
    title: "Bell's Inequality (CHSH Game)",
    desc: 'Entangled singlet spins demonstrating quantum non-locality beyond local hidden-variable bounds (S = 2√2 > 2).',
  },
  {
    code: 'MOD-04 · SR',
    title: 'Special Relativity: Time Dilation',
    desc: 'Aberration, Doppler shift, Lorentz contraction, and twin-clock lag up to 0.99c.',
  },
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
  const initialIndex = useMemo(() => {
    if (!lastSession) return 0;
    const idx = EXPERIMENTS.findIndex((item) => item.id === lastSession.exp);
    return idx >= 0 ? idx : 0;
  }, [lastSession]);

  const [selectedIndex, setSelectedIndex] = useState<number>(initialIndex);
  const [engineStatus, setEngineStatus] = useState<EngineStatus>('warming');

  const idPrefix = useId();
  const roadmapTitleId = `${idPrefix}-roadmap-title`;
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const tablistRef = useRef<HTMLDivElement | null>(null);
  const roadmapDialogRef = useRef<HTMLDialogElement | null>(null);

  const selected = EXPERIMENTS[selectedIndex] ?? EXPERIMENTS[0];
  const selectedTabId = `${idPrefix}-tab-${selected.id}`;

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

  const selectAndFocusTab = useCallback((nextIndex: number) => {
    const bounded = (nextIndex + EXPERIMENTS.length) % EXPERIMENTS.length;
    setSelectedIndex(bounded);
    tabRefs.current[bounded]?.focus();
  }, []);

  const handleTabKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
        event.preventDefault();
        selectAndFocusTab(index + 1);
      } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
        event.preventDefault();
        selectAndFocusTab(index - 1);
      } else if (event.key === 'Home') {
        event.preventDefault();
        selectAndFocusTab(0);
      } else if (event.key === 'End') {
        event.preventDefault();
        selectAndFocusTab(EXPERIMENTS.length - 1);
      }
    },
    [selectAndFocusTab],
  );

  // Global workbench shortcuts
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (roadmapDialogRef.current?.open) return;
      if (isEditableElement(event.target)) return;

      const key = event.key;

      if (key >= '1' && key <= '4') {
        const presetIndex = Number(key) - 1;
        const preset = selected.presets[presetIndex];
        if (preset) {
          event.preventDefault();
          onSelectExperiment(selected.id, preset.id);
        }
        return;
      }

      if ((key === 'r' || key === 'R') && lastSession) {
        event.preventDefault();
        onSelectExperiment(lastSession.exp, lastSession.preset ?? undefined);
        return;
      }

      if (key === 'Enter') {
        const active = document.activeElement;
        const isInteractive =
          active instanceof HTMLElement &&
          (active.tagName === 'BUTTON' ||
            active.tagName === 'A' ||
            active.tagName === 'SUMMARY' ||
            active.tagName === 'INPUT');
        if (!isInteractive) {
          event.preventDefault();
          onSelectExperiment(selected.id);
        }
        return;
      }

      if (key === 'ArrowDown' || key === 'ArrowUp') {
        const insideTablist =
          tablistRef.current !== null &&
          document.activeElement !== null &&
          tablistRef.current.contains(document.activeElement);
        if (!insideTablist) {
          event.preventDefault();
          const delta = key === 'ArrowDown' ? 1 : -1;
          setSelectedIndex((prev) => (prev + delta + EXPERIMENTS.length) % EXPERIMENTS.length);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lastSession, onSelectExperiment, selected]);

  const openRoadmap = useCallback(() => {
    const dialog = roadmapDialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
  }, []);

  const resumeLabel = lastSession ? resolveSessionLabel(lastSession) : null;

  return (
    <div className="min-h-dvh lg:h-dvh w-screen lg:overflow-hidden bg-[#05070d] text-white font-sans flex flex-col">
      {/* Compact Top Application Bar (48px) */}
      <header className="h-12 shrink-0 px-3 sm:px-5 border-b border-white/10 bg-[#080c16]/95 backdrop-blur-md flex items-center justify-between gap-3">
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
                    : 'bg-cyan-400 animate-pulse'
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

      {/* Split Workbench Body */}
      <main className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[300px_1fr] xl:grid-cols-[336px_1fr]">
        {/* Left Rail: Instrument Selector */}
        <aside className="border-b lg:border-b-0 lg:border-r border-white/10 bg-[#070a12]/90 flex flex-col justify-between p-3 sm:p-4 gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-mono uppercase tracking-wider text-neutral-400">
                Instruments
              </span>
              <span className="inline-flex items-center gap-1 text-[10px] font-mono text-neutral-400">
                <Sparkles className="w-3 h-3 text-cyan-400/80" aria-hidden="true" />
                {EXPERIMENTS.length} active
              </span>
            </div>

            <div
              ref={tablistRef}
              role="tablist"
              aria-orientation="vertical"
              aria-label="Physics instruments"
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2"
            >
              {EXPERIMENTS.map((exp, idx) => {
                const isSelected = idx === selectedIndex;
                const tabId = `${idPrefix}-tab-${exp.id}`;
                return (
                  <button
                    key={exp.id}
                    ref={(el) => {
                      tabRefs.current[idx] = el;
                    }}
                    type="button"
                    role="tab"
                    id={tabId}
                    aria-selected={isSelected}
                    tabIndex={isSelected ? 0 : -1}
                    onClick={() => setSelectedIndex(idx)}
                    onDoubleClick={() => onSelectExperiment(exp.id)}
                    onKeyDown={(e) => handleTabKeyDown(e, idx)}
                    className={`relative w-full text-left rounded-xl p-3 border transition-colors cursor-pointer before:content-[''] before:absolute before:inset-y-2.5 before:left-0 before:w-[3px] before:rounded-full before:bg-transparent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 ${exp.accentBar} ${
                      isSelected
                        ? 'bg-white/[0.08] border-white/20 text-white'
                        : 'bg-white/[0.02] border-white/8 text-neutral-300 hover:bg-white/[0.05] hover:border-white/15'
                    }`}
                  >
                    <div className="flex items-start gap-3 pl-1">
                      <div
                        className={`p-2 rounded-lg ring-1 shrink-0 ${exp.accentIconBg}`}
                      >
                        {exp.icon}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-mono tracking-wide text-neutral-400">
                            {exp.moduleCode}
                          </span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-black/45 border border-white/10 text-neutral-300">
                            {exp.presets.length} presets
                          </span>
                        </div>
                        <div className="text-sm font-semibold text-white truncate">
                          {exp.shortTitle}
                        </div>
                        <div className="text-[11px] font-mono text-neutral-400 truncate">
                          {exp.solverLabel}
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Desktop Keyboard Shortcut Legend */}
          <div className="hidden lg:block rounded-xl bg-black/35 border border-white/8 p-3 space-y-2">
            <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-400">
              Shortcuts
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px] text-neutral-300">
              <div className="flex items-center gap-1.5">
                <kbd className="px-1.5 py-0.5 rounded bg-white/8 border border-white/12 font-mono text-[10px] text-white">
                  ↑/↓
                </kbd>
                <span>Select</span>
              </div>
              <div className="flex items-center gap-1.5">
                <kbd className="px-1.5 py-0.5 rounded bg-white/8 border border-white/12 font-mono text-[10px] text-white">
                  ↵
                </kbd>
                <span>Open</span>
              </div>
              <div className="flex items-center gap-1.5">
                <kbd className="px-1.5 py-0.5 rounded bg-white/8 border border-white/12 font-mono text-[10px] text-white">
                  1–4
                </kbd>
                <span>Scenario</span>
              </div>
              <div className="flex items-center gap-1.5">
                <kbd className="px-1.5 py-0.5 rounded bg-white/8 border border-white/12 font-mono text-[10px] text-white">
                  R
                </kbd>
                <span>Resume</span>
              </div>
            </div>
          </div>
        </aside>

        {/* Right Inspector Stage */}
        <div
          role="tabpanel"
          aria-labelledby={selectedTabId}
          className="min-h-0 lg:overflow-y-auto p-4 sm:p-5 lg:p-6 flex flex-col gap-5 bg-[radial-gradient(ellipse_at_top_right,rgba(34,211,238,0.06),transparent_55%),radial-gradient(ellipse_at_bottom_left,rgba(129,140,248,0.06),transparent_50%)]"
        >
          {/* Upper Inspector Row: Schematic Preview + Telemetry & Launch */}
          <div className="grid grid-cols-1 xl:grid-cols-[1.18fr_1fr] gap-5 items-stretch xl:flex-1 xl:min-h-[340px]">
            <InstrumentPreview
              experimentId={selected.id}
              onLaunch={() => onSelectExperiment(selected.id)}
            />

            <section className="flex flex-col justify-between gap-4 rounded-2xl bg-white/[0.03] border border-white/10 p-4 sm:p-5">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-md border font-mono text-[10px] font-medium ${selected.accentBadge}`}
                  >
                    {selected.moduleCode}
                  </span>
                  <span className="text-[11px] font-mono text-neutral-400">
                    {selected.kernelTag}
                  </span>
                </div>

                <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                  {selected.title}
                </h2>

                <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed">
                  {selected.description}
                </p>

                {/* 2×2 Monospace Telemetry Spec Grid */}
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  {selected.specs.map((spec) => (
                    <div
                      key={spec.label}
                      className="rounded-xl bg-black/40 border border-white/8 px-3 py-2"
                    >
                      <dt className="text-[10px] font-mono uppercase tracking-wider text-neutral-400">
                        {spec.label}
                      </dt>
                      <dd className="text-xs font-mono text-neutral-100 mt-0.5">
                        {spec.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>

              <button
                type="button"
                onClick={() => onSelectExperiment(selected.id)}
                className={`w-full min-h-11 px-4 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 ${selected.launchButton}`}
              >
                <span>Open {selected.shortTitle}</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
                <kbd className="hidden sm:inline-block ml-1 px-1.5 py-0.5 rounded bg-black/15 border border-black/20 font-mono text-[10px] font-medium">
                  Enter
                </kbd>
              </button>
            </section>
          </div>

          {/* Lower Scenario Launchpad */}
          <section className="shrink-0 space-y-2.5" aria-label="Quick-launch scenarios">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-mono uppercase tracking-wider text-neutral-300">
                Quick-Launch Scenarios
              </h3>
              <span className="text-[11px] font-mono text-neutral-400">
                Click a regime or press 1–4
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
              {selected.presets.map((preset, idx) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onSelectExperiment(selected.id, preset.id)}
                  className={`group text-left rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/10 p-3.5 flex flex-col justify-between gap-2.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 ${selected.accentBorder}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-semibold text-white group-hover:text-cyan-100 transition-colors">
                      {preset.label}
                    </span>
                    <kbd className="shrink-0 inline-flex items-center justify-center w-5 h-5 rounded bg-black/55 border border-white/15 font-mono text-[10px] text-neutral-300 group-hover:text-white">
                      {idx + 1}
                    </kbd>
                  </div>

                  <div className={`font-mono text-[11px] ${selected.accentText}`}>
                    {preset.params}
                  </div>

                  <p className="text-[11px] text-neutral-400 leading-snug">
                    {preset.summary}
                  </p>
                </button>
              ))}
            </div>
          </section>
        </div>
      </main>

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
