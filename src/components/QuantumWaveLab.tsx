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
  Trash2,
  Zap,
} from 'lucide-react';
import MathReveal from './MathReveal';
import DetectorHistogram, { type DetectorHitPoint } from './DetectorHistogram';
import {
  quantumFragmentShaderSource,
  quantumVertexShaderSource,
} from './shaders/quantumField';
import {
  QuantumWaveSim,
  ensureWasm,
  getDetectorProfileView,
  getHistogramView,
  getTextureView,
  quantum_visibility,
  quantum_wkb_transmission,
} from '../physics/wasmEngine';
import type { MathCardSpec } from '../types/experiments';

export interface QuantumWaveLabProps {
  onBack: () => void;
  initialPreset?: string | null;
}

type BarrierMode = 0 | 1 | 2;
type ViewMode = 0 | 1;
type DetectionRateId = 'wave' | 'slow' | 'medium' | 'flood';

interface PresetConfig {
  id: string;
  label: string;
  shortLabel: string;
  mode: BarrierMode;
  viewMode: ViewMode;
  k0: number;
  slitWidth: number;
  slitSep: number;
  eta: number;
  barrierRatio: number;
  barrierThickness: number;
  detectionRate: DetectionRateId;
}

const MODE_LABELS: Record<BarrierMode, string> = {
  0: 'Double Slit',
  1: 'Single Slit',
  2: 'Tunneling',
};

const DETECTION_RATES: ReadonlyArray<{
  id: DetectionRateId;
  label: string;
  shortLabel: string;
  hitsPerSec: number;
}> = [
  { id: 'wave', label: 'Wave (0/s)', shortLabel: 'Wave', hitsPerSec: 0 },
  { id: 'slow', label: 'Slow (2/s)', shortLabel: '2/s', hitsPerSec: 2 },
  { id: 'medium', label: 'Medium (40/s)', shortLabel: '40/s', hitsPerSec: 40 },
  { id: 'flood', label: 'Flood (200/s)', shortLabel: '200/s', hitsPerSec: 200 },
];

const RATE_MAP: Record<DetectionRateId, number> = {
  wave: 0,
  slow: 2,
  medium: 40,
  flood: 200,
};

const PRESETS: ReadonlyArray<PresetConfig> = [
  {
    id: 'youngs',
    label: "Young's Interference",
    shortLabel: 'Interference',
    mode: 0,
    viewMode: 0,
    k0: 0.78,
    slitWidth: 9,
    slitSep: 28,
    eta: 0.0,
    barrierRatio: 1.25,
    barrierThickness: 8,
    detectionRate: 'medium',
  },
  {
    id: 'which-path',
    label: 'Which-Path Collapse',
    shortLabel: 'Which-Path',
    mode: 0,
    viewMode: 0,
    k0: 0.78,
    slitWidth: 9,
    slitSep: 28,
    eta: 1.0,
    barrierRatio: 1.25,
    barrierThickness: 8,
    detectionRate: 'medium',
  },
  {
    id: 'decoherence',
    label: 'Partial Decoherence',
    shortLabel: 'Decoherence',
    mode: 0,
    viewMode: 1,
    k0: 0.78,
    slitWidth: 9,
    slitSep: 28,
    eta: 0.6,
    barrierRatio: 1.25,
    barrierThickness: 8,
    detectionRate: 'medium',
  },
  {
    id: 'tunneling',
    label: 'Sub-Barrier Tunneling',
    shortLabel: 'Tunneling',
    mode: 2,
    viewMode: 0,
    k0: 0.82,
    slitWidth: 9,
    slitSep: 28,
    eta: 0.0,
    barrierRatio: 1.25,
    barrierThickness: 8,
    detectionRate: 'wave',
  },
];

const DETECTOR_X_NORM = 182 / 224;
const MAX_RECENT_HITS = 260;
const SUBSTEPS_PER_FRAME = 10;

function resolveInitialPreset(presetId?: string | null): PresetConfig {
  if (!presetId) return PRESETS[0];
  const found = PRESETS.find((p) => p.id === presetId);
  return found ?? PRESETS[0];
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
    console.error('Quantum shader compile error:', gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

const QuantumWaveLab: React.FC<QuantumWaveLabProps> = ({ onBack, initialPreset }) => {
  const startPreset = useMemo(() => resolveInitialPreset(initialPreset), [initialPreset]);

  const [mode, setMode] = useState<BarrierMode>(startPreset.mode);
  const [viewMode, setViewMode] = useState<ViewMode>(startPreset.viewMode);
  const [detectionRate, setDetectionRate] = useState<DetectionRateId>(startPreset.detectionRate);
  const [activePreset, setActivePreset] = useState<string | null>(startPreset.id);

  const [k0, setK0] = useState<number>(startPreset.k0);
  const [slitWidth, setSlitWidth] = useState<number>(startPreset.slitWidth);
  const [slitSep, setSlitSep] = useState<number>(startPreset.slitSep);
  const [eta, setEta] = useState<number>(startPreset.eta);
  const [barrierRatio, setBarrierRatio] = useState<number>(startPreset.barrierRatio);
  const [barrierThickness, setBarrierThickness] = useState<number>(startPreset.barrierThickness);

  const [isPlaying, setIsPlaying] = useState<boolean>(() => !prefersReducedMotion());
  const [isMathOpen, setIsMathOpen] = useState<boolean>(false);
  const [isMobileControlsOpen, setIsMobileControlsOpen] = useState<boolean>(false);
  const [wasmReady, setWasmReady] = useState<boolean>(false);
  const [engineError, setEngineError] = useState<string | null>(null);

  const [totalHits, setTotalHits] = useState<number>(0);
  const [telemetry, setTelemetry] = useState({
    simTime: 0,
    carrierEnergy: 2 * (1 - Math.cos(startPreset.k0)),
    transmittedProb: 0,
    reflectedProb: 1,
  });

  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const simRef = useRef<QuantumWaveSim | null>(null);
  const profileRef = useRef<Float32Array | null>(null);
  const histogramRef = useRef<Uint32Array | null>(null);
  const recentHitsRef = useRef<DetectorHitPoint[]>([]);
  const totalHitsRef = useRef<number>(0);
  const detectorRedrawRef = useRef<(() => void) | null>(null);
  const hitAccumulatorRef = useRef<number>(0);
  const [prevInitialPreset, setPrevInitialPreset] = useState<string | null | undefined>(
    initialPreset,
  );
  if (initialPreset !== prevInitialPreset) {
    setPrevInitialPreset(initialPreset);
    const match = initialPreset ? PRESETS.find((p) => p.id === initialPreset) : undefined;
    if (match) {
      setActivePreset(match.id);
      setMode(match.mode);
      setViewMode(match.viewMode);
      setK0(match.k0);
      setSlitWidth(match.slitWidth);
      setSlitSep(match.slitSep);
      setEta(match.eta);
      setBarrierRatio(match.barrierRatio);
      setBarrierThickness(match.barrierThickness);
      setDetectionRate(match.detectionRate);
    }
  }

  const needsTextureSyncRef = useRef<boolean>(true);
  const lastTelemetryEmitRef = useRef<number>(0);
  const appliedPresetRef = useRef<string | null | undefined>(initialPreset);

  // Live uniform/control mirror so WebGL2 shader runs without recompiles or re-binds
  const paramsRef = useRef({
    mode: startPreset.mode,
    viewMode: startPreset.viewMode,
    detectionRate: startPreset.detectionRate,
    k0: startPreset.k0,
    slitWidth: startPreset.slitWidth,
    slitSep: startPreset.slitSep,
    eta: startPreset.eta,
    barrierRatio: startPreset.barrierRatio,
    barrierThickness: startPreset.barrierThickness,
    isPlaying: !prefersReducedMotion(),
  });

  useEffect(() => {
    paramsRef.current = {
      mode,
      viewMode,
      detectionRate,
      k0,
      slitWidth,
      slitSep,
      eta,
      barrierRatio,
      barrierThickness,
      isPlaying,
    };
    needsTextureSyncRef.current = true;
  }, [
    mode,
    viewMode,
    detectionRate,
    k0,
    slitWidth,
    slitSep,
    eta,
    barrierRatio,
    barrierThickness,
    isPlaying,
  ]);

  const syncDetectorSnapshots = useCallback((sim: QuantumWaveSim) => {
    const profileView = getDetectorProfileView(sim);
    const histView = getHistogramView(sim);
    profileRef.current = profileView;
    histogramRef.current = histView;
    detectorRedrawRef.current?.();
  }, []);

  const syncTelemetryNow = useCallback((sim: QuantumWaveSim) => {
    setTelemetry({
      simTime: sim.sim_time(),
      carrierEnergy: sim.carrier_energy(),
      transmittedProb: sim.transmitted_prob(),
      reflectedProb: sim.reflected_prob(),
    });
    setTotalHits(totalHitsRef.current);
  }, []);

  const reconfigureSim = useCallback(
    (
      nextMode: BarrierMode,
      nextK0: number,
      nextSlitWidth: number,
      nextSlitSep: number,
      nextBarrierRatio: number,
      nextBarrierThickness: number,
      nextEta: number,
    ) => {
      const sim = simRef.current;
      if (!sim) return;
      sim.configure(
        nextMode,
        nextK0,
        nextSlitWidth,
        nextSlitSep,
        nextBarrierRatio,
        Math.round(nextBarrierThickness),
      );
      // Update output buffer using the active eta without advancing time further.
      sim.step(0, nextEta);
      recentHitsRef.current = [];
      totalHitsRef.current = 0;
      hitAccumulatorRef.current = 0;
      needsTextureSyncRef.current = true;
      syncDetectorSnapshots(sim);
      syncTelemetryNow(sim);
    },
    [syncDetectorSnapshots, syncTelemetryNow],
  );

  const handleClearDetector = useCallback(() => {
    const sim = simRef.current;
    if (sim) {
      sim.clear_detector();
      syncDetectorSnapshots(sim);
    }
    recentHitsRef.current = [];
    totalHitsRef.current = 0;
    hitAccumulatorRef.current = 0;
    setTotalHits(0);
    detectorRedrawRef.current?.();
  }, [syncDetectorSnapshots]);

  const handleReset = useCallback(() => {
    const sim = simRef.current;
    if (!sim) return;
    sim.reset();
    sim.step(0, paramsRef.current.eta);
    recentHitsRef.current = [];
    totalHitsRef.current = 0;
    hitAccumulatorRef.current = 0;
    needsTextureSyncRef.current = true;
    syncDetectorSnapshots(sim);
    syncTelemetryNow(sim);
  }, [syncDetectorSnapshots, syncTelemetryNow]);

  const handleFirePulse = useCallback(() => {
    const sim = simRef.current;
    if (!sim) return;
    if (paramsRef.current.mode !== 2) {
      setMode(2);
      setActivePreset(null);
      paramsRef.current.mode = 2;
      sim.configure(
        2,
        paramsRef.current.k0,
        paramsRef.current.slitWidth,
        paramsRef.current.slitSep,
        paramsRef.current.barrierRatio,
        Math.round(paramsRef.current.barrierThickness),
      );
    } else {
      sim.trigger_pulse();
    }
    needsTextureSyncRef.current = true;
    syncDetectorSnapshots(sim);
    syncTelemetryNow(sim);
  }, [syncDetectorSnapshots, syncTelemetryNow]);

  const applyPreset = useCallback(
    (preset: PresetConfig) => {
      setActivePreset(preset.id);
      setMode(preset.mode);
      setViewMode(preset.viewMode);
      setK0(preset.k0);
      setSlitWidth(preset.slitWidth);
      setSlitSep(preset.slitSep);
      setEta(preset.eta);
      setBarrierRatio(preset.barrierRatio);
      setBarrierThickness(preset.barrierThickness);
      setDetectionRate(preset.detectionRate);
      reconfigureSim(
        preset.mode,
        preset.k0,
        preset.slitWidth,
        preset.slitSep,
        preset.barrierRatio,
        preset.barrierThickness,
        preset.eta,
      );
    },
    [reconfigureSim],
  );

  // Synchronize external WASM solver when caller switches initialPreset after mount
  useEffect(() => {
    if (!wasmReady || initialPreset === appliedPresetRef.current) return;
    appliedPresetRef.current = initialPreset;
    const sim = simRef.current;
    if (!sim || !initialPreset) return;
    const match = PRESETS.find((p) => p.id === initialPreset);
    if (!match) return;
    sim.configure(
      match.mode,
      match.k0,
      match.slitWidth,
      match.slitSep,
      match.barrierRatio,
      Math.round(match.barrierThickness),
    );
    sim.step(0, match.eta);
    recentHitsRef.current = [];
    totalHitsRef.current = 0;
    hitAccumulatorRef.current = 0;
    needsTextureSyncRef.current = true;
    lastTelemetryEmitRef.current = 0;
    syncDetectorSnapshots(sim);
  }, [initialPreset, wasmReady, syncDetectorSnapshots]);

  const handleModeChange = useCallback(
    (nextMode: BarrierMode) => {
      setActivePreset(null);
      setMode(nextMode);
      reconfigureSim(
        nextMode,
        paramsRef.current.k0,
        paramsRef.current.slitWidth,
        paramsRef.current.slitSep,
        paramsRef.current.barrierRatio,
        paramsRef.current.barrierThickness,
        paramsRef.current.eta,
      );
    },
    [reconfigureSim],
  );

  const handleK0Change = useCallback(
    (value: number) => {
      setActivePreset(null);
      setK0(value);
      reconfigureSim(
        paramsRef.current.mode,
        value,
        paramsRef.current.slitWidth,
        paramsRef.current.slitSep,
        paramsRef.current.barrierRatio,
        paramsRef.current.barrierThickness,
        paramsRef.current.eta,
      );
    },
    [reconfigureSim],
  );

  const handleSlitWidthChange = useCallback(
    (value: number) => {
      setActivePreset(null);
      setSlitWidth(value);
      reconfigureSim(
        paramsRef.current.mode,
        paramsRef.current.k0,
        value,
        paramsRef.current.slitSep,
        paramsRef.current.barrierRatio,
        paramsRef.current.barrierThickness,
        paramsRef.current.eta,
      );
    },
    [reconfigureSim],
  );

  const handleSlitSepChange = useCallback(
    (value: number) => {
      setActivePreset(null);
      setSlitSep(value);
      reconfigureSim(
        paramsRef.current.mode,
        paramsRef.current.k0,
        paramsRef.current.slitWidth,
        value,
        paramsRef.current.barrierRatio,
        paramsRef.current.barrierThickness,
        paramsRef.current.eta,
      );
    },
    [reconfigureSim],
  );

  const handleBarrierRatioChange = useCallback(
    (value: number) => {
      setActivePreset(null);
      setBarrierRatio(value);
      reconfigureSim(
        paramsRef.current.mode,
        paramsRef.current.k0,
        paramsRef.current.slitWidth,
        paramsRef.current.slitSep,
        value,
        paramsRef.current.barrierThickness,
        paramsRef.current.eta,
      );
    },
    [reconfigureSim],
  );

  const handleBarrierThicknessChange = useCallback(
    (value: number) => {
      setActivePreset(null);
      setBarrierThickness(value);
      reconfigureSim(
        paramsRef.current.mode,
        paramsRef.current.k0,
        paramsRef.current.slitWidth,
        paramsRef.current.slitSep,
        paramsRef.current.barrierRatio,
        value,
        paramsRef.current.eta,
      );
    },
    [reconfigureSim],
  );

  const handleEtaChange = useCallback(
    (value: number) => {
      setActivePreset(null);
      setEta(value);
      paramsRef.current.eta = value;
      const sim = simRef.current;
      if (sim) {
        sim.step(0, value);
        needsTextureSyncRef.current = true;
        syncDetectorSnapshots(sim);
      }
    },
    [syncDetectorSnapshots],
  );

  // One-time WebGL2 shader compilation & WASM lifecycle
  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;

    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
    });

    if (!gl) {
      setEngineError('WebGL2 is required to render the quantum wavefield.');
      return;
    }

    const vs = compileShader(gl, gl.VERTEX_SHADER, quantumVertexShaderSource);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, quantumFragmentShaderSource);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      setEngineError('Failed to compile quantum wavefield shader.');
      return;
    }

    const program = gl.createProgram();
    if (!program) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      setEngineError('Failed to create WebGL2 program.');
      return;
    }

    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.error('Quantum shader link error:', gl.getProgramInfoLog(program));
      gl.deleteProgram(program);
      setEngineError('Failed to link quantum wavefield shader.');
      return;
    }

    gl.useProgram(program);

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    const posBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    );

    const aPosition = gl.getAttribLocation(program, 'a_position');
    gl.enableVertexAttribArray(aPosition);
    gl.vertexAttribPointer(aPosition, 2, gl.FLOAT, false, 0, 0);

    const fieldTex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, fieldTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const uField = gl.getUniformLocation(program, 'u_field');
    const uResolution = gl.getUniformLocation(program, 'u_resolution');
    const uGridSize = gl.getUniformLocation(program, 'u_gridSize');
    const uTime = gl.getUniformLocation(program, 'u_time');
    const uViewMode = gl.getUniformLocation(program, 'u_viewMode');
    const uMode = gl.getUniformLocation(program, 'u_mode');
    const uEta = gl.getUniformLocation(program, 'u_eta');
    const uDetectorX = gl.getUniformLocation(program, 'u_detectorX');
    const uBarrierRatio = gl.getUniformLocation(program, 'u_barrierRatio');
    const uShowDetector = gl.getUniformLocation(program, 'u_showDetector');

    gl.uniform1i(uField, 0);
    gl.uniform1f(uDetectorX, DETECTOR_X_NORM);

    let gridW = 224;
    let gridH = 160;
    let textureAllocated = false;

    const resizeCanvas = () => {
      const rect = stage.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const nextW = Math.max(1, Math.floor(rect.width * dpr));
      const nextH = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== nextW || canvas.height !== nextH) {
        canvas.width = nextW;
        canvas.height = nextH;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
    };

    const ro = new ResizeObserver(() => {
      resizeCanvas();
    });
    ro.observe(stage);
    resizeCanvas();

    let disposed = false;
    let rafId = 0;
    let prevNow = performance.now();
    const startNow = prevNow;

    const renderFrame = (now: number) => {
      if (disposed) return;

      const dtSec = Math.min(0.05, Math.max(0, (now - prevNow) * 0.001));
      prevNow = now;

      const sim = simRef.current;
      const p = paramsRef.current;

      if (sim) {
        if (p.isPlaying) {
          sim.step(SUBSTEPS_PER_FRAME, p.eta);
          needsTextureSyncRef.current = true;

          const rate = RATE_MAP[p.detectionRate];
          if (rate > 0) {
            hitAccumulatorRef.current += rate * dtSec;
            const toSample = Math.floor(hitAccumulatorRef.current);
            if (toSample > 0) {
              hitAccumulatorRef.current -= toSample;
              const hits = sim.sample_detector_hits(Math.min(toSample, 64));
              if (hits.length > 0) {
                const list = recentHitsRef.current;
                for (let i = 0; i < hits.length; i += 1) {
                  list.push({ y: hits[i], bornAt: now });
                }
                if (list.length > MAX_RECENT_HITS) {
                  list.splice(0, list.length - MAX_RECENT_HITS);
                }
                totalHitsRef.current += hits.length;
              }
            }
          }
        }

        if (needsTextureSyncRef.current && textureAllocated) {
          // Always construct a fresh view in case WASM linear memory grew.
          const texView = getTextureView(sim);
          gl.bindTexture(gl.TEXTURE_2D, fieldTex);
          gl.texSubImage2D(
            gl.TEXTURE_2D,
            0,
            0,
            0,
            gridW,
            gridH,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            texView,
          );
          needsTextureSyncRef.current = false;
        }

        // Refresh detector views from live WASM memory each frame
        profileRef.current = getDetectorProfileView(sim);
        histogramRef.current = getHistogramView(sim);
        detectorRedrawRef.current?.();

        if (now - lastTelemetryEmitRef.current > 120) {
          lastTelemetryEmitRef.current = now;
          setTelemetry({
            simTime: sim.sim_time(),
            carrierEnergy: sim.carrier_energy(),
            transmittedProb: sim.transmitted_prob(),
            reflectedProb: sim.reflected_prob(),
          });
          setTotalHits(totalHitsRef.current);
        }
      }

      if (textureAllocated) {
        gl.useProgram(program);
        gl.bindVertexArray(vao);
        gl.uniform2f(uResolution, canvas.width, canvas.height);
        gl.uniform2f(uGridSize, gridW, gridH);
        gl.uniform1f(uTime, (now - startNow) * 0.001);
        gl.uniform1i(uViewMode, p.viewMode);
        gl.uniform1i(uMode, p.mode);
        gl.uniform1f(uEta, p.eta);
        gl.uniform1f(uBarrierRatio, p.barrierRatio);
        gl.uniform1i(uShowDetector, p.mode === 2 ? 0 : 1);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }

      rafId = window.requestAnimationFrame(renderFrame);
    };

    ensureWasm()
      .then(() => {
        if (disposed) return;
        const sim = new QuantumWaveSim();
        simRef.current = sim;
        gridW = sim.grid_width();
        gridH = sim.grid_height();

        const p = paramsRef.current;
        sim.configure(
          p.mode,
          p.k0,
          p.slitWidth,
          p.slitSep,
          p.barrierRatio,
          Math.round(p.barrierThickness),
        );
        sim.step(0, p.eta);

        // Allocate the RGBA8 texture once on initialization
        gl.bindTexture(gl.TEXTURE_2D, fieldTex);
        const initialView = getTextureView(sim);
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          gridW,
          gridH,
          0,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          initialView,
        );
        textureAllocated = true;
        needsTextureSyncRef.current = false;

        profileRef.current = getDetectorProfileView(sim);
        histogramRef.current = getHistogramView(sim);
        setTelemetry({
          simTime: sim.sim_time(),
          carrierEnergy: sim.carrier_energy(),
          transmittedProb: sim.transmitted_prob(),
          reflectedProb: sim.reflected_prob(),
        });
        setWasmReady(true);
        detectorRedrawRef.current?.();

        rafId = window.requestAnimationFrame(renderFrame);
      })
      .catch((err: unknown) => {
        if (disposed) return;
        console.error('Failed to initialize QuantumWaveSim WASM:', err);
        setEngineError('Unable to load the Rust/WASM quantum solver.');
      });

    return () => {
      disposed = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      ro.disconnect();

      if (simRef.current) {
        simRef.current.free();
        simRef.current = null;
      }

      gl.deleteTexture(fieldTex);
      gl.deleteBuffer(posBuffer);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(program);
    };
  }, []);

  // Derived physics quantities for live UI & MathReveal
  const wavelength = (2 * Math.PI) / k0;
  const visibility = wasmReady ? quantum_visibility(eta) : Math.sqrt(Math.max(0, 1 - eta * eta));
  const distinguishability = eta;
  const dualitySum = visibility * visibility + distinguishability * distinguishability;
  const wkbTransmission = wasmReady
    ? quantum_wkb_transmission(barrierRatio, barrierThickness, k0)
    : (() => {
        const e = 2 * (1 - Math.cos(k0));
        const v0 = barrierRatio * e;
        if (v0 <= e) return 1;
        return Math.exp(-2 * Math.sqrt(v0 - e) * barrierThickness);
      })();
  const barrierV0 = barrierRatio * telemetry.carrierEnergy;
  const kappa = barrierV0 > telemetry.carrierEnergy ? Math.sqrt(barrierV0 - telemetry.carrierEnergy) : 0;

  const mathCards: MathCardSpec[] = useMemo(
    () => [
      {
        id: 'tdse',
        accent: 'cyan',
        title: '2D Time-Dependent Schrödinger Equation',
        summary:
          'Evolved in real time by a Visscher (1991) staggered-leapfrog symplectic FDTD kernel on a 224×160 grid (ħ = 1, 2m = 1).',
        latex: `i\\frac{\\partial \\psi}{\\partial t} = \\left(-\\nabla^2 + V(x,y)\\right)\\psi, \\quad k_0 = ${k0.toFixed(2)}, \\; \\lambda = ${wavelength.toFixed(2)}`,
        liveRows: [
          { label: 'Active mode', value: MODE_LABELS[mode] },
          { label: 'Wavevector k₀', value: `${k0.toFixed(2)} rad/cell` },
          { label: 'Wavelength λ = 2π/k₀', value: `${wavelength.toFixed(2)} cells` },
          {
            label: 'Lattice energy E = 2(1 - cos k₀)',
            value: `${telemetry.carrierEnergy.toFixed(3)}`,
            highlight: true,
          },
          { label: 'Simulation time t', value: `${telemetry.simTime.toFixed(1)} arb.` },
        ],
        note: 'Increasing k₀ shortens the de Broglie wavelength λ, tightening interference fringe spacing and raising kinetic energy E.',
        actions: [
          {
            label: 'Full Interference (η=0)',
            onApply: () => applyPreset(PRESETS[0]),
          },
          {
            label: 'Sub-Barrier Tunneling',
            onApply: () => applyPreset(PRESETS[3]),
          },
        ],
      },
      {
        id: 'duality',
        accent: 'purple',
        title: 'Englert–Greenberger–Yasin Duality',
        summary:
          'Two coupled slit channels evaluate the reduced density matrix instantaneously as continuous which-path coupling η sweeps from wave to particle behavior.',
        latex: `\\rho = |\\psi_1|^2 + |\\psi_2|^2 + 2\\underbrace{\\sqrt{1-\\eta^2}}_{V = ${visibility.toFixed(2)}}\\,\\mathrm{Re}(\\psi_1^*\\psi_2), \\quad V^2 + D^2 = 1`,
        liveRows: [
          { label: 'Which-path coupling η', value: `${eta.toFixed(2)}` },
          { label: 'Fringe visibility V = √(1 - η²)', value: `${visibility.toFixed(3)}` },
          { label: 'Path distinguishability D = η', value: `${distinguishability.toFixed(3)}` },
          { label: 'V² + D²', value: `${dualitySum.toFixed(2)}`, highlight: true },
        ],
        note: 'Switch to Phase (arg ψ) view while sweeping η toward 1.0 to watch coherence wash out past the slits.',
        actions: [
          {
            label: 'Full Interference (η=0)',
            onApply: () => {
              if (mode !== 0) {
                applyPreset(PRESETS[0]);
              } else {
                handleEtaChange(0.0);
              }
            },
          },
          {
            label: 'Partial Decoherence (η=0.6)',
            onApply: () => {
              if (mode !== 0) {
                applyPreset(PRESETS[2]);
              } else {
                handleEtaChange(0.6);
                setViewMode(1);
              }
            },
          },
          {
            label: 'Complete Collapse (η=1)',
            onApply: () => {
              if (mode !== 0) {
                applyPreset(PRESETS[1]);
              } else {
                handleEtaChange(1.0);
              }
            },
          },
        ],
      },
      {
        id: 'tunneling',
        accent: 'amber',
        title: 'Quantum Tunneling Transmission',
        summary:
          'When a wave packet strikes a barrier taller than its kinetic energy (V₀ > E), the wavefunction decays exponentially inside the barrier and emerges on the far side.',
        latex: `T_{\\mathrm{WKB}} \\approx e^{-2\\kappa a} = ${(wkbTransmission * 100).toFixed(2)}\\%, \\quad \\kappa = \\sqrt{V_0 - E} = ${kappa.toFixed(3)}`,
        liveRows: [
          { label: 'Barrier ratio V₀ / E', value: `${barrierRatio.toFixed(2)}×` },
          { label: 'Barrier width a', value: `${barrierThickness.toFixed(0)} cells` },
          { label: 'Evanescent decay κ', value: `${kappa.toFixed(3)}` },
          { label: 'T_WKB (analytical)', value: `${(wkbTransmission * 100).toFixed(2)}%` },
          {
            label: 'T_sim (transmitted)',
            value: `${(telemetry.transmittedProb * 100).toFixed(2)}%`,
            highlight: true,
          },
          { label: 'R_sim (reflected)', value: `${(telemetry.reflectedProb * 100).toFixed(2)}%` },
        ],
        note:
          barrierRatio > 1.0
            ? 'Sub-barrier regime (V₀ > E): classical particles bounce completely, yet quantum probability leaks through exponentially.'
            : 'Over-barrier regime (V₀ ≤ E): the packet passes over the barrier with partial quantum reflection at the sharp step edges.',
        actions: [
          {
            label: 'Sub-Barrier Tunneling',
            onApply: () => applyPreset(PRESETS[3]),
          },
        ],
      },
    ],
    [
      applyPreset,
      barrierRatio,
      barrierThickness,
      distinguishability,
      dualitySum,
      eta,
      handleEtaChange,
      k0,
      mode,
      telemetry.carrierEnergy,
      telemetry.reflectedProb,
      telemetry.simTime,
      telemetry.transmittedProb,
      visibility,
      wavelength,
      wkbTransmission,
      kappa,
    ],
  );

  const renderModeSpecificControls = () => {
    if (mode === 0) {
      return (
        <>
          <div className="min-w-0 sm:col-span-2 lg:col-span-1 lg:min-w-[230px] rounded-xl border border-purple-500/30 bg-purple-950/25 px-3 py-2">
            <div className="mb-1 flex items-center justify-between gap-2 text-[11px]">
              <label
                htmlFor="q-eta"
                className="font-semibold text-purple-200"
              >
                Which-Path Detector η
              </label>
              <span className="font-mono font-bold text-purple-100 tabular-nums">
                {eta.toFixed(2)}
              </span>
            </div>
            <input
              id="q-eta"
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={eta}
              onChange={(e) => handleEtaChange(parseFloat(e.target.value))}
              className="entangle-slider entangle-slider-purple"
            />
            <div className="mt-1 flex items-center gap-2 text-[10px] font-mono tabular-nums">
              <span className="text-cyan-300">V={visibility.toFixed(2)}</span>
              <div
                className="flex h-1.5 flex-1 overflow-hidden rounded-full bg-white/10"
                aria-hidden="true"
              >
                <div
                  className="h-full bg-cyan-400 transition-all duration-100"
                  style={{ width: `${Math.round(visibility * visibility * 100)}%` }}
                />
                <div
                  className="h-full bg-purple-400 transition-all duration-100"
                  style={{ width: `${Math.round(distinguishability * distinguishability * 100)}%` }}
                />
              </div>
              <span className="text-purple-300">D={distinguishability.toFixed(2)}</span>
            </div>
          </div>

          <div className="min-w-0 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
            <div className="mb-0.5 flex items-center justify-between gap-2 text-[11px]">
              <label htmlFor="q-slit-sep" className="text-neutral-300">
                Slit Separation d
              </label>
              <span className="font-mono text-white tabular-nums">{slitSep.toFixed(0)}</span>
            </div>
            <input
              id="q-slit-sep"
              type="range"
              min={14}
              max={56}
              step={1}
              value={slitSep}
              onChange={(e) => handleSlitSepChange(parseFloat(e.target.value))}
              className="entangle-slider"
            />
          </div>

          <div className="min-w-0 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
            <div className="mb-0.5 flex items-center justify-between gap-2 text-[11px]">
              <label htmlFor="q-slit-width" className="text-neutral-300">
                Slit Width w
              </label>
              <span className="font-mono text-white tabular-nums">{slitWidth.toFixed(0)}</span>
            </div>
            <input
              id="q-slit-width"
              type="range"
              min={4}
              max={22}
              step={1}
              value={slitWidth}
              onChange={(e) => handleSlitWidthChange(parseFloat(e.target.value))}
              className="entangle-slider"
            />
          </div>
        </>
      );
    }

    if (mode === 1) {
      return (
        <div className="min-w-0 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
          <div className="mb-0.5 flex items-center justify-between gap-2 text-[11px]">
            <label htmlFor="q-single-width" className="text-neutral-300">
              Slit Width w
            </label>
            <span className="font-mono text-white tabular-nums">{slitWidth.toFixed(0)}</span>
          </div>
          <input
            id="q-single-width"
            type="range"
            min={4}
            max={22}
            step={1}
            value={slitWidth}
            onChange={(e) => handleSlitWidthChange(parseFloat(e.target.value))}
            className="entangle-slider"
          />
        </div>
      );
    }

    return (
      <>
        <div className="min-w-0 rounded-xl border border-amber-500/30 bg-amber-950/20 px-3 py-2">
          <div className="mb-0.5 flex items-center justify-between gap-2 text-[11px]">
            <label htmlFor="q-barrier-ratio" className="font-semibold text-amber-200">
              Barrier V₀ / E
            </label>
            <span className="font-mono font-bold text-amber-100 tabular-nums">
              {barrierRatio.toFixed(2)}×
            </span>
          </div>
          <input
            id="q-barrier-ratio"
            type="range"
            min={0.4}
            max={2.2}
            step={0.02}
            value={barrierRatio}
            onChange={(e) => handleBarrierRatioChange(parseFloat(e.target.value))}
            className="entangle-slider entangle-slider-amber"
          />
        </div>

        <div className="min-w-0 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
          <div className="mb-0.5 flex items-center justify-between gap-2 text-[11px]">
            <label htmlFor="q-barrier-width" className="text-neutral-300">
              Barrier Width a
            </label>
            <span className="font-mono text-white tabular-nums">{barrierThickness.toFixed(0)}</span>
          </div>
          <input
            id="q-barrier-width"
            type="range"
            min={3}
            max={18}
            step={1}
            value={barrierThickness}
            onChange={(e) => handleBarrierThicknessChange(parseFloat(e.target.value))}
            className="entangle-slider entangle-slider-amber"
          />
        </div>

        <div className="flex flex-col justify-between gap-2 rounded-xl border border-amber-500/25 bg-black/40 px-3 py-2">
          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] tabular-nums">
            <span className="rounded-md bg-amber-500/20 px-1.5 py-0.5 text-amber-200">
              T {(telemetry.transmittedProb * 100).toFixed(1)}%
            </span>
            <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-neutral-200">
              WKB {(wkbTransmission * 100).toFixed(1)}%
            </span>
            <span className="rounded-md bg-cyan-500/15 px-1.5 py-0.5 text-cyan-200">
              R {(telemetry.reflectedProb * 100).toFixed(1)}%
            </span>
          </div>
          <button
            type="button"
            onClick={handleFirePulse}
            className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-amber-500/20 px-3 text-xs font-semibold text-amber-100 ring-1 ring-amber-400/40 transition-colors hover:bg-amber-500/30"
          >
            <Zap className="h-3.5 w-3.5" aria-hidden="true" />
            Fire Wave Packet
          </button>
        </div>
      </>
    );
  };

  return (
    <div className="relative flex h-full w-full overflow-hidden bg-black text-white select-none">
      {/* Main interactive stage (shifts smoothly on desktop when MathReveal opens) */}
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top bar */}
        <header className="z-20 flex shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-neutral-950/88 px-2.5 py-2 backdrop-blur-md sm:px-4">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to laboratories"
              className="flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-neutral-200 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-cyan-400"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-sm font-bold tracking-tight text-white sm:text-base">
                  Quantum Wave Lab
                </h1>
                <span
                  className={`hidden shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider sm:inline-flex ${
                    mode === 2
                      ? 'border-amber-400/35 bg-amber-500/15 text-amber-200'
                      : 'border-cyan-400/35 bg-cyan-500/15 text-cyan-200'
                  }`}
                >
                  {MODE_LABELS[mode]}
                </span>
              </div>
              <p className="hidden truncate text-[11px] text-neutral-400 md:block">
                2D TDSE symplectic wave-packet solver · Rust/WASM + WebGL2
              </p>
            </div>
          </div>

          {/* Preset discovery pills (desktop/tablet) */}
          <nav
            aria-label="Discovery presets"
            className="hidden items-center gap-1.5 xl:flex"
          >
            {PRESETS.map((preset) => {
              const active = activePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className={`min-h-9 cursor-pointer whitespace-nowrap rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                    active
                      ? preset.mode === 2
                        ? 'border-amber-400/50 bg-amber-500/20 text-amber-100'
                        : 'border-cyan-400/50 bg-cyan-500/20 text-cyan-100'
                      : 'border-white/10 bg-white/[0.03] text-neutral-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {preset.shortLabel}
                </button>
              );
            })}
          </nav>

          {/* Action buttons */}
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
              onClick={() => setIsMathOpen((prev) => !prev)}
              aria-pressed={isMathOpen}
              className={`flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                isMathOpen
                  ? 'border-cyan-400/50 bg-cyan-500/25 text-cyan-100'
                  : 'border-white/15 bg-white/[0.05] text-neutral-100 hover:bg-white/12'
              }`}
            >
              <Sigma className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Reveal Math</span>
            </button>
          </div>
        </header>

        {/* Wavefield viewport */}
        <div
          ref={stageRef}
          className="relative min-h-0 w-full flex-1 overflow-hidden bg-[#02050d]"
        >
          <canvas
            ref={canvasRef}
            className="block h-full w-full"
            aria-label="Real-time 2D quantum wavefunction simulation"
          />

          {/* Live HUD telemetry badge */}
          <div className="pointer-events-none absolute top-2.5 left-2.5 z-10 flex max-w-[calc(100%-90px)] flex-wrap items-center gap-1.5 sm:max-w-[calc(100%-145px)]">
            <span className="rounded-lg border border-white/15 bg-neutral-950/70 px-2 py-1 font-mono text-[10px] text-cyan-200 backdrop-blur-md sm:text-[11px]">
              {viewMode === 0 ? '|ψ|² Density' : 'arg ψ Phase'}
            </span>
            <span className="rounded-lg border border-white/10 bg-neutral-950/70 px-2 py-1 font-mono text-[10px] text-neutral-200 tabular-nums backdrop-blur-md sm:text-[11px]">
              λ={wavelength.toFixed(1)}
            </span>
            {mode === 0 && (
              <span className="rounded-lg border border-purple-400/30 bg-purple-950/60 px-2 py-1 font-mono text-[10px] text-purple-100 tabular-nums backdrop-blur-md sm:text-[11px]">
                V={visibility.toFixed(2)} · η={eta.toFixed(2)}
              </span>
            )}
            {mode === 2 && (
              <>
                <span className="rounded-lg border border-amber-400/35 bg-amber-950/65 px-2 py-1 font-mono text-[10px] font-semibold text-amber-200 tabular-nums backdrop-blur-md sm:text-[11px]">
                  T {(telemetry.transmittedProb * 100).toFixed(1)}%
                </span>
                <span className="hidden rounded-lg border border-white/15 bg-neutral-950/70 px-2 py-1 font-mono text-[10px] text-neutral-200 tabular-nums backdrop-blur-md sm:inline-flex sm:text-[11px]">
                  WKB {(wkbTransmission * 100).toFixed(1)}%
                </span>
                <span className="rounded-lg border border-cyan-400/30 bg-neutral-950/70 px-2 py-1 font-mono text-[10px] text-cyan-200 tabular-nums backdrop-blur-md sm:text-[11px]">
                  R {(telemetry.reflectedProb * 100).toFixed(1)}%
                </span>
              </>
            )}
            {!isPlaying && (
              <span className="rounded-lg border border-emerald-400/35 bg-emerald-950/70 px-2 py-1 text-[10px] font-semibold text-emerald-200 backdrop-blur-md sm:text-[11px]">
                Paused
              </span>
            )}
          </div>

          {/* Right-side vertical detector plate & live histogram */}
          <DetectorHistogram
            profileRef={profileRef}
            histogramRef={histogramRef}
            recentHitsRef={recentHitsRef}
            redrawRef={detectorRedrawRef}
            totalHits={totalHits}
            isTunneling={mode === 2}
            onClear={handleClearDetector}
          />

          {/* Loading / error state */}
          {!wasmReady && !engineError && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/75 backdrop-blur-sm">
              <div className="flex items-center gap-2.5 rounded-2xl border border-white/15 bg-neutral-950/90 px-4 py-3 text-sm text-cyan-200">
                <Sparkles className="h-4 w-4 animate-pulse" aria-hidden="true" />
                Initializing Rust/WASM quantum solver…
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
          <div className="flex items-center justify-between gap-2 px-2.5 py-2">
            <button
              type="button"
              onClick={() => setIsMobileControlsOpen((prev) => !prev)}
              aria-expanded={isMobileControlsOpen}
              className="flex min-h-11 flex-1 cursor-pointer items-center justify-between gap-2 rounded-xl border border-white/15 bg-white/[0.05] px-3 text-xs font-semibold text-white"
            >
              <span className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-cyan-300" aria-hidden="true" />
                Controls · {MODE_LABELS[mode]}
              </span>
              {isMobileControlsOpen ? (
                <ChevronDown className="h-4 w-4 text-neutral-400" aria-hidden="true" />
              ) : (
                <ChevronUp className="h-4 w-4 text-neutral-400" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={handleClearDetector}
              aria-label="Clear detector"
              className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-xl border border-white/15 bg-white/[0.04] text-neutral-300 hover:bg-white/10 hover:text-white"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {isMobileControlsOpen && (
            <div className="max-h-[44dvh] space-y-3 overflow-y-auto border-t border-white/10 px-3 pt-3 pb-4">
              {/* Presets */}
              <div className="grid grid-cols-2 gap-1.5">
                {PRESETS.map((preset) => {
                  const active = activePreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyPreset(preset)}
                      className={`min-h-11 cursor-pointer rounded-xl border px-2 text-xs font-medium transition-colors ${
                        active
                          ? preset.mode === 2
                            ? 'border-amber-400/50 bg-amber-500/20 text-amber-100'
                            : 'border-cyan-400/50 bg-cyan-500/20 text-cyan-100'
                          : 'border-white/10 bg-white/[0.03] text-neutral-300'
                      }`}
                    >
                      {preset.shortLabel}
                    </button>
                  );
                })}
              </div>

              {/* Barrier modes */}
              <div className="grid grid-cols-3 gap-1.5">
                {([0, 1, 2] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => handleModeChange(m)}
                    className={`min-h-11 cursor-pointer rounded-xl border px-1.5 text-[11px] font-semibold transition-colors ${
                      mode === m
                        ? m === 2
                          ? 'border-amber-400/50 bg-amber-500/20 text-amber-100'
                          : 'border-cyan-400/50 bg-cyan-500/20 text-cyan-100'
                        : 'border-white/10 bg-white/[0.03] text-neutral-300'
                    }`}
                  >
                    {MODE_LABELS[m]}
                  </button>
                ))}
              </div>

              {/* View mode + Detection rate */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setViewMode(0)}
                  className={`min-h-11 cursor-pointer rounded-xl border text-xs font-medium ${
                    viewMode === 0
                      ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-100'
                      : 'border-white/10 bg-white/[0.03] text-neutral-300'
                  }`}
                >
                  |ψ|² Density
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode(1)}
                  className={`min-h-11 cursor-pointer rounded-xl border text-xs font-medium ${
                    viewMode === 1
                      ? 'border-purple-400/50 bg-purple-500/20 text-purple-100'
                      : 'border-white/10 bg-white/[0.03] text-neutral-300'
                  }`}
                >
                  Phase arg ψ
                </button>
              </div>

              <div className="grid grid-cols-4 gap-1">
                {DETECTION_RATES.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setDetectionRate(r.id)}
                    className={`min-h-11 cursor-pointer rounded-lg border px-1 text-[11px] font-medium ${
                      detectionRate === r.id
                        ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-100'
                        : 'border-white/10 bg-white/[0.03] text-neutral-300'
                    }`}
                  >
                    {r.shortLabel}
                  </button>
                ))}
              </div>

              {/* Wavevector k0 */}
              <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
                <div className="mb-0.5 flex items-center justify-between gap-2 text-[11px]">
                  <label htmlFor="q-k0-mobile" className="text-neutral-300">
                    Wavevector k₀ (λ = {wavelength.toFixed(2)})
                  </label>
                  <span className="font-mono text-white tabular-nums">{k0.toFixed(2)}</span>
                </div>
                <input
                  id="q-k0-mobile"
                  type="range"
                  min={0.42}
                  max={1.2}
                  step={0.01}
                  value={k0}
                  onChange={(e) => handleK0Change(parseFloat(e.target.value))}
                  className="entangle-slider"
                />
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {renderModeSpecificControls()}
              </div>
            </div>
          )}
        </div>

        {/* Desktop control dock (>=1024px) */}
        <footer className="z-20 hidden shrink-0 flex-col gap-2 border-t border-white/10 bg-neutral-950/92 px-4 py-2.5 backdrop-blur-xl lg:flex">
          {/* Top row: Mode tabs, view toggle, detection rate, preset pills on smaller desktop */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5" role="tablist" aria-label="Barrier mode">
              {([0, 1, 2] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={mode === m}
                  onClick={() => handleModeChange(m)}
                  className={`min-h-9 cursor-pointer rounded-lg border px-3 text-xs font-semibold transition-colors ${
                    mode === m
                      ? m === 2
                        ? 'border-amber-400/50 bg-amber-500/20 text-amber-100'
                        : 'border-cyan-400/50 bg-cyan-500/20 text-cyan-100'
                      : 'border-white/10 bg-white/[0.03] text-neutral-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {MODE_LABELS[m]}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 xl:hidden">
              {PRESETS.map((preset) => {
                const active = activePreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className={`min-h-9 cursor-pointer rounded-lg border px-2 text-[11px] font-medium transition-colors ${
                      active
                        ? preset.mode === 2
                          ? 'border-amber-400/50 bg-amber-500/20 text-amber-100'
                          : 'border-cyan-400/50 bg-cyan-500/20 text-cyan-100'
                        : 'border-white/10 bg-white/[0.03] text-neutral-300 hover:bg-white/10'
                    }`}
                  >
                    {preset.shortLabel}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              {/* View mode toggle */}
              <div className="flex overflow-hidden rounded-lg border border-white/10 bg-black/50 p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode(0)}
                  className={`min-h-8 cursor-pointer rounded-md px-2.5 text-[11px] font-semibold transition-colors ${
                    viewMode === 0
                      ? 'bg-cyan-500/25 text-cyan-100'
                      : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  |ψ|² Density
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode(1)}
                  className={`min-h-8 cursor-pointer rounded-md px-2.5 text-[11px] font-semibold transition-colors ${
                    viewMode === 1
                      ? 'bg-purple-500/25 text-purple-100'
                      : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  Phase arg ψ
                </button>
              </div>

              {/* Detection rate selector */}
              <div className="flex overflow-hidden rounded-lg border border-white/10 bg-black/50 p-0.5">
                {DETECTION_RATES.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    title={r.label}
                    onClick={() => setDetectionRate(r.id)}
                    className={`min-h-8 cursor-pointer rounded-md px-2 text-[11px] font-medium transition-colors ${
                      detectionRate === r.id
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
                onClick={handleClearDetector}
                className="flex min-h-9 cursor-pointer items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-[11px] font-medium text-neutral-300 transition-colors hover:bg-white/10 hover:text-white"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Clear
              </button>
            </div>
          </div>

          {/* Bottom row: sliders */}
          <div
            className={`grid gap-2.5 ${
              mode === 1
                ? 'grid-cols-2 max-w-xl'
                : mode === 0
                  ? 'grid-cols-2 xl:grid-cols-[minmax(150px,1fr)_minmax(220px,1.4fr)_minmax(130px,0.85fr)_minmax(130px,0.85fr)]'
                  : 'grid-cols-2 xl:grid-cols-[minmax(145px,1fr)_minmax(145px,1fr)_minmax(125px,0.85fr)_minmax(195px,1.15fr)]'
            }`}
          >
            <div className="min-w-0 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
              <div className="mb-0.5 flex items-center justify-between gap-2 text-[11px]">
                <label htmlFor="q-k0" className="text-neutral-300">
                  Wavevector k₀ <span className="text-neutral-500">(λ={wavelength.toFixed(1)})</span>
                </label>
                <span className="font-mono text-white tabular-nums">{k0.toFixed(2)}</span>
              </div>
              <input
                id="q-k0"
                type="range"
                min={0.42}
                max={1.2}
                step={0.01}
                value={k0}
                onChange={(e) => handleK0Change(parseFloat(e.target.value))}
                className="entangle-slider"
              />
            </div>

            {renderModeSpecificControls()}
          </div>
        </footer>
      </div>

      {/* Non-blocking live-substituted equation panel */}
      <MathReveal
        isOpen={isMathOpen}
        onClose={() => setIsMathOpen(false)}
        title="Quantum Wave Physics"
        subtitle="Live TDSE telemetry from Rust/WASM"
        cards={mathCards}
      />
    </div>
  );
};

export default QuantumWaveLab;
