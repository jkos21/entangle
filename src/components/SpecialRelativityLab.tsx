import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Compass,
  Pause,
  Play,
  RotateCcw,
  Sigma,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import MathReveal from './MathReveal';
import {
  relativityFragmentShaderSource,
  relativityVertexShaderSource,
} from './shaders/lorentzCorridor';
import {
  ensureWasm,
  fallbackSrTelemetry,
  fallbackTwinMissionState,
  getSrTelemetry,
  getTwinMissionState,
} from '../physics/wasmEngine';
import type { MathCardSpec } from '../types/experiments';

export interface SpecialRelativityLabProps {
  onBack: () => void;
  initialPreset?: string | null;
}

type FrameViewMode = 0 | 1; // 0 = Pilot Optical, 1 = Dual-Frame Split S / S'

interface PresetConfig {
  id: string;
  label: string;
  shortLabel: string;
  beta: number;
  restLength: number;
  lifetime: number;
  viewMode: FrameViewMode;
  twinMode: boolean;
  showMinkowski: boolean;
}

const PRESETS: ReadonlyArray<PresetConfig> = [
  {
    id: 'headlight-cone',
    label: 'Relativistic Starflight',
    shortLabel: 'Starflight 0.90c',
    beta: 0.9,
    restLength: 10.0,
    lifetime: 2.2,
    viewMode: 0,
    twinMode: false,
    showMinkowski: false,
  },
  {
    id: 'muon-transit',
    label: 'Atmospheric Muon Survival',
    shortLabel: 'Muon Survival',
    beta: 0.994,
    restLength: 15.0,
    lifetime: 2.2,
    viewMode: 1,
    twinMode: false,
    showMinkowski: false,
  },
  {
    id: 'terrell-gates',
    label: 'Frame Contraction & Clock',
    shortLabel: 'Frame Contraction',
    beta: 0.85,
    restLength: 8.0,
    lifetime: 2.2,
    viewMode: 1,
    twinMode: false,
    showMinkowski: true,
  },
  {
    id: 'twin-paradox',
    label: 'Twin Round-Trip Mission',
    shortLabel: 'Twin Paradox',
    beta: 0.95,
    restLength: 12.0,
    lifetime: 2.2,
    viewMode: 0,
    twinMode: true,
    showMinkowski: true,
  },
];

function resolveInitialPreset(presetId?: string | null): PresetConfig {
  if (!presetId) return PRESETS[0];
  return PRESETS.find((p) => p.id === presetId) ?? PRESETS[0];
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
    console.error('Relativity shader compile error:', gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

interface MinkowskiDiagramProps {
  beta: number;
  twinMode: boolean;
  twinProgress: number;
  targetDist: number;
  earthTime: number;
  earthSim: number;
  shipPos: number;
  totalEarth: number;
}

const MinkowskiDiagram: React.FC<MinkowskiDiagramProps> = ({
  beta,
  twinMode,
  twinProgress,
  targetDist,
  earthTime,
  earthSim,
  shipPos,
  totalEarth,
}) => {
  const size = 186;
  const padL = 22;
  const padR = 12;
  const padT = 14;
  const padB = 20;
  const w = size - padL - padR;
  const h = size - padT - padB;

  const maxT = twinMode ? Math.max(2, totalEarth) : 10;
  const maxX = twinMode ? Math.max(2, targetDist * 1.15) : 10;
  const toX = (x: number) => padL + (x / maxX) * w;
  const toY = (ct: number) => padT + h - (ct / maxT) * h;

  let shipPath = '';
  if (twinMode) {
    const steps = 40;
    for (let i = 0; i <= steps; i++) {
      const s = getTwinMissionState(i / steps, Math.max(0.05, Math.abs(beta)), targetDist);
      shipPath += `${i === 0 ? 'M' : 'L'}${toX(s.shipPos).toFixed(1)},${toY(s.earthTime).toFixed(1)} `;
    }
  } else {
    const endX = Math.min(maxX, beta * maxT);
    const endT = beta > 0.01 ? endX / beta : maxT;
    shipPath = `M${toX(0).toFixed(1)},${toY(0).toFixed(1)} L${toX(endX).toFixed(1)},${toY(endT).toFixed(1)}`;
  }

  const curX = twinMode ? shipPos : Math.min(maxX * 0.65, beta * maxT * 0.55);
  const curT = twinMode ? earthTime : maxT * 0.55;
  const simEarthT = twinMode ? earthSim : Math.max(0, curT - beta * curX);

  // Light cone diagonal from origin
  const coneEnd = Math.min(maxX, maxT);

  return (
    <aside
      aria-label="Minkowski spacetime diagram"
      className="w-[186px] rounded-2xl border border-amber-400/25 bg-neutral-950/84 p-2 backdrop-blur-md shadow-[0_10px_28px_rgba(0,0,0,0.55)]"
    >
      <div className="mb-1 flex items-center justify-between px-1 font-mono text-[9px] uppercase tracking-wider text-amber-200">
        <span>Minkowski (x, ct)</span>
        <span>{twinMode ? `${Math.round(twinProgress * 100)}%` : `β=${beta.toFixed(2)}`}</span>
      </div>
      <svg
        role="img"
        aria-label={
          twinMode
            ? `Minkowski diagram showing symmetric twin round trip to ${targetDist.toFixed(1)} light-years. Simultaneous Earth time jumps during turnaround.`
            : `Minkowski diagram showing ship worldline at beta ${beta.toFixed(2)} and tilted simultaneity line.`
        }
        viewBox={`0 0 ${size} ${size}`}
        className="block h-[160px] w-full rounded-xl border border-white/10 bg-black/60"
      >
        {/* 45° light cone */}
        <line
          x1={toX(0)}
          y1={toY(0)}
          x2={toX(coneEnd)}
          y2={toY(coneEnd)}
          stroke="rgba(253,224,71,0.35)"
          strokeWidth="1"
          strokeDasharray="3 3"
        />
        {/* Axes */}
        <line x1={padL} y1={toY(0)} x2={size - padR} y2={toY(0)} stroke="rgba(255,255,255,0.28)" />
        <line x1={padL} y1={padT} x2={padL} y2={toY(0)} stroke="rgba(34,211,238,0.65)" strokeWidth="1.5" />

        {/* Turnaround distance line in twin mode */}
        {twinMode && (
          <line
            x1={toX(targetDist)}
            y1={padT}
            x2={toX(targetDist)}
            y2={toY(0)}
            stroke="rgba(168,85,247,0.35)"
            strokeDasharray="2 2"
          />
        )}

        {/* Ship worldline */}
        <path d={shipPath} fill="none" stroke="#fbbf24" strokeWidth="2" />

        {/* Tilted line of simultaneity */}
        <line
          x1={toX(0)}
          y1={toY(simEarthT)}
          x2={toX(curX)}
          y2={toY(curT)}
          stroke="#34d399"
          strokeWidth="1.5"
          strokeDasharray="3 2"
        />

        {/* Event markers */}
        <circle cx={toX(0)} cy={toY(simEarthT)} r="3.2" fill="#34d399" />
        <circle cx={toX(curX)} cy={toY(curT)} r="3.6" fill="#fbbf24" stroke="#05070d" strokeWidth="1" />

        <text x={padL - 4} y={padT + 4} textAnchor="end" fill="#67e8f9" fontSize="8" fontFamily="monospace">
          ct
        </text>
        <text x={size - padR} y={size - 5} textAnchor="end" fill="#cbd5e1" fontSize="8" fontFamily="monospace">
          x
        </text>
        <text x={toX(coneEnd) - 2} y={toY(coneEnd) + 9} textAnchor="end" fill="#fde047" fontSize="7" fontFamily="monospace">
          c
        </text>
      </svg>
      <div className="mt-1 flex justify-between px-1 font-mono text-[9px] text-neutral-300 tabular-nums">
        <span className="text-emerald-300">t_sim {simEarthT.toFixed(1)}</span>
        <span className="text-amber-300">x {curX.toFixed(1)}</span>
      </div>
    </aside>
  );
};

const SpecialRelativityLab: React.FC<SpecialRelativityLabProps> = ({
  onBack,
  initialPreset,
}) => {
  const startPreset = useMemo(() => resolveInitialPreset(initialPreset), [initialPreset]);

  const [beta, setBeta] = useState<number>(startPreset.beta);
  const [restLength, setRestLength] = useState<number>(startPreset.restLength);
  const [lifetime, setLifetime] = useState<number>(startPreset.lifetime);
  const [viewMode, setViewMode] = useState<FrameViewMode>(startPreset.viewMode);
  const [twinMode, setTwinMode] = useState<boolean>(startPreset.twinMode);
  const [showMinkowski, setShowMinkowski] = useState<boolean>(startPreset.showMinkowski);
  const [activePreset, setActivePreset] = useState<string | null>(startPreset.id);
  const [isPlaying, setIsPlaying] = useState<boolean>(() => !prefersReducedMotion());
  const [isMathOpen, setIsMathOpen] = useState<boolean>(false);
  const [isMobileControlsOpen, setIsMobileControlsOpen] = useState<boolean>(false);
  const [wasmReady, setWasmReady] = useState<boolean>(false);
  const [engineError, setEngineError] = useState<string | null>(null);
  const [clocks, setClocks] = useState({ coord: 0, proper: 0 });
  const [twinProgress, setTwinProgress] = useState<number>(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const clocksRef = useRef({ coord: 0, proper: 0, shipPos: 0, twinProgress: 0 });

  const paramsRef = useRef({
    beta: startPreset.beta,
    restLength: startPreset.restLength,
    lifetime: startPreset.lifetime,
    viewMode: startPreset.viewMode,
    twinMode: startPreset.twinMode,
    isPlaying: !prefersReducedMotion(),
  });

  useEffect(() => {
    paramsRef.current = { beta, restLength, lifetime, viewMode, twinMode, isPlaying };
  }, [beta, restLength, lifetime, viewMode, twinMode, isPlaying]);

  const twinState = useMemo(
    () =>
      wasmReady
        ? getTwinMissionState(twinProgress, beta, restLength)
        : fallbackTwinMissionState(twinProgress, beta, restLength),
    [twinProgress, beta, restLength, wasmReady],
  );

  const effBeta = twinMode ? Math.abs(twinState.instBeta) : beta;
  const sr = useMemo(
    () =>
      wasmReady
        ? getSrTelemetry(effBeta, restLength, lifetime)
        : fallbackSrTelemetry(effBeta, restLength, lifetime),
    [effBeta, restLength, lifetime, wasmReady],
  );

  const applyPreset = useCallback((preset: PresetConfig) => {
    setActivePreset(preset.id);
    setBeta(preset.beta);
    setRestLength(preset.restLength);
    setLifetime(preset.lifetime);
    setViewMode(preset.viewMode);
    setTwinMode(preset.twinMode);
    setShowMinkowski(preset.showMinkowski);
    clocksRef.current = { coord: 0, proper: 0, shipPos: 0, twinProgress: 0 };
    setClocks({ coord: 0, proper: 0 });
    setTwinProgress(0);
    setIsPlaying(!prefersReducedMotion());
  }, []);

  const handleReset = useCallback(() => {
    clocksRef.current = { coord: 0, proper: 0, shipPos: 0, twinProgress: 0 };
    setClocks({ coord: 0, proper: 0 });
    setTwinProgress(0);
    setIsPlaying(true);
  }, []);

  useEffect(() => {
    ensureWasm()
      .then(() => setWasmReady(true))
      .catch((err: unknown) => {
        console.error('Failed to initialize Special Relativity WASM kernel:', err);
        setEngineError('Unable to load the Rust/WASM relativity solver.');
      });
  }, []);

  // WebGL2 mount + animation loop (compile shader once, stream uniforms via refs)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false });
    if (!gl) {
      setEngineError('WebGL2 is required to render the relativistic starflight viewport.');
      return;
    }

    const vs = compileShader(gl, gl.VERTEX_SHADER, relativityVertexShaderSource);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, relativityFragmentShaderSource);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      setEngineError('Unable to compile WebGL2 shader for Special Relativity.');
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
      console.error('Relativity program link error:', gl.getProgramInfoLog(program));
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
    const uCoordTime = gl.getUniformLocation(program, 'u_coordTime');
    const uProperTime = gl.getUniformLocation(program, 'u_properTime');
    const uBeta = gl.getUniformLocation(program, 'u_beta');
    const uGamma = gl.getUniformLocation(program, 'u_gamma');
    const uRestLength = gl.getUniformLocation(program, 'u_restLength');
    const uViewMode = gl.getUniformLocation(program, 'u_viewMode');
    const uShipPos = gl.getUniformLocation(program, 'u_shipPos');
    const uTargetDist = gl.getUniformLocation(program, 'u_targetDist');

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
    let visualTime = 0;
    let lastUiSync = 0;

    const renderFrame = (now: number) => {
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0.0, (now - prevNow) * 0.001));
      prevNow = now;
      const p = paramsRef.current;

      let activeBeta = p.beta;
      let activeGamma = 1 / Math.sqrt(Math.max(1e-12, (1 - activeBeta) * (1 + activeBeta)));
      let coordT = clocksRef.current.coord;
      let properT = clocksRef.current.proper;
      let shipP = clocksRef.current.shipPos;

      if (p.twinMode) {
        if (p.isPlaying) {
          if (clocksRef.current.twinProgress >= 1.0) {
            clocksRef.current.twinProgress = 1.0;
          } else {
            clocksRef.current.twinProgress = Math.min(1.0, clocksRef.current.twinProgress + dt * 0.075);
          }
          visualTime += dt;
        }
        const st = getTwinMissionState(clocksRef.current.twinProgress, p.beta, p.restLength);
        activeBeta = st.instBeta;
        activeGamma = st.instGamma;
        coordT = st.earthTime;
        properT = st.shipTime;
        shipP = st.shipPos;
        if (now - lastUiSync > 70) {
          lastUiSync = now;
          setTwinProgress(clocksRef.current.twinProgress);
          setClocks({ coord: coordT, proper: properT });
        }
      } else {
        if (p.isPlaying) {
          visualTime += dt;
          coordT += dt;
          properT += dt / activeGamma;
          shipP += dt * activeBeta;
          clocksRef.current.coord = coordT;
          clocksRef.current.proper = properT;
          clocksRef.current.shipPos = shipP;
          if (now - lastUiSync > 90) {
            lastUiSync = now;
            setClocks({ coord: coordT, proper: properT });
          }
        }
      }

      gl.useProgram(program);
      gl.bindVertexArray(vao);
      gl.uniform2f(uResolution, canvas.width, canvas.height);
      gl.uniform1f(uTime, visualTime);
      gl.uniform1f(uCoordTime, coordT);
      gl.uniform1f(uProperTime, properT);
      gl.uniform1f(uBeta, activeBeta);
      gl.uniform1f(uGamma, activeGamma);
      gl.uniform1f(uRestLength, p.restLength);
      gl.uniform1i(uViewMode, p.viewMode);
      gl.uniform1f(uShipPos, shipP);
      gl.uniform1f(uTargetDist, p.restLength);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      rafId = window.requestAnimationFrame(renderFrame);
    };

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      gl.deleteBuffer(posBuffer);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(program);
    };
  }, []);

  const displayCoordT = twinMode ? twinState.earthTime : clocks.coord;
  const displayProperT = twinMode ? twinState.shipTime : clocks.proper;
  const clockLag = displayCoordT - displayProperT;

  const mathCards: MathCardSpec[] = useMemo(
    () => [
      {
        id: 'time-dilation',
        accent: 'amber',
        title: 'Time Dilation & Lorentz Factor',
        summary:
          'A moving clock runs slower in the network rest frame by the Lorentz factor γ. In the Dual-Frame Split view, notice the zig-zag light path elongates by γ.',
        latex: `\\gamma = \\frac{1}{\\sqrt{1 - \\beta^2}} = ${sr.gamma.toFixed(3)}, \\quad \\Delta t = \\gamma\\,\\Delta\\tau`,
        liveRows: [
          { label: 'Velocity β = v / c', value: `${sr.beta.toFixed(3)}c` },
          { label: 'Lorentz factor γ', value: sr.gamma.toFixed(3), highlight: true },
          { label: 'Rapidity η = artanh(β)', value: sr.rapidity.toFixed(3) },
          { label: 'Network clock t / Ship τ', value: `${displayCoordT.toFixed(2)} / ${displayProperT.toFixed(2)}` },
          { label: 'Accumulated age lag t − τ', value: `+${clockLag.toFixed(2)}` },
        ],
        note: twinMode
          ? `Full round trip to ${restLength.toFixed(1)} ly: Earth ages ${twinState.totalEarth.toFixed(2)} yr while Ship ages ${twinState.totalShip.toFixed(2)} yr.`
          : 'Switch to Dual-Frame Split to compare the stretched zig-zag light clock in S against the vertical pulse in S′.',
        actions: [
          { label: 'Starflight 0.90c', onApply: () => applyPreset(PRESETS[0]) },
          { label: 'Twin Paradox Trip', onApply: () => applyPreset(PRESETS[3]) },
        ],
      },
      {
        id: 'length-contraction',
        accent: 'cyan',
        title: 'Length Contraction & Spacetime Interval',
        summary:
          'Both observers agree on the invariant interval Δs², even though the ship measures a contracted corridor L = L₀/γ and therefore survives far longer distances than classical physics predicts.',
        latex: `L = \\frac{L_0}{\\gamma} = ${sr.contractedLength.toFixed(2)}, \\quad \\Delta s^2 = c^2\\Delta t^2 - L_0^2 = c^2\\Delta\\tau^2`,
        liveRows: [
          { label: 'Rest distance L₀', value: `${restLength.toFixed(1)} ${twinMode ? 'ly' : 'ls'}` },
          { label: 'Contracted distance L = L₀/γ', value: `${sr.contractedLength.toFixed(2)} ${twinMode ? 'ly' : 'ls'}`, highlight: true },
          { label: 'Coordinate transit t = L₀/v', value: `${sr.coordTransit.toFixed(2)} ${twinMode ? 'yr' : 's'}` },
          { label: 'Proper transit τ = L/v', value: `${sr.properTransit.toFixed(2)} ${twinMode ? 'yr' : 's'}` },
          {
            label: 'Muon survival P_SR vs P_class',
            value: `${(sr.survivalRelativistic * 100).toFixed(1)}% vs ${(sr.survivalClassical * 100).toFixed(2)}%`,
          },
        ],
        note: 'Try the Muon Survival preset (β = 0.994c) to see how γ ≈ 9.14 turns a nearly impossible transit into a routine arrival.',
        actions: [{ label: 'Muon Survival (0.994c)', onApply: () => applyPreset(PRESETS[1]) }],
      },
      {
        id: 'aberration-doppler',
        accent: 'purple',
        title: 'Relativistic Aberration & Doppler Shift',
        summary:
          'In the Pilot Optical View, stars ahead sweep into a forward headlight cone and shift toward blue/UV, while stars behind dim and redshift toward amber.',
        latex: `\\cos\\theta' = \\frac{\\cos\\theta - \\beta}{1 - \\beta\\cos\\theta}, \\quad D_{\\pm} = \\sqrt{\\frac{1 \\pm \\beta}{1 \\mp \\beta}}`,
        liveRows: [
          { label: 'Forward Doppler D₊ (head-on)', value: `${sr.dopplerForward.toFixed(2)}×`, highlight: true },
          { label: 'Rear Doppler D₋ (astern)', value: `${sr.dopplerRear.toFixed(3)}×` },
          { label: 'Transverse Doppler 1/γ', value: `${sr.dopplerTransverse.toFixed(3)}×` },
          { label: '90° ring cone θ½ = arccos(β)', value: `${sr.headlightHalfAngleDeg.toFixed(1)}°` },
        ],
        note: 'The highlighted amber equator ring marks 90° in the rest frame—watch it collapse toward your nose as β approaches 1.',
        actions: [{ label: 'Pilot Optical View', onApply: () => setViewMode(0) }],
      },
    ],
    [applyPreset, clockLag, displayCoordT, displayProperT, restLength, sr, twinMode, twinState],
  );

  const modeTab: 'optical' | 'split' | 'twin' = twinMode
    ? 'twin'
    : viewMode === 1
      ? 'split'
      : 'optical';

  const selectModeTab = (tab: 'optical' | 'split' | 'twin') => {
    setActivePreset(null);
    if (tab === 'optical') {
      setTwinMode(false);
      setViewMode(0);
    } else if (tab === 'split') {
      setTwinMode(false);
      setViewMode(1);
    } else {
      setTwinMode(true);
      setShowMinkowski(true);
      clocksRef.current.twinProgress = 0;
      setTwinProgress(0);
      setIsPlaying(true);
    }
  };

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
              className="flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-neutral-200 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-sm font-bold tracking-tight text-white sm:text-base">
                  Special Relativity
                </h1>
                <span className="hidden shrink-0 rounded-full border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-200 sm:inline-flex">
                  {twinMode ? 'Twin Round-Trip' : viewMode === 1 ? 'Dual Frame S / S′' : 'Pilot Optical'}
                </span>
              </div>
              <p className="hidden truncate text-[11px] text-neutral-400 md:block">
                Aberration, Doppler beaming, Lorentz contraction &amp; proper time · Rust/WASM + WebGL2
              </p>
            </div>
          </div>

          <nav aria-label="Discovery presets" className="hidden items-center gap-1.5 xl:flex">
            {PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset)}
                className={`min-h-9 cursor-pointer whitespace-nowrap rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                  activePreset === preset.id
                    ? 'border-amber-400/50 bg-amber-500/20 text-amber-100'
                    : 'border-white/10 bg-white/[0.03] text-neutral-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                {preset.shortLabel}
              </button>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowMinkowski((prev) => !prev)}
              aria-pressed={showMinkowski}
              className={`hidden min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors sm:flex ${
                showMinkowski
                  ? 'border-emerald-400/45 bg-emerald-500/20 text-emerald-100'
                  : 'border-white/12 bg-white/[0.04] text-neutral-200 hover:bg-white/10'
              }`}
            >
              <Compass className="h-4 w-4" aria-hidden="true" />
              <span className="hidden md:inline">Minkowski</span>
            </button>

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
              aria-label="Reset clocks and mission"
              className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-neutral-200 transition-colors hover:bg-white/10 hover:text-white"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setIsMathOpen((prev) => !prev)}
              aria-pressed={isMathOpen}
              className={`flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                isMathOpen
                  ? 'border-amber-400/50 bg-amber-500/25 text-amber-100'
                  : 'border-white/15 bg-white/[0.05] text-neutral-100 hover:bg-white/12'
              }`}
            >
              <Sigma className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Reveal Math</span>
            </button>
          </div>
        </header>

        {/* WebGL2 Relativistic Viewport */}
        <div className="relative min-h-0 w-full flex-1 overflow-hidden bg-[#03050a]">
          <canvas
            ref={canvasRef}
            className="block h-full w-full"
            aria-label={
              viewMode === 1
                ? 'Dual-frame split view comparing Lorentz contraction and photon light-clock ticking in rest frame S and ship frame S prime'
                : 'First-person relativistic starflight viewport showing aberration and Doppler beaming'
            }
          />

          {/* Top-left Dual Chronometer & Telemetry HUD */}
          <div className="pointer-events-none absolute top-2.5 left-2.5 z-10 flex max-w-[calc(100%-200px)] flex-wrap items-center gap-1.5">
            <span className="rounded-lg border border-amber-400/35 bg-neutral-950/78 px-2 py-1 font-mono text-[10px] font-semibold text-amber-200 tabular-nums backdrop-blur-md sm:text-[11px]">
              β={effBeta.toFixed(3)}c · γ={sr.gamma.toFixed(2)}
            </span>
            <span className="rounded-lg border border-cyan-400/30 bg-neutral-950/78 px-2 py-1 font-mono text-[10px] text-cyan-200 tabular-nums backdrop-blur-md sm:text-[11px]">
              t={displayCoordT.toFixed(1)} {twinMode ? 'yr' : 's'}
            </span>
            <span className="rounded-lg border border-emerald-400/30 bg-neutral-950/78 px-2 py-1 font-mono text-[10px] text-emerald-200 tabular-nums backdrop-blur-md sm:text-[11px]">
              τ={displayProperT.toFixed(1)} {twinMode ? 'yr' : 's'}
            </span>
            <span className="hidden rounded-lg border border-white/12 bg-neutral-950/74 px-2 py-1 font-mono text-[10px] text-neutral-200 tabular-nums backdrop-blur-md md:inline-flex md:text-[11px]">
              L={sr.contractedLength.toFixed(2)} / {restLength.toFixed(1)}
            </span>
            <span className="hidden rounded-lg border border-white/12 bg-neutral-950/74 px-2 py-1 font-mono text-[10px] text-sky-200 tabular-nums backdrop-blur-md lg:inline-flex lg:text-[11px]">
              D₊={sr.dopplerForward.toFixed(2)}× · θ½={sr.headlightHalfAngleDeg.toFixed(1)}°
            </span>
          </div>

          {/* Dual-Frame labels when split view is active */}
          {viewMode === 1 && (
            <>
              <div className="pointer-events-none absolute top-11 left-3 z-10 rounded-md border border-cyan-400/30 bg-neutral-950/75 px-2 py-0.5 font-mono text-[10px] text-cyan-200">
                Frame S · Beacon Network Rest (L₀ = {restLength.toFixed(1)}, ship shrunk ÷{sr.gamma.toFixed(2)})
              </div>
              <div className="pointer-events-none absolute top-[calc(50%+10px)] left-3 z-10 rounded-md border border-amber-400/30 bg-neutral-950/75 px-2 py-0.5 font-mono text-[10px] text-amber-200">
                Frame S′ · Ship Proper Frame (pylons shrunk to L = {sr.contractedLength.toFixed(2)})
              </div>
            </>
          )}

          {/* Bottom-left survival / twin age gap pill */}
          <div className="pointer-events-none absolute bottom-2.5 left-2.5 z-10 flex flex-wrap gap-1.5">
            {twinMode ? (
              <span className="rounded-lg border border-amber-400/35 bg-neutral-950/82 px-2.5 py-1 font-mono text-[10px] text-amber-100 tabular-nums backdrop-blur-md sm:text-[11px]">
                Age gap: Δt − Δτ = +{clockLag.toFixed(2)} yr (Final: +
                {(twinState.totalEarth - twinState.totalShip).toFixed(2)} yr)
              </span>
            ) : (
              <span className="rounded-lg border border-white/12 bg-neutral-950/80 px-2.5 py-1 font-mono text-[10px] text-neutral-200 tabular-nums backdrop-blur-md sm:text-[11px]">
                Muon Survival: <strong className="text-emerald-300">{(sr.survivalRelativistic * 100).toFixed(1)}%</strong>{' '}
                <span className="text-neutral-400">(classical {(sr.survivalClassical * 100).toFixed(2)}%)</span>
              </span>
            )}
          </div>

          {/* Toggleable Minkowski Spacetime Diagram */}
          {showMinkowski && (
            <div className="absolute top-2.5 right-2.5 z-10 hidden sm:block">
              <MinkowskiDiagram
                beta={twinMode ? twinState.instBeta : beta}
                twinMode={twinMode}
                twinProgress={twinProgress}
                targetDist={restLength}
                earthTime={twinState.earthTime}
                earthSim={twinState.earthSim}
                shipPos={twinState.shipPos}
                totalEarth={twinState.totalEarth}
              />
            </div>
          )}

          {!wasmReady && !engineError && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/75 backdrop-blur-sm">
              <div className="flex items-center gap-2.5 rounded-2xl border border-white/15 bg-neutral-950/90 px-4 py-3 text-sm text-amber-200">
                <Sparkles className="h-4 w-4 animate-pulse" aria-hidden="true" />
                Initializing Rust/WASM relativity kernel…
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

        {/* Mobile collapsible control bar (<1024px) */}
        <div className="z-20 shrink-0 border-t border-white/10 bg-neutral-950/95 backdrop-blur-xl lg:hidden">
          <div className="flex items-center gap-2 px-2.5 py-2">
            <button
              type="button"
              onClick={() => setIsMobileControlsOpen((prev) => !prev)}
              aria-expanded={isMobileControlsOpen}
              className="flex min-h-11 flex-1 cursor-pointer items-center justify-between gap-2 rounded-xl border border-white/15 bg-white/[0.05] px-3 text-xs font-semibold text-white"
            >
              <span className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-amber-300" aria-hidden="true" />
                Controls · β={beta.toFixed(3)}c (γ={sr.gamma.toFixed(2)})
              </span>
              {isMobileControlsOpen ? (
                <ChevronDown className="h-4 w-4 text-neutral-400" aria-hidden="true" />
              ) : (
                <ChevronUp className="h-4 w-4 text-neutral-400" aria-hidden="true" />
              )}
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
                        ? 'border-amber-400/50 bg-amber-500/20 text-amber-100'
                        : 'border-white/10 bg-white/[0.03] text-neutral-300'
                    }`}
                  >
                    {preset.shortLabel}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ['optical', 'Pilot View'],
                    ['split', 'Dual Frame'],
                    ['twin', 'Twin Trip'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => selectModeTab(id)}
                    className={`min-h-10 cursor-pointer rounded-xl border text-[11px] font-semibold ${
                      modeTab === id
                        ? 'border-amber-400/50 bg-amber-500/20 text-amber-100'
                        : 'border-white/10 bg-white/[0.03] text-neutral-300'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 px-3 py-2">
                <div className="flex justify-between text-[11px]">
                  <label htmlFor="sr-beta-mob" className="text-amber-200">
                    {twinMode ? 'Peak Velocity β_max' : 'Velocity β = v/c'}
                  </label>
                  <span className="font-mono text-white">{beta.toFixed(3)}c</span>
                </div>
                <input
                  id="sr-beta-mob"
                  type="range"
                  min={twinMode ? 0.1 : 0}
                  max={0.995}
                  step={0.001}
                  value={beta}
                  aria-valuetext={`${beta.toFixed(3)} times the speed of light`}
                  onChange={(e) => {
                    setActivePreset(null);
                    setBeta(Number(e.target.value));
                  }}
                  className="entangle-slider entangle-slider-amber"
                />
              </div>

              <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
                <div className="flex justify-between text-[11px]">
                  <label htmlFor="sr-len-mob" className="text-neutral-300">
                    {twinMode ? 'Target Distance (ly)' : 'Rest Distance L₀ (ls)'}
                  </label>
                  <span className="font-mono text-white">{restLength.toFixed(1)}</span>
                </div>
                <input
                  id="sr-len-mob"
                  type="range"
                  min={2}
                  max={25}
                  step={0.5}
                  value={restLength}
                  onChange={(e) => {
                    setActivePreset(null);
                    setRestLength(Number(e.target.value));
                  }}
                  className="entangle-slider"
                />
              </div>
            </div>
          )}
        </div>

        {/* Desktop control dock (>=1024px) */}
        <footer className="z-20 hidden shrink-0 flex-col gap-2 border-t border-white/10 bg-neutral-950/92 px-4 py-2.5 backdrop-blur-xl lg:flex">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5" role="group" aria-label="View mode">
              {(
                [
                  ['optical', 'Pilot Optical View'],
                  ['split', "Dual-Frame Split (S / S')"],
                  ['twin', 'Twin Round-Trip'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={modeTab === id}
                  onClick={() => selectModeTab(id)}
                  className={`min-h-9 cursor-pointer rounded-lg border px-3 text-xs font-semibold transition-colors ${
                    modeTab === id
                      ? 'border-amber-400/50 bg-amber-500/20 text-amber-100'
                      : 'border-white/10 bg-white/[0.03] text-neutral-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 xl:hidden">
              {PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className={`min-h-9 cursor-pointer rounded-lg border px-2 text-[11px] font-medium ${
                    activePreset === preset.id
                      ? 'border-amber-400/50 bg-amber-500/20 text-amber-100'
                      : 'border-white/10 bg-white/[0.03] text-neutral-300 hover:bg-white/10'
                  }`}
                >
                  {preset.shortLabel}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="min-w-0 rounded-xl border border-amber-500/30 bg-amber-950/25 px-3 py-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <label htmlFor="sr-beta" className="font-semibold text-amber-200">
                  {twinMode ? 'Peak Velocity β_max' : 'Velocity β = v / c'}
                </label>
                <span className="font-mono font-bold text-white tabular-nums">
                  {beta.toFixed(3)}c
                </span>
              </div>
              <input
                id="sr-beta"
                type="range"
                min={twinMode ? 0.1 : 0}
                max={0.995}
                step={0.001}
                value={beta}
                aria-valuetext={`${beta.toFixed(3)} times the speed of light`}
                onChange={(e) => {
                  setActivePreset(null);
                  setBeta(Number(e.target.value));
                }}
                className="entangle-slider entangle-slider-amber"
              />
            </div>

            <div className="min-w-0 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <label htmlFor="sr-length" className="text-neutral-300">
                  {twinMode ? 'Target Distance d (ly)' : 'Rest Distance L₀ (ls)'}
                </label>
                <span className="font-mono text-white tabular-nums">{restLength.toFixed(1)}</span>
              </div>
              <input
                id="sr-length"
                type="range"
                min={2}
                max={25}
                step={0.5}
                value={restLength}
                aria-valuetext={`${restLength.toFixed(1)} ${twinMode ? 'light-years' : 'light-seconds'}`}
                onChange={(e) => {
                  setActivePreset(null);
                  setRestLength(Number(e.target.value));
                }}
                className="entangle-slider"
              />
            </div>

            {twinMode ? (
              <div className="min-w-0 rounded-xl border border-emerald-500/30 bg-emerald-950/20 px-3 py-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <label htmlFor="sr-twin-prog" className="font-semibold text-emerald-200">
                    Mission Progress
                  </label>
                  <span className="font-mono text-white tabular-nums">
                    {Math.round(twinProgress * 100)}%
                  </span>
                </div>
                <input
                  id="sr-twin-prog"
                  type="range"
                  min={0}
                  max={1}
                  step={0.005}
                  value={twinProgress}
                  aria-valuetext={`${Math.round(twinProgress * 100)} percent complete`}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    clocksRef.current.twinProgress = next;
                    setTwinProgress(next);
                  }}
                  className="entangle-slider entangle-slider-emerald"
                />
              </div>
            ) : (
              <div className="min-w-0 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <label htmlFor="sr-tau" className="text-neutral-300">
                    Proper Lifetime τ₀ (s)
                  </label>
                  <span className="font-mono text-white tabular-nums">{lifetime.toFixed(1)}</span>
                </div>
                <input
                  id="sr-tau"
                  type="range"
                  min={1.0}
                  max={8.0}
                  step={0.1}
                  value={lifetime}
                  aria-valuetext={`${lifetime.toFixed(1)} seconds`}
                  onChange={(e) => {
                    setActivePreset(null);
                    setLifetime(Number(e.target.value));
                  }}
                  className="entangle-slider entangle-slider-emerald"
                />
              </div>
            )}
          </div>
        </footer>
      </div>

      <MathReveal
        isOpen={isMathOpen}
        onClose={() => setIsMathOpen(false)}
        title="Special Relativity"
        subtitle="Exact Lorentz kinematics from Rust/WASM"
        cards={mathCards}
      />
    </div>
  );
};

export default SpecialRelativityLab;
