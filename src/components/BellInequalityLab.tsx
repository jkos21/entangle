import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Pause,
  Play,
  RotateCcw,
  Sigma,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Trash2,
  Zap,
} from 'lucide-react';
import MathReveal from './MathReveal';
import HudMetricChip from './HudMetricChip';
import LabStageGuide from './LabStageGuide';
import AnatomyOverlay from './AnatomyOverlay';
import { bellFragmentShaderSource, bellVertexShaderSource } from './shaders/bellStage';
import {
  BellChshSim,
  ensureWasm,
  fallbackBellTelemetry,
  getBellCountsView,
  getBellEmpiricalStats,
  getBellTelemetry,
} from '../physics/wasmEngine';
import type {
  AnatomyCalloutSpec,
  BellEmpiricalStats,
  IntuitionCardSpec,
  MathCardSpec,
  MissionStepSpec,
} from '../types/experiments';

export interface BellInequalityLabProps {
  onBack: () => void;
  initialPreset?: string | null;
}

type SourceMode = 0 | 1; // 0 = Quantum Singlet Werner State, 1 = Local Hidden Variable
type EmissionRateId = 'off' | 'slow' | 'medium' | 'flood';

interface PresetConfig {
  id: string;
  label: string;
  shortLabel: string;
  mode: SourceMode;
  aDeg: number;
  aPrimeDeg: number;
  bDeg: number;
  bPrimeDeg: number;
  purity: number;
  rate: EmissionRateId;
}

const PRESETS: ReadonlyArray<PresetConfig> = [
  {
    id: 'tsirelson',
    label: 'Max Bell Violation',
    shortLabel: 'Max Violation',
    mode: 0,
    aDeg: 0,
    aPrimeDeg: 90,
    bDeg: 45,
    bPrimeDeg: 135,
    purity: 1.0,
    rate: 'medium',
  },
  {
    id: 'lhv-ceiling',
    label: 'Hidden-Variable Test',
    shortLabel: 'Hidden-Var Test',
    mode: 1,
    aDeg: 0,
    aPrimeDeg: 90,
    bDeg: 45,
    bPrimeDeg: 135,
    purity: 1.0,
    rate: 'flood',
  },
  {
    id: 'anti-aligned',
    label: 'Perfect EPR Anti-Alignment',
    shortLabel: 'EPR Anti-Aligned',
    mode: 0,
    aDeg: 0,
    aPrimeDeg: 90,
    bDeg: 0,
    bPrimeDeg: 90,
    purity: 1.0,
    rate: 'medium',
  },
  {
    id: 'werner-threshold',
    label: 'Werner Noise Threshold',
    shortLabel: 'Noise Threshold',
    mode: 0,
    aDeg: 0,
    aPrimeDeg: 90,
    bDeg: 45,
    bPrimeDeg: 135,
    purity: 0.71,
    rate: 'flood',
  },
];

const EMISSION_RATES: ReadonlyArray<{
  id: EmissionRateId;
  label: string;
  shortLabel: string;
  pairsPerSec: number;
}> = [
  { id: 'off', label: 'Manual (0/s)', shortLabel: 'Manual', pairsPerSec: 0 },
  { id: 'slow', label: 'Slow (6/s)', shortLabel: '6/s', pairsPerSec: 6 },
  { id: 'medium', label: 'Medium (80/s)', shortLabel: '80/s', pairsPerSec: 80 },
  { id: 'flood', label: 'Flood (600/s)', shortLabel: '600/s', pairsPerSec: 600 },
];

const RATE_MAP: Record<EmissionRateId, number> = {
  off: 0,
  slow: 6,
  medium: 80,
  flood: 600,
};

const EMPTY_STATS: BellEmpiricalStats = {
  e0Hat: 0,
  e1Hat: 0,
  e2Hat: 0,
  e3Hat: 0,
  sSignedHat: 0,
  sAbsHat: 0,
  sigmaS: 0,
  totalTrials: 0,
  aliceUpFrac: 0.5,
  bobUpFrac: 0.5,
};

function resolveInitialPreset(presetId?: string | null): PresetConfig {
  if (!presetId) return PRESETS[0];
  return PRESETS.find((p) => p.id === presetId) ?? PRESETS[0];
}

function normalizeDeg(deg: number): number {
  const mod = ((deg % 360) + 360) % 360;
  return Math.round(mod);
}

function wrapDeltaDeg(aDeg: number, bDeg: number): number {
  const d = (((aDeg - bDeg) % 360) + 360) % 360;
  return d > 180 ? 360 - d : d;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string,
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.error('Bell shader compile error:', gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

interface CorrelationMiniPlotProps {
  mode: SourceMode;
  purity: number;
  deltaDeg: number;
  currentCorr: number;
}

const CorrelationMiniPlot: React.FC<CorrelationMiniPlotProps> = ({
  mode,
  purity,
  deltaDeg,
  currentCorr,
}) => {
  const width = 188;
  const height = 74;
  const padX = 14;
  const padY = 10;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const toX = (deg: number) => padX + (deg / 180) * innerW;
  const toY = (val: number) => padY + ((1 - val) / 2) * innerH;

  let qmPath = '';
  let lhvPath = '';
  for (let i = 0; i <= 36; i++) {
    const deg = i * 5;
    const x = toX(deg);
    const yQm = toY(-purity * Math.cos((deg * Math.PI) / 180));
    const yLhv = toY(purity * (-1 + (2 * deg) / 180));
    const cmd = i === 0 ? 'M' : 'L';
    qmPath += `${cmd}${x.toFixed(1)},${yQm.toFixed(1)} `;
    lhvPath += `${cmd}${x.toFixed(1)},${yLhv.toFixed(1)} `;
  }

  const dotX = toX(Math.min(180, Math.max(0, deltaDeg)));
  const dotY = toY(Math.min(1, Math.max(-1, currentCorr)));

  return (
    <svg
      role="img"
      aria-label={`Spin correlation curve E of delta theta comparing quantum singlet and local hidden variable bounds. Current delta theta is ${Math.round(deltaDeg)} degrees with E equal to ${currentCorr.toFixed(2)}.`}
      viewBox={`0 0 ${width} ${height}`}
      className="h-[74px] w-full rounded-lg border border-white/10 bg-black/55"
    >
      <line
        x1={padX}
        y1={toY(0)}
        x2={width - padX}
        y2={toY(0)}
        stroke="rgba(255,255,255,0.16)"
        strokeWidth="1"
        strokeDasharray="3 3"
      />
      <line
        x1={padX}
        y1={padY}
        x2={padX}
        y2={height - padY}
        stroke="rgba(255,255,255,0.14)"
        strokeWidth="1"
      />
      <path
        d={lhvPath}
        fill="none"
        stroke={mode === 1 ? '#fbbf24' : 'rgba(251,191,36,0.42)'}
        strokeWidth={mode === 1 ? '1.8' : '1.1'}
        strokeDasharray={mode === 1 ? undefined : '3 2'}
      />
      <path
        d={qmPath}
        fill="none"
        stroke={mode === 0 ? '#34d399' : 'rgba(52,211,153,0.42)'}
        strokeWidth={mode === 0 ? '2.0' : '1.1'}
      />
      <circle
        cx={dotX}
        cy={dotY}
        r="3.8"
        fill={mode === 0 ? '#34d399' : '#fbbf24'}
        stroke="#04070e"
        strokeWidth="1.4"
      />
      <text x={padX + 2} y={height - 2} fill="#94a3b8" fontSize="8" fontFamily="monospace">
        0°
      </text>
      <text
        x={width / 2}
        y={height - 2}
        textAnchor="middle"
        fill="#94a3b8"
        fontSize="8"
        fontFamily="monospace"
      >
        90°
      </text>
      <text
        x={width - padX - 2}
        y={height - 2}
        textAnchor="end"
        fill="#94a3b8"
        fontSize="8"
        fontFamily="monospace"
      >
        180°
      </text>
    </svg>
  );
};

const BellInequalityLab: React.FC<BellInequalityLabProps> = ({ onBack, initialPreset }) => {
  const startPreset = useMemo(() => resolveInitialPreset(initialPreset), [initialPreset]);

  const [mode, setMode] = useState<SourceMode>(startPreset.mode);
  const [aDeg, setADeg] = useState<number>(startPreset.aDeg);
  const [aPrimeDeg, setAPrimeDeg] = useState<number>(startPreset.aPrimeDeg);
  const [bDeg, setBDeg] = useState<number>(startPreset.bDeg);
  const [bPrimeDeg, setBPrimeDeg] = useState<number>(startPreset.bPrimeDeg);
  const [purity, setPurity] = useState<number>(startPreset.purity);
  const [rate, setRate] = useState<EmissionRateId>(startPreset.rate);
  const [activePreset, setActivePreset] = useState<string | null>(startPreset.id);
  const [isPlaying, setIsPlaying] = useState<boolean>(() => !prefersReducedMotion());
  const [showLabels, setShowLabels] = useState<boolean>(false);
  const [isMathOpen, setIsMathOpen] = useState<boolean>(false);
  const [isMobileControlsOpen, setIsMobileControlsOpen] = useState<boolean>(false);
  const [wasmReady, setWasmReady] = useState<boolean>(false);
  const [engineError, setEngineError] = useState<string | null>(null);
  const [empirical, setEmpirical] = useState<BellEmpiricalStats>(EMPTY_STATS);
  const [coincCounts, setCoincCounts] = useState<[number, number, number, number]>([0, 0, 0, 0]);
  const [lastOutcome, setLastOutcome] = useState<{ a: number; b: number; setting: number } | null>(
    null,
  );

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simRef = useRef<BellChshSim | null>(null);
  const dragTargetRef = useRef<'alice' | 'bob' | null>(null);
  const flashRef = useRef<{ a: number; b: number; decay: number }>({ a: 1, b: -1, decay: 0 });
  const accumRef = useRef<number>(0);

  const paramsRef = useRef({
    mode: startPreset.mode,
    aDeg: startPreset.aDeg,
    aPrimeDeg: startPreset.aPrimeDeg,
    bDeg: startPreset.bDeg,
    bPrimeDeg: startPreset.bPrimeDeg,
    purity: startPreset.purity,
    rate: startPreset.rate,
    isPlaying: !prefersReducedMotion(),
  });

  useEffect(() => {
    paramsRef.current = {
      mode,
      aDeg,
      aPrimeDeg,
      bDeg,
      bPrimeDeg,
      purity,
      rate,
      isPlaying,
    };
  }, [mode, aDeg, aPrimeDeg, bDeg, bPrimeDeg, purity, rate, isPlaying]);

  const theory = useMemo(
    () =>
      wasmReady
        ? getBellTelemetry(mode, aDeg, aPrimeDeg, bDeg, bPrimeDeg, purity)
        : fallbackBellTelemetry(mode, aDeg, aPrimeDeg, bDeg, bPrimeDeg, purity),
    [mode, aDeg, aPrimeDeg, bDeg, bPrimeDeg, purity, wasmReady],
  );

  const syncEmpiricalFromSim = useCallback((sim: BellChshSim) => {
    const stats = getBellEmpiricalStats(sim);
    setEmpirical(stats);
    const counts = getBellCountsView(sim);
    setCoincCounts([counts[0], counts[1], counts[2], counts[3]]);
  }, []);

  const applyConfigToSim = useCallback(
    (
      nextMode: SourceMode,
      nextA: number,
      nextAP: number,
      nextB: number,
      nextBP: number,
      nextPurity: number,
    ) => {
      const sim = simRef.current;
      if (!sim) return;
      sim.configure(nextMode, nextA, nextAP, nextB, nextBP, nextPurity);
      syncEmpiricalFromSim(sim);
    },
    [syncEmpiricalFromSim],
  );

  useEffect(() => {
    applyConfigToSim(mode, aDeg, aPrimeDeg, bDeg, bPrimeDeg, purity);
  }, [applyConfigToSim, mode, aDeg, aPrimeDeg, bDeg, bPrimeDeg, purity]);

  const applyPreset = useCallback((preset: PresetConfig) => {
    setActivePreset(preset.id);
    setMode(preset.mode);
    setADeg(preset.aDeg);
    setAPrimeDeg(preset.aPrimeDeg);
    setBDeg(preset.bDeg);
    setBPrimeDeg(preset.bPrimeDeg);
    setPurity(preset.purity);
    setRate(preset.rate);
    setLastOutcome(null);
    flashRef.current.decay = 0;
    const sim = simRef.current;
    if (sim) {
      sim.configure(
        preset.mode,
        preset.aDeg,
        preset.aPrimeDeg,
        preset.bDeg,
        preset.bPrimeDeg,
        preset.purity,
      );
      sim.clear();
      setEmpirical(EMPTY_STATS);
      setCoincCounts([0, 0, 0, 0]);
    }
  }, []);

  const handleReset = useCallback(() => {
    applyPreset(startPreset);
  }, [applyPreset, startPreset]);

  const handleClearCounts = useCallback(() => {
    const sim = simRef.current;
    if (!sim) return;
    sim.clear();
    setEmpirical(EMPTY_STATS);
    setCoincCounts([0, 0, 0, 0]);
    setLastOutcome(null);
    flashRef.current.decay = 0;
  }, []);

  const handleFireSinglePair = useCallback(() => {
    const sim = simRef.current;
    if (!sim) return;
    const recent = sim.sample_trials(1, true);
    if (recent.length >= 3) {
      const setting = Math.round(recent[0]);
      const a = recent[1];
      const b = recent[2];
      flashRef.current = { a, b, decay: 1.0 };
      setLastOutcome({ setting, a, b });
    }
    syncEmpiricalFromSim(sim);
  }, [syncEmpiricalFromSim]);

  // WebGL2 mount + animation loop (compile shader once, stream uniforms via refs)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false });
    if (!gl) {
      setEngineError('WebGL2 is required to render the Bell inequality optical bench.');
      return;
    }

    const vs = compileShader(gl, gl.VERTEX_SHADER, bellVertexShaderSource);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, bellFragmentShaderSource);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      setEngineError('Unable to compile WebGL2 shader for Bell stage.');
      return;
    }

    const program = gl.createProgram();
    if (!program) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      setEngineError('Unable to create WebGL2 program.');
      return;
    }

    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.error('Bell program link error:', gl.getProgramInfoLog(program));
      gl.deleteProgram(program);
      setEngineError('Unable to link WebGL2 program.');
      return;
    }

    const vao = gl.createVertexArray();
    const posBuffer = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    );
    const aPos = gl.getAttribLocation(program, 'a_position');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const uResolution = gl.getUniformLocation(program, 'u_resolution');
    const uTime = gl.getUniformLocation(program, 'u_time');
    const uAngleA = gl.getUniformLocation(program, 'u_angleA');
    const uAngleAPrime = gl.getUniformLocation(program, 'u_angleAPrime');
    const uAngleB = gl.getUniformLocation(program, 'u_angleB');
    const uAngleBPrime = gl.getUniformLocation(program, 'u_angleBPrime');
    const uPurity = gl.getUniformLocation(program, 'u_purity');
    const uMode = gl.getUniformLocation(program, 'u_mode');
    const uCorrAB = gl.getUniformLocation(program, 'u_corrAB');
    const uFlashOutcomeA = gl.getUniformLocation(program, 'u_flashOutcomeA');
    const uFlashOutcomeB = gl.getUniformLocation(program, 'u_flashOutcomeB');
    const uFlashDecay = gl.getUniformLocation(program, 'u_flashDecay');
    const uStreamSpeed = gl.getUniformLocation(program, 'u_streamSpeed');

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.floor(rect.width * dpr));
      const h = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
    };

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    resize();

    let disposed = false;
    let rafId = 0;
    let prevNow = performance.now();
    let simTime = 0;
    let lastUiSync = 0;

    const renderFrame = (now: number) => {
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0.0, (now - prevNow) * 0.001));
      prevNow = now;
      const p = paramsRef.current;

      if (p.isPlaying) {
        simTime += dt;
      }

      flashRef.current.decay = Math.max(0, flashRef.current.decay - dt * 2.1);

      const sim = simRef.current;
      const targetRate = RATE_MAP[p.rate];
      if (sim && p.isPlaying && targetRate > 0) {
        accumRef.current += targetRate * dt;
        const n = Math.min(80, Math.floor(accumRef.current));
        if (n > 0) {
          accumRef.current -= n;
          const recent = sim.sample_trials(n, true);
          if (recent.length >= 3) {
            const idx = recent.length - 3;
            const setting = Math.round(recent[idx]);
            const a = recent[idx + 1];
            const b = recent[idx + 2];
            flashRef.current = { a, b, decay: targetRate >= 80 ? 0.85 : 1.0 };
            if (now - lastUiSync > 110) {
              setLastOutcome({ setting, a, b });
            }
          }
          if (now - lastUiSync > 110) {
            lastUiSync = now;
            syncEmpiricalFromSim(sim);
          }
        }
      }

      const deg = Math.PI / 180;
      const corrAB =
        p.mode === 1
          ? p.purity * (-1 + (2 * wrapDeltaDeg(p.aDeg, p.bDeg)) / 180)
          : -p.purity * Math.cos((p.aDeg - p.bDeg) * deg);

      gl.useProgram(program);
      gl.bindVertexArray(vao);
      gl.uniform2f(uResolution, canvas.width, canvas.height);
      gl.uniform1f(uTime, simTime);
      gl.uniform1f(uAngleA, p.aDeg * deg);
      gl.uniform1f(uAngleAPrime, p.aPrimeDeg * deg);
      gl.uniform1f(uAngleB, p.bDeg * deg);
      gl.uniform1f(uAngleBPrime, p.bPrimeDeg * deg);
      gl.uniform1f(uPurity, p.purity);
      gl.uniform1i(uMode, p.mode);
      gl.uniform1f(uCorrAB, corrAB);
      gl.uniform1f(uFlashOutcomeA, flashRef.current.a);
      gl.uniform1f(uFlashOutcomeB, flashRef.current.b);
      gl.uniform1f(uFlashDecay, flashRef.current.decay);
      gl.uniform1f(
        uStreamSpeed,
        !p.isPlaying ? 0.0 : targetRate === 0 ? 0.35 : targetRate <= 10 ? 0.9 : 1.8,
      );
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      rafId = window.requestAnimationFrame(renderFrame);
    };

    ensureWasm()
      .then(() => {
        if (disposed) return;
        const sim = new BellChshSim();
        simRef.current = sim;
        const p = paramsRef.current;
        sim.configure(p.mode, p.aDeg, p.aPrimeDeg, p.bDeg, p.bPrimeDeg, p.purity);
        setWasmReady(true);
        syncEmpiricalFromSim(sim);
      })
      .catch((err: unknown) => {
        if (disposed) return;
        console.error('Failed to initialize BellChshSim WASM:', err);
        setEngineError('Unable to load the Rust/WASM Bell/CHSH kernel.');
      });

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      if (simRef.current) {
        simRef.current.free();
        simRef.current = null;
      }
      gl.deleteBuffer(posBuffer);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(program);
    };
  }, [syncEmpiricalFromSim]);

  // Direct pointer drag on Alice / Bob analyzer rings in the WebGL viewport
  const updateAngleFromPointer = useCallback((clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    const target = dragTargetRef.current;
    if (!canvas || !target) return;
    const rect = canvas.getBoundingClientRect();
    const minDim = Math.max(1, Math.min(rect.width, rect.height));
    const u = (clientX - rect.left) / Math.max(1, rect.width);
    const v = 1 - (clientY - rect.top) / Math.max(1, rect.height);
    const px = (u - 0.5) * (rect.width / minDim);
    const py = v - 0.5;
    const halfW = 0.5 * (rect.width / minDim);
    const stationOffset = Math.min(0.56, Math.max(0.24, halfW * 0.54));
    const centerX = target === 'alice' ? -stationOffset : stationOffset;
    const centerY = 0.03;
    const deg = normalizeDeg((Math.atan2(px - centerX, py - centerY) * 180) / Math.PI);

    setActivePreset(null);
    if (target === 'alice') {
      setADeg(deg);
    } else {
      setBDeg(deg);
    }
  }, []);

  const handlePointerDown = useCallback(
    (event: React.PointerEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const u = (event.clientX - rect.left) / Math.max(1, rect.width);
      if (u < 0.36) {
        dragTargetRef.current = 'alice';
      } else if (u > 0.64) {
        dragTargetRef.current = 'bob';
      } else {
        return;
      }
      canvas.setPointerCapture(event.pointerId);
      updateAngleFromPointer(event.clientX, event.clientY);
    },
    [updateAngleFromPointer],
  );

  const handlePointerMove = useCallback(
    (event: React.PointerEvent<HTMLCanvasElement>) => {
      if (!dragTargetRef.current) return;
      updateAngleFromPointer(event.clientX, event.clientY);
    },
    [updateAngleFromPointer],
  );

  const handlePointerUp = useCallback((event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragTargetRef.current) return;
    dragTargetRef.current = null;
    try {
      canvasRef.current?.releasePointerCapture(event.pointerId);
    } catch {
      // Ignore if capture was already released.
    }
  }, []);

  const deltaAB = wrapDeltaDeg(aDeg, bDeg);
  const violationSigma =
    empirical.totalTrials > 40 && empirical.sigmaS > 1e-6
      ? (empirical.sAbsHat - 2) / empirical.sigmaS
      : null;

  const mathCards: MathCardSpec[] = useMemo(
    () => [
      {
        id: 'singlet-corr',
        accent: 'emerald',
        title: 'Singlet State & Spin Correlation',
        summary:
          'Entangled spin-½ pairs leave the source in the rotationally invariant Werner state. Drag Alice and Bob’s analyzers to compare quantum cosine correlations against the classical sawtooth bound.',
        latex:
          mode === 0
            ? `E(\\theta_a, \\theta_b) = -p\\cos(\\theta_a - \\theta_b) = ${theory.e00.toFixed(3)}`
            : `E_{\\mathrm{LHV}}(\\Delta\\theta) = p\\left(-1 + \\frac{2|\\Delta\\theta|}{\\pi}\\right) = ${theory.e00.toFixed(3)}`,
        liveRows: [
          { label: 'Analyzer offset Δθ = |a − b|', value: `${deltaAB}°` },
          { label: 'P(same: ++ or −−)', value: `${(theory.pSameAB * 100).toFixed(1)}%` },
          { label: 'P(opposite: +− or −+)', value: `${(theory.pOppAB * 100).toFixed(1)}%` },
          { label: 'E_theory(a, b)', value: theory.e00.toFixed(3) },
          {
            label: 'Ê_empirical(a, b)',
            value: empirical.totalTrials > 0 ? empirical.e0Hat.toFixed(3) : '—',
            highlight: true,
          },
        ],
        note: 'At Δθ = 0° (anti-aligned), a pure singlet yields 100% opposite outcomes even across light-years.',
        symbolGuide: [
          { symbol: 'E(θ_a, θ_b)', meaning: 'Match score from −1 (always opposite) to +1 (always identical).' },
          { symbol: 'Δθ', meaning: 'Angle difference between Alice’s and Bob’s detector rings.' },
          { symbol: 'p', meaning: 'Signal cleanliness (1 = pure entangled twins, 0 = pure static noise).' },
        ],
        actions: [
          { label: 'Anti-Aligned (Δθ=0°)', onApply: () => applyPreset(PRESETS[2]) },
          { label: 'Max Violation Angles', onApply: () => applyPreset(PRESETS[0]) },
        ],
      },
      {
        id: 'chsh-s',
        accent: mode === 0 && theory.violates ? 'emerald' : 'amber',
        title: 'CHSH Bell Parameter |S|',
        summary:
          'Any local hidden-variable theory obeying Einstein locality and realism must satisfy |S| ≤ 2. Quantum mechanics reaches Tsirelson’s bound 2√2 ≈ 2.828.',
        latex: `S = E(a,b) - E(a,b') + E(a',b) + E(a',b') \\implies |S| = ${theory.sAbs.toFixed(3)}`,
        liveRows: [
          { label: 'E(a, b) / E(a, b′)', value: `${theory.e00.toFixed(2)} / ${theory.e01.toFixed(2)}` },
          { label: 'E(a′, b) / E(a′, b′)', value: `${theory.e10.toFixed(2)} / ${theory.e11.toFixed(2)}` },
          { label: 'Theory |S| (limit 2.000)', value: theory.sAbs.toFixed(3) },
          {
            label: 'Observed |Ŝ| ± σ_S',
            value:
              empirical.totalTrials > 0
                ? `${empirical.sAbsHat.toFixed(3)} ± ${empirical.sigmaS.toFixed(3)}`
                : '—',
            highlight: true,
          },
          {
            label: 'Violation significance',
            value:
              violationSigma !== null
                ? `${violationSigma >= 0 ? '+' : ''}${violationSigma.toFixed(1)}σ`
                : 'Sampling…',
          },
        ],
        note:
          mode === 0
            ? theory.violates
              ? 'Bell inequality violated! No shared local instruction set λ can reproduce these joint statistics.'
              : 'Inside the classical bound (|S| ≤ 2). Try purity p = 1.0 and angles (0°, 90°, 45°, 135°).'
            : 'Classical LHV mode strictly enforces |S| ≤ 2.000 regardless of how many pairs you emit.',
        symbolGuide: [
          { symbol: '|S|', meaning: 'Combined CHSH score from all 4 angle pairs (classical limit = 2.00).' },
          { symbol: '2√2 ≈ 2.83', meaning: 'Highest score quantum physics allows (Tsirelson’s bound).' },
          { symbol: 'a, a′ / b, b′', meaning: 'Alice’s and Bob’s primary and backup detector angles.' },
          { symbol: 'σ_S', meaning: 'Statistical wiggle room — shrinks as more pairs are measured.' },
        ],
        actions: [
          { label: 'Quantum 2√2', onApply: () => applyPreset(PRESETS[0]) },
          { label: 'Classical LHV Test', onApply: () => applyPreset(PRESETS[1]) },
        ],
      },
      {
        id: 'no-signaling',
        accent: 'cyan',
        title: 'No-Signaling & Werner Decoherence',
        summary:
          'Even though joint correlations violate Bell’s bound instantaneously, each station alone always sees random 50/50 outcomes—forbidding faster-than-light signaling.',
        latex: `P(A=+1 \\mid a, b) = \\frac{1}{2}, \\quad p_{\\mathrm{crit}} = \\frac{1}{\\sqrt{2}} \\approx 0.707`,
        liveRows: [
          { label: 'Entanglement purity p', value: purity.toFixed(2) },
          { label: 'Alice local P(+1)', value: `${(empirical.aliceUpFrac * 100).toFixed(1)}%` },
          { label: 'Bob local P(+1)', value: `${(empirical.bobUpFrac * 100).toFixed(1)}%` },
          { label: 'Total measured pairs N', value: empirical.totalTrials.toLocaleString(), highlight: true },
        ],
        note: 'Below purity p = 1/√2 ≈ 0.707, isotropic noise restores a local hidden-variable explanation even for quantum states.',
        symbolGuide: [
          { symbol: 'P(A=+1)', meaning: 'Alice’s local odds of seeing Spin Up (always ~50/50!).' },
          { symbol: 'p_crit', meaning: 'Noise tipping point (~71% clean) below which the quantum advantage fades.' },
        ],
        actions: [{ label: 'Set p = 0.71 Threshold', onApply: () => applyPreset(PRESETS[3]) }],
      },
    ],
    [applyPreset, deltaAB, empirical, mode, purity, theory, violationSigma],
  );

  const intuitionCards: IntuitionCardSpec[] = useMemo(
    () => [
      {
        id: 'b-int-cheatsheet',
        accent: 'emerald',
        title: 'The "Pre-Agreed Cheat-Sheet" Test',
        whatYouSee:
          'A glowing crystal fires pairs of linked particles left to Alice and right to Bob. Each detector randomly answers Up (+1) or Down (−1). Compare Quantum Entangled mode against Classical Cheat-Sheet mode.',
        whyItMatters:
          'Einstein wondered if twin particles secretly carried hidden instructions ("cheat sheets") decided at birth. Bell proved any cheat sheet — no matter how clever — can never score above |S| = 2.00. Real entangled pairs hit 2.83.',
        realWorld:
          'Experiments closing the final loopholes won the 2022 Nobel Prize in Physics, confirming our universe isn’t secretly obeying local pre-written answers.',
        legend: [
          { swatch: 'bg-cyan-400', label: 'Alice (Left)', meaning: 'Rotates angles a and backup a′.' },
          { swatch: 'bg-emerald-400', label: 'Bob (Right)', meaning: 'Rotates angles b and backup b′ (amber in Classical mode).' },
          { swatch: 'bg-rose-400', label: 'Up / Down Horns', meaning: 'Green = +1 (Up), Red = −1 (Down) flashes on arrival.' },
        ],
        actions: [
          { label: 'Quantum 2.83', onApply: () => applyPreset(PRESETS[0]) },
          { label: 'Classical ≤ 2.00', onApply: () => applyPreset(PRESETS[1]) },
        ],
      },
      {
        id: 'b-int-four-angles',
        accent: 'amber',
        title: 'Why Are There 4 Angles (a, a′, b, b′)?',
        whatYouSee:
          'Each station actually flips between two detector settings: Alice uses primary (a) or dashed backup (a′), and Bob uses (b) or (b′).',
        whyItMatters:
          'If you only test one matching angle (Δθ = 0°), a simple cheat sheet ("always do the opposite of your twin") can fake quantum results. Staggering angles by 45° creates a math trap no cheat sheet can survive.',
        realWorld:
          'The optimal magic angles (0°, 90°, 45°, 135°) maximize the gap between quantum cosine curves and classical straight-line limits.',
        actions: [
          { label: 'Same Angle (Δθ=0°)', onApply: () => applyPreset(PRESETS[2]) },
        ],
      },
      {
        id: 'b-int-no-ftl',
        accent: 'cyan',
        title: 'Why You Still Can’t Text Faster Than Light',
        whatYouSee:
          'Watch Alice’s local outcome stats inside Live Math: even while |S| smashes past 2.00, Alice sees 50% Up and 50% Down completely at random — no matter how Bob spins his ring.',
        whyItMatters:
          'The spooky link only appears later when Alice and Bob call each other and compare notebooks. Neither side can steer the other’s coin flips to send Morse code.',
        realWorld:
          'Banks and governments use this exact rule for quantum encryption: any eavesdropper tampering with the beam immediately drops |S| below 2 and gets caught.',
      },
    ],
    [applyPreset],
  );

  const narrator = useMemo(() => {
    if (mode === 1) {
      return {
        headline: 'Classical Cheat-Sheet Mode',
        text: 'Each pair carries pre-agreed hidden instructions (λ). No matter how you rotate Alice and Bob, the CHSH score |S| stays trapped at or below 2.00.',
      };
    }
    if (purity <= 0.71) {
      return {
        headline: 'Noise Tipping Point',
        text: `Signal cleanliness is ${(purity * 100).toFixed(0)}%. Below ~71%, random background noise masks entanglement and pulls |S| back inside the classical 2.00 ceiling.`,
      };
    }
    if (deltaAB <= 3) {
      return {
        headline: 'Opposite Twins Matched',
        text: 'Alice and Bob are pointing at the same angle (Δθ ≈ 0°). Every pure entangled pair lands on exact opposite results (+− or −+) even though each side looks random.',
      };
    }
    if (theory.violates) {
      const scoreText = empirical.totalTrials > 0 ? empirical.sAbsHat.toFixed(2) : theory.sAbs.toFixed(2);
      return {
        headline: 'Classical Limit Broken',
        text: `Scoring |S| = ${scoreText} — past Bell’s 2.00 limit! No pre-agreed cheat sheet can reproduce these correlations between Alice and Bob.`,
      };
    }
    return {
      headline: 'Stagger Angles to Test Bell',
      text: 'At your current angles, |S| stays at or below 2.00. Try offsetting Alice and Bob by 45° (Max Violation) to push quantum correlation up to 2.83.',
    };
  }, [deltaAB, empirical.sAbsHat, empirical.totalTrials, mode, purity, theory.sAbs, theory.violates]);

  const missionSteps: MissionStepSpec[] = useMemo(
    () => [
      {
        id: 'bell-twins',
        title: 'Check Opposite Twins',
        prompt: 'Set Alice and Bob to the same angle (Δθ = 0°) in Quantum mode with high cleanliness to watch pairs land opposite.',
        aha: 'When aligned, every entangled pair flashes opposite signs (+− or −+) 100% of the time — yet each side alone is still a random coin flip.',
        isComplete: mode === 0 && deltaAB <= 3 && purity >= 0.95,
        autoApplyLabel: 'Align Rings',
        onAutoApply: () => applyPreset(PRESETS[2]),
      },
      {
        id: 'bell-lhv',
        title: 'Test a Cheat-Sheet',
        prompt: 'Switch to Classical Cheat-Sheet (λ) and measure at least 40 pairs to see where the |S| gauge stalls.',
        aha: 'Even with ideal hidden instructions, the classical gauge hits a brick wall at 2.00 and can never break into the green zone.',
        isComplete: mode === 1 && empirical.totalTrials >= 40,
        autoApplyLabel: 'Run Classical Test',
        onAutoApply: () => applyPreset(PRESETS[1]),
      },
      {
        id: 'bell-violate',
        title: 'Break the 2.00 Limit',
        prompt: 'Switch back to Quantum Entangled with optimal angles (0°, 90°, 45°, 135°) and measure 80+ pairs until |Ŝ| passes 2.15.',
        aha: 'You just beat Bell’s inequality! Nature creates stronger correlations than any pre-written local rulebook allows.',
        isComplete: mode === 0 && theory.violates && empirical.totalTrials >= 80 && empirical.sAbsHat > 2.15,
        autoApplyLabel: 'Quantum Max 2.83',
        onAutoApply: () => {
          applyPreset(PRESETS[0]);
          setRate('flood');
        },
      },
    ],
    [applyPreset, deltaAB, empirical.sAbsHat, empirical.totalTrials, mode, purity, theory.violates],
  );

  const anatomyCallouts: AnatomyCalloutSpec[] = useMemo(
    () => [
      {
        id: 'bell-source',
        xPct: 50,
        yPct: 47,
        placement: 'above',
        align: 'center',
        accent: mode === 0 ? 'emerald' : 'amber',
        title: 'Entangled Pair Source',
        detail:
          mode === 0
            ? 'Creates linked twin particles moving opposite ways.'
            : 'Packs pre-agreed hidden answers (λ) into each pair.',
      },
      {
        id: 'bell-alice',
        xPct: 23,
        yPct: 44,
        placement: 'above',
        align: 'center',
        accent: 'cyan',
        title: "Alice's Rotatable Detector",
        detail: 'Drag to spin angle a; dashed line marks backup a′.',
      },
      {
        id: 'bell-bob',
        xPct: 73,
        yPct: 66,
        placement: 'below',
        align: 'right',
        accent: mode === 0 ? 'emerald' : 'amber',
        title: "Bob's Rotatable Detector",
        detail: 'Drag to spin angle b; dashed line marks backup b′.',
      },
      {
        id: 'bell-horns',
        xPct: 12,
        yPct: 34,
        placement: 'below',
        align: 'left',
        accent: 'rose',
        title: 'Up (+1) / Down (−1) Horns',
        detail: 'Green flashes Spin Up; red flashes Spin Down.',
      },
    ],
    [mode],
  );

  const meterPercent = (val: number) => Math.min(100, Math.max(0, (val / 3.0) * 100));
  const settingLabels = ['(a,b)', "(a,b')", "(a',b)", "(a',b')"];

  return (
    <div className="relative flex h-full w-full overflow-hidden bg-black text-white select-none">
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {/* Header */}
        <header className="z-20 flex shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-neutral-950/90 px-2.5 py-2 backdrop-blur-md sm:px-4">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to laboratories"
              className="flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-neutral-200 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-emerald-400"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-sm font-bold tracking-tight text-white sm:text-base">
                  Bell&apos;s Inequality &amp; CHSH
                </h1>
                <span
                  className={`hidden shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider sm:inline-flex ${
                    mode === 0
                      ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
                      : 'border-amber-400/35 bg-amber-500/15 text-amber-200'
                  }`}
                >
                  {mode === 0 ? 'Quantum Entangled' : 'Classical Cheat-Sheet'}
                </span>
              </div>
              <p className="hidden truncate text-[11px] text-neutral-400 md:block">
                Drag Alice or Bob detector rings · prove entanglement beats pre-agreed answers
              </p>
            </div>
          </div>

          <nav aria-label="Discovery presets" className="hidden items-center gap-1.5 xl:flex">
            {PRESETS.map((preset) => {
              const active = activePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className={`min-h-9 cursor-pointer whitespace-nowrap rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                    active
                      ? preset.mode === 1
                        ? 'border-amber-400/50 bg-amber-500/20 text-amber-100'
                        : 'border-emerald-400/50 bg-emerald-500/20 text-emerald-100'
                      : 'border-white/10 bg-white/[0.03] text-neutral-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {preset.shortLabel}
                </button>
              );
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsPlaying((prev) => !prev)}
              aria-label={isPlaying ? 'Pause simulation' : 'Play simulation'}
              className={`flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-colors sm:px-3 ${
                isPlaying
                  ? 'border-white/15 bg-white/[0.06] text-white hover:bg-white/12'
                  : 'border-emerald-400/45 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
              }`}
            >
              {isPlaying ? (
                <Pause className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Play className="h-4 w-4" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">{isPlaying ? 'Pause' : 'Play'}</span>
            </button>

            <button
              type="button"
              onClick={handleReset}
              aria-label="Reset simulation"
              className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-neutral-200 transition-colors hover:bg-white/10 hover:text-white"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setShowLabels((prev) => !prev)}
              aria-pressed={showLabels}
              aria-label={showLabels ? 'Hide canvas labels' : 'Show canvas labels'}
              className={`flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium transition-colors sm:px-3 ${
                showLabels
                  ? 'border-emerald-400/55 bg-emerald-500/20 text-emerald-100'
                  : 'border-white/15 bg-white/[0.04] text-neutral-200 hover:bg-white/10'
              }`}
            >
              <Tag className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Labels</span>
            </button>

            <button
              type="button"
              onClick={() => setIsMathOpen((prev) => !prev)}
              aria-pressed={isMathOpen}
              className={`flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                isMathOpen
                  ? 'border-emerald-400/50 bg-emerald-500/25 text-emerald-100'
                  : 'border-white/15 bg-white/[0.05] text-neutral-100 hover:bg-white/12'
              }`}
            >
              <Sigma className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">{isMathOpen ? 'Hide Guide' : 'Explain & Math'}</span>
            </button>
          </div>
        </header>

        {/* Live Plain-English Narrator + 3-Step Mini-Missions */}
        <LabStageGuide
          accent={mode === 0 ? 'emerald' : 'amber'}
          narratorHeadline={narrator.headline}
          narratorText={narrator.text}
          steps={missionSteps}
        />

        {/* Interactive WebGL2 Optical Bench */}
        <div className="relative min-h-0 w-full flex-1 overflow-hidden bg-[#04070e]">
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="block h-full w-full cursor-grab touch-none active:cursor-grabbing"
            aria-label="Interactive Bell inequality optical bench with Alice and Bob rotatable Stern-Gerlach analyzers"
          />

          {/* Interactive Plain-English HUD Chips */}
          <div className="pointer-events-none absolute top-2.5 left-2.5 z-10 flex max-w-[calc(100%-235px)] flex-wrap items-center gap-1.5">
            <HudMetricChip
              label="Alice"
              value={`a=${aDeg}° · a′=${aPrimeDeg}°`}
              accent="cyan"
              tooltip="Alice’s detector flips between primary angle (a) and backup angle (a′). Drag her ring to spin a."
            />
            <HudMetricChip
              label="Bob"
              value={`b=${bDeg}° · b′=${bPrimeDeg}°`}
              accent={mode === 0 ? 'emerald' : 'amber'}
              tooltip="Bob’s detector flips between primary angle (b) and backup angle (b′). Drag his ring to spin b."
            />
            <HudMetricChip
              label="Angle Gap"
              value={`Δθ=${deltaAB}° · ${(purity * 100).toFixed(0)}% clean`}
              className="hidden sm:inline-flex"
              tooltip="Difference between Alice’s and Bob’s angles, plus signal cleanliness p (below 71% noise washes out Bell violation)."
            />
            {lastOutcome && (
              <HudMetricChip
                label={settingLabels[lastOutcome.setting]}
                value={`A${lastOutcome.a > 0 ? '↑' : '↓'} B${lastOutcome.b > 0 ? '↑' : '↓'}`}
                tooltip="Most recent measured twin pair showing which angle combo ran and whether each side saw Up (↑) or Down (↓)."
              />
            )}
          </div>

          {/* Toggleable On-Canvas Anatomy Labels (disabled by default) */}
          <AnatomyOverlay isOpen={showLabels} callouts={anatomyCallouts} />

          {/* CHSH Bell Scoreboard HUD */}
          <aside
            aria-label="CHSH Bell Scoreboard"
            className="absolute top-2.5 right-2.5 z-10 w-[min(220px,46vw)] space-y-2 rounded-2xl border border-white/15 bg-neutral-950/82 p-3 backdrop-blur-md shadow-[0_10px_30px_rgba(0,0,0,0.55)]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-mono uppercase tracking-wider text-neutral-400">
                Entanglement Score |S|
              </span>
              <span
                className={`rounded-md px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase ${
                  theory.violates
                    ? 'bg-emerald-500/20 text-emerald-200'
                    : 'bg-amber-500/20 text-amber-200'
                }`}
              >
                {theory.violates ? 'Breaks Classical (> 2)' : 'Classical Limit (≤ 2)'}
              </span>
            </div>

            <div className="flex items-baseline justify-between gap-2 font-mono tabular-nums">
              <span
                className={`text-xl font-bold leading-none ${
                  empirical.totalTrials > 0 && empirical.sAbsHat > 2.0
                    ? 'text-emerald-300'
                    : mode === 1
                      ? 'text-amber-300'
                      : 'text-white'
                }`}
              >
                {empirical.totalTrials > 0 ? empirical.sAbsHat.toFixed(2) : theory.sAbs.toFixed(2)}
              </span>
              <span className="text-[10px] text-neutral-400">
                {empirical.totalTrials > 0
                  ? `±${empirical.sigmaS.toFixed(2)} · N=${empirical.totalTrials.toLocaleString()}`
                  : `Theory ${theory.sAbs.toFixed(2)}`}
              </span>
            </div>

            {/* |S| Meter Bar (0 to 3.0) with 2.00 Classical and 2.83 Tsirelson markers */}
            <div className="space-y-1">
              <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className={`h-full transition-all duration-150 ${
                    (empirical.totalTrials > 0 ? empirical.sAbsHat : theory.sAbs) > 2.0
                      ? 'bg-gradient-to-r from-cyan-400 via-emerald-400 to-emerald-300'
                      : 'bg-gradient-to-r from-amber-500 to-amber-300'
                  }`}
                  style={{
                    width: `${meterPercent(empirical.totalTrials > 0 ? empirical.sAbsHat : theory.sAbs)}%`,
                  }}
                />
                {/* Classical Limit marker at |S| = 2.0 */}
                <span
                  aria-hidden="true"
                  className="absolute top-0 bottom-0 w-0.5 bg-amber-300"
                  style={{ left: `${meterPercent(2.0)}%` }}
                />
                {/* Tsirelson Bound marker at 2√2 ≈ 2.828 */}
                <span
                  aria-hidden="true"
                  className="absolute top-0 bottom-0 w-0.5 bg-emerald-200"
                  style={{ left: `${meterPercent(2 * Math.SQRT2)}%` }}
                />
              </div>
              <div className="flex justify-between font-mono text-[9px] text-neutral-400">
                <span>0</span>
                <span className="text-amber-300">2.00 Classical</span>
                <span className="text-emerald-200">2.83 Quantum</span>
              </div>
            </div>

            {/* Live Correlation Curve SVG */}
            <CorrelationMiniPlot
              mode={mode}
              purity={purity}
              deltaDeg={deltaAB}
              currentCorr={theory.e00}
            />

            {/* Compact (a,b) coincidence counter */}
            <div className="hidden grid-cols-4 gap-1 font-mono text-[9px] text-neutral-300 tabular-nums sm:grid">
              <span className="rounded bg-white/5 px-1 py-0.5 text-center">++ {coincCounts[0]}</span>
              <span className="rounded bg-white/5 px-1 py-0.5 text-center">+− {coincCounts[1]}</span>
              <span className="rounded bg-white/5 px-1 py-0.5 text-center">−+ {coincCounts[2]}</span>
              <span className="rounded bg-white/5 px-1 py-0.5 text-center">−− {coincCounts[3]}</span>
            </div>
          </aside>

          {/* Bottom station guide caption */}
          <div className="pointer-events-none absolute bottom-2.5 left-1/2 hidden -translate-x-1/2 items-center gap-3 rounded-full border border-white/10 bg-neutral-950/75 px-3 py-1 font-mono text-[10px] text-neutral-300 backdrop-blur-md md:flex">
            <span className="text-cyan-300">← Drag Alice Ring (a)</span>
            <span className="text-white/25">|</span>
            <span>EPR Source ({mode === 0 ? 'Singlet |Ψ⁻⟩' : 'Shared Axis λ'})</span>
            <span className="text-white/25">|</span>
            <span className={mode === 0 ? 'text-emerald-300' : 'text-amber-300'}>
              Drag Bob Ring (b) →
            </span>
          </div>

          {!wasmReady && !engineError && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/75 backdrop-blur-sm">
              <div className="flex items-center gap-2.5 rounded-2xl border border-white/15 bg-neutral-950/90 px-4 py-3 text-sm text-emerald-200">
                <Sparkles className="h-4 w-4 animate-pulse" aria-hidden="true" />
                Initializing Rust/WASM Bell solver…
              </div>
            </div>
          )}

          {engineError && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/85 p-6">
              <div className="max-w-sm rounded-2xl border border-rose-500/35 bg-neutral-950 p-5 text-center">
                <p className="text-sm font-semibold text-rose-300">{engineError}</p>
                <p className="mt-1.5 text-xs text-neutral-400">
                  Try a modern browser with WebGL2 and WebAssembly enabled.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Mobile collapsible controls (<1024px) */}
        <div className="z-20 shrink-0 border-t border-white/10 bg-neutral-950/95 backdrop-blur-xl lg:hidden">
          <div className="flex items-center gap-2 px-2.5 py-2">
            <button
              type="button"
              onClick={() => setIsMobileControlsOpen((prev) => !prev)}
              aria-expanded={isMobileControlsOpen}
              className="flex min-h-11 flex-1 cursor-pointer items-center justify-between gap-2 rounded-xl border border-white/15 bg-white/[0.05] px-3 text-xs font-semibold text-white"
            >
              <span className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                Controls · {mode === 0 ? 'Quantum Entangled' : 'Classical Cheat-Sheet'}
              </span>
              {isMobileControlsOpen ? (
                <ChevronDown className="h-4 w-4 text-neutral-400" aria-hidden="true" />
              ) : (
                <ChevronUp className="h-4 w-4 text-neutral-400" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={handleFireSinglePair}
              className="flex min-h-11 cursor-pointer items-center gap-1 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-100"
            >
              <Zap className="h-3.5 w-3.5" aria-hidden="true" />1 Pair
            </button>
            <button
              type="button"
              onClick={handleClearCounts}
              aria-label="Clear counts"
              className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-xl border border-white/15 bg-white/[0.04] text-neutral-300"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {isMobileControlsOpen && (
            <div className="max-h-[44dvh] space-y-3 overflow-y-auto border-t border-white/10 px-3 pt-3 pb-4">
              <div className="grid grid-cols-2 gap-1.5">
                {PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className={`min-h-11 cursor-pointer rounded-xl border px-2 text-xs font-medium ${
                      activePreset === preset.id
                        ? preset.mode === 1
                          ? 'border-amber-400/50 bg-amber-500/20 text-amber-100'
                          : 'border-emerald-400/50 bg-emerald-500/20 text-emerald-100'
                        : 'border-white/10 bg-white/[0.03] text-neutral-300'
                    }`}
                  >
                    {preset.shortLabel}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setActivePreset(null);
                    setMode(0);
                  }}
                  className={`min-h-11 cursor-pointer rounded-xl border text-xs font-semibold ${
                    mode === 0
                      ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-100'
                      : 'border-white/10 bg-white/[0.03] text-neutral-300'
                  }`}
                >
                  Quantum Entangled
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActivePreset(null);
                    setMode(1);
                  }}
                  className={`min-h-11 cursor-pointer rounded-xl border text-xs font-semibold ${
                    mode === 1
                      ? 'border-amber-400/50 bg-amber-500/20 text-amber-100'
                      : 'border-white/10 bg-white/[0.03] text-neutral-300'
                  }`}
                >
                  Classical Cheat-Sheet
                </button>
              </div>

              <div className="grid grid-cols-4 gap-1">
                {EMISSION_RATES.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setRate(r.id)}
                    className={`min-h-10 cursor-pointer rounded-lg border text-[11px] font-medium ${
                      rate === r.id
                        ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-100'
                        : 'border-white/10 bg-white/[0.03] text-neutral-300'
                    }`}
                  >
                    {r.shortLabel}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
                  <div className="flex justify-between text-[11px]">
                    <label htmlFor="bell-a-mob" className="text-cyan-200">Alice a</label>
                    <span className="font-mono text-white">{aDeg}°</span>
                  </div>
                  <input
                    id="bell-a-mob"
                    type="range"
                    min={0}
                    max={359}
                    step={1}
                    value={aDeg}
                    aria-valuetext={`${aDeg} degrees`}
                    onChange={(e) => {
                      setActivePreset(null);
                      setADeg(Number(e.target.value));
                    }}
                    className="entangle-slider"
                  />
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
                  <div className="flex justify-between text-[11px]">
                    <label htmlFor="bell-b-mob" className="text-emerald-200">Bob b</label>
                    <span className="font-mono text-white">{bDeg}°</span>
                  </div>
                  <input
                    id="bell-b-mob"
                    type="range"
                    min={0}
                    max={359}
                    step={1}
                    value={bDeg}
                    aria-valuetext={`${bDeg} degrees`}
                    onChange={(e) => {
                      setActivePreset(null);
                      setBDeg(Number(e.target.value));
                    }}
                    className="entangle-slider entangle-slider-emerald"
                  />
                </div>
              </div>

              <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/20 px-3 py-2">
                <div className="flex justify-between text-[11px]">
                  <label htmlFor="bell-p-mob" className="text-emerald-200">
                    Signal Cleanliness (p)
                  </label>
                  <span className="font-mono text-white">{purity.toFixed(2)}</span>
                </div>
                <input
                  id="bell-p-mob"
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={purity}
                  aria-valuetext={`purity ${purity.toFixed(2)}`}
                  onChange={(e) => {
                    setActivePreset(null);
                    setPurity(Number(e.target.value));
                  }}
                  className="entangle-slider entangle-slider-emerald"
                />
              </div>
            </div>
          )}
        </div>

        {/* Desktop control dock (>=1024px) */}
        <footer className="z-20 hidden shrink-0 flex-col gap-2 border-t border-white/10 bg-neutral-950/92 px-4 py-2.5 backdrop-blur-xl lg:flex">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5" role="group" aria-label="Source physics">
              <button
                type="button"
                aria-pressed={mode === 0}
                onClick={() => {
                  setActivePreset(null);
                  setMode(0);
                }}
                className={`min-h-9 cursor-pointer rounded-lg border px-3 text-xs font-semibold transition-colors ${
                  mode === 0
                    ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-100'
                    : 'border-white/10 bg-white/[0.03] text-neutral-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                Quantum Entangled (|Ψ⁻⟩)
              </button>
              <button
                type="button"
                aria-pressed={mode === 1}
                onClick={() => {
                  setActivePreset(null);
                  setMode(1);
                }}
                className={`min-h-9 cursor-pointer rounded-lg border px-3 text-xs font-semibold transition-colors ${
                  mode === 1
                    ? 'border-amber-400/50 bg-amber-500/20 text-amber-100'
                    : 'border-white/10 bg-white/[0.03] text-neutral-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                Classical Cheat-Sheet (λ)
              </button>
            </div>

            <div className="flex items-center gap-1.5 xl:hidden">
              {PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className={`min-h-9 cursor-pointer rounded-lg border px-2 text-[11px] font-medium ${
                    activePreset === preset.id
                      ? preset.mode === 1
                        ? 'border-amber-400/50 bg-amber-500/20 text-amber-100'
                        : 'border-emerald-400/50 bg-emerald-500/20 text-emerald-100'
                      : 'border-white/10 bg-white/[0.03] text-neutral-300 hover:bg-white/10'
                  }`}
                >
                  {preset.shortLabel}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleFireSinglePair}
                className="flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-100 transition-colors hover:bg-emerald-500/25"
              >
                <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                Fire 1 Pair
              </button>

              <div className="flex overflow-hidden rounded-lg border border-white/10 bg-black/50 p-0.5">
                {EMISSION_RATES.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    title={r.label}
                    onClick={() => setRate(r.id)}
                    className={`min-h-8 cursor-pointer rounded-md px-2 text-[11px] font-medium transition-colors ${
                      rate === r.id
                        ? 'bg-emerald-500/25 text-emerald-100'
                        : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    {r.shortLabel}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={handleClearCounts}
                className="flex min-h-9 cursor-pointer items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-[11px] font-medium text-neutral-300 transition-colors hover:bg-white/10 hover:text-white"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Clear
              </button>
            </div>
          </div>

          <div className="grid grid-cols-5 gap-2.5">
            <div className="min-w-0 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <label htmlFor="bell-a" className="text-cyan-200">Alice Angle a</label>
                <span className="font-mono text-white tabular-nums">{aDeg}°</span>
              </div>
              <input
                id="bell-a"
                type="range"
                min={0}
                max={359}
                step={1}
                value={aDeg}
                aria-valuetext={`${aDeg} degrees`}
                onChange={(e) => {
                  setActivePreset(null);
                  setADeg(Number(e.target.value));
                }}
                className="entangle-slider"
              />
            </div>

            <div className="min-w-0 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <label htmlFor="bell-ap" className="text-neutral-300">Alice Backup a′</label>
                <span className="font-mono text-white tabular-nums">{aPrimeDeg}°</span>
              </div>
              <input
                id="bell-ap"
                type="range"
                min={0}
                max={359}
                step={1}
                value={aPrimeDeg}
                aria-valuetext={`${aPrimeDeg} degrees`}
                onChange={(e) => {
                  setActivePreset(null);
                  setAPrimeDeg(Number(e.target.value));
                }}
                className="entangle-slider entangle-slider-amber"
              />
            </div>

            <div className="min-w-0 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <label htmlFor="bell-b" className="text-emerald-200">Bob Angle b</label>
                <span className="font-mono text-white tabular-nums">{bDeg}°</span>
              </div>
              <input
                id="bell-b"
                type="range"
                min={0}
                max={359}
                step={1}
                value={bDeg}
                aria-valuetext={`${bDeg} degrees`}
                onChange={(e) => {
                  setActivePreset(null);
                  setBDeg(Number(e.target.value));
                }}
                className="entangle-slider entangle-slider-emerald"
              />
            </div>

            <div className="min-w-0 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <label htmlFor="bell-bp" className="text-neutral-300">Bob Backup b′</label>
                <span className="font-mono text-white tabular-nums">{bPrimeDeg}°</span>
              </div>
              <input
                id="bell-bp"
                type="range"
                min={0}
                max={359}
                step={1}
                value={bPrimeDeg}
                aria-valuetext={`${bPrimeDeg} degrees`}
                onChange={(e) => {
                  setActivePreset(null);
                  setBPrimeDeg(Number(e.target.value));
                }}
                className="entangle-slider entangle-slider-amber"
              />
            </div>

            <div className="min-w-0 rounded-xl border border-emerald-500/30 bg-emerald-950/25 px-3 py-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <label htmlFor="bell-p" className="font-semibold text-emerald-200">Cleanliness (p)</label>
                <span className="font-mono font-bold text-white tabular-nums">
                  {purity.toFixed(2)}
                </span>
              </div>
              <input
                id="bell-p"
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={purity}
                aria-valuetext={`purity ${purity.toFixed(2)}`}
                onChange={(e) => {
                  setActivePreset(null);
                  setPurity(Number(e.target.value));
                }}
                className="entangle-slider entangle-slider-emerald"
              />
            </div>
          </div>
        </footer>
      </div>

      <MathReveal
        isOpen={isMathOpen}
        onClose={() => setIsMathOpen(false)}
        title="Entanglement & Bell Guide"
        subtitle="Plain-English intuition & live Rust/WASM statistics"
        intuitionCards={intuitionCards}
        cards={mathCards}
      />
    </div>
  );
};

export default BellInequalityLab;
