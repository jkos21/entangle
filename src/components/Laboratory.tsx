import React from 'react';
import { ArrowRight, Atom, Beaker, ChevronDown, Orbit, Sparkles } from 'lucide-react';
import type { ExperimentId } from '../types/experiments';

interface LaboratoryProps {
  onSelectExperiment: (id: ExperimentId, preset?: string) => void;
}

interface ExperimentCard {
  id: ExperimentId;
  title: string;
  category: string;
  description: string;
  accent: string;
  glow: string;
  icon: React.ReactNode;
  tags: string[];
  presets: { id: string; label: string }[];
}

const EXPERIMENTS: ExperimentCard[] = [
  {
    id: 'kerr-lensing',
    title: 'Relativistic Spacetime & Compact Objects',
    category: 'General Relativity · Rust/WASM + WebGL2 RK4',
    description:
      'Trace curved null geodesics around a spinning Kerr black hole or magnetized millisecond pulsar. Inspect exact Bardeen–Press–Teukolsky ISCO radii, Doppler beaming (I ∝ g⁴), and live equatorial photon paths.',
    accent: 'hover:border-cyan-400/60 hover:shadow-[0_0_40px_rgba(34,211,238,0.16)]',
    glow: 'bg-cyan-500/12 group-hover:bg-cyan-500/22',
    icon: <Orbit className="w-7 h-7 text-cyan-300" aria-hidden="true" />,
    tags: ['Kerr RK4 Metric', 'BPT ISCO', 'Pulsar Mode', 'Photon Paths'],
    presets: [
      { id: 'eht', label: 'EHT / Gargantua' },
      { id: 'einstein-ring', label: 'Einstein Ring' },
      { id: 'quasar', label: 'Quasar Jets' },
      { id: 'pulsar', label: 'Millisecond Pulsar' },
    ],
  },
  {
    id: 'quantum-wave',
    title: 'Quantum Wave-Packet, Double-Slit & Tunneling',
    category: 'Quantum Mechanics · 2D TDSE WASM Solver',
    description:
      'Evolve a live 2D Schrödinger wave packet through single slits, double slits, or finite tunneling barriers. Slide which-path coupling η continuously from 0 to 1 and watch quantized single-particle hits build fringes.',
    accent: 'hover:border-purple-400/60 hover:shadow-[0_0_40px_rgba(192,132,252,0.16)]',
    glow: 'bg-purple-500/12 group-hover:bg-purple-500/22',
    icon: <Atom className="w-7 h-7 text-purple-300" aria-hidden="true" />,
    tags: ['2D TDSE FDTD', 'Decoherence η', 'Single Quanta', 'Tunneling'],
    presets: [
      { id: 'youngs', label: "Young's Interference" },
      { id: 'decoherence', label: 'Partial Decoherence' },
      { id: 'which-path', label: 'Which-Path Collapse' },
      { id: 'tunneling', label: 'Sub-Barrier Tunneling' },
    ],
  },
];

const UPCOMING = [
  {
    title: "Bell's Inequality (CHSH Game)",
    desc: 'Entangled singlet spins demonstrating quantum non-locality beyond local hidden-variable bounds (S = 2√2 > 2).',
  },
  {
    title: 'Special Relativity: Time Dilation',
    desc: 'Aberration, Doppler shift, Lorentz contraction, and twin-clock lag up to 0.99c.',
  },
  {
    title: 'Casimir Vacuum Fluctuations',
    desc: 'Radiation-pressure imbalance between parallel conducting plates scaling as 1/d⁴.',
  },
  {
    title: 'Gravitational Wave Inspiral',
    desc: 'Binary compact objects radiating quadrupole spacetime strain toward merger and ringdown.',
  },
];

const Laboratory: React.FC<LaboratoryProps> = ({ onSelectExperiment }) => {
  return (
    <div className="w-full max-w-6xl relative z-10 space-y-10">
      <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div className="flex items-center gap-3">
          <Beaker className="w-6 h-6 text-indigo-400" aria-hidden="true" />
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
            Active Experiments
          </h2>
        </div>
        <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-cyan-300/90 bg-cyan-950/40 border border-cyan-500/25 px-3 py-1 rounded-full">
          <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
          Experiment-First · Rust/WASM + WebGL2
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 sm:gap-8">
        {EXPERIMENTS.map((exp) => (
          <article
            key={exp.id}
            className={`group flex flex-col justify-between p-6 sm:p-8 bg-white/[0.04] backdrop-blur-xl border border-white/10 rounded-3xl transition-all duration-300 shadow-[0_0_30px_rgba(0,0,0,0.45)] relative overflow-hidden ${exp.accent}`}
          >
            <div
              className={`absolute -top-8 -right-8 w-44 h-44 blur-3xl rounded-full transition-colors pointer-events-none ${exp.glow}`}
              aria-hidden="true"
            />

            <div className="relative z-10">
              <div className="flex items-start justify-between gap-4 mb-5">
                <div className="p-3.5 bg-black/50 rounded-2xl ring-1 ring-white/10 group-hover:scale-105 transition-transform duration-300">
                  {exp.icon}
                </div>
                <span className="text-[11px] font-mono text-neutral-400 text-right leading-snug">
                  {exp.category}
                </span>
              </div>

              <h3 className="text-2xl font-semibold text-white mb-2.5 group-hover:text-cyan-200 transition-colors">
                {exp.title}
              </h3>
              <p className="text-sm sm:text-base text-neutral-300 leading-relaxed mb-5">
                {exp.description}
              </p>

              <div className="flex flex-wrap gap-2 mb-6">
                {exp.tags.map((tag) => (
                  <span
                    key={tag}
                    className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-white/5 border border-white/10 text-neutral-300"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </div>

            <div className="relative z-10 space-y-4">
              <div className="flex flex-wrap gap-2">
                {exp.presets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onSelectExperiment(exp.id, preset.id)}
                    className="min-h-9 px-3 py-1.5 rounded-lg bg-black/45 hover:bg-white/10 border border-white/10 hover:border-white/25 text-xs text-neutral-300 hover:text-white transition-colors cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => onSelectExperiment(exp.id)}
                className="w-full min-h-12 flex items-center justify-center gap-2 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 hover:border-cyan-400/50 text-white font-semibold text-sm transition-all cursor-pointer"
              >
                Launch Sandbox
                <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
              </button>
            </div>
          </article>
        ))}
      </div>

      <details className="group rounded-2xl bg-white/[0.025] border border-white/10 px-5 py-4 text-neutral-300">
        <summary className="flex items-center justify-between gap-3 cursor-pointer list-none font-medium text-sm text-neutral-200 hover:text-white min-h-10">
          <span>Upcoming Sandboxes (Phase 3 Roadmap)</span>
          <ChevronDown
            className="w-4 h-4 text-neutral-400 transition-transform group-open:rotate-180"
            aria-hidden="true"
          />
        </summary>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 mt-2 border-t border-white/10">
          {UPCOMING.map((item) => (
            <div key={item.title} className="rounded-xl bg-black/35 border border-white/5 p-3.5">
              <h4 className="text-sm font-semibold text-white mb-1">{item.title}</h4>
              <p className="text-xs text-neutral-400 leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </details>
    </div>
  );
};

export default Laboratory;
