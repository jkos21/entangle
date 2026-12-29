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
import DetectorHistogram, { type DetectorHitPoint } from './DetectorHistogram';
import HudMetricChip from './HudMetricChip';
import LabStageGuide from './LabStageGuide';
import AnatomyOverlay from './AnatomyOverlay';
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
import type {
  AnatomyCalloutSpec,
  IntuitionCardSpec,
  MathCardSpec,
  MissionStepSpec,
} from '../types/experiments';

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
  const [showLabels, setShowLabels] = useState<boolean>(false);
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
        symbolGuide: [
          { symbol: 'ψ', meaning: 'Quantum wave describing where a particle is likely to be found.' },
          { symbol: 'k₀', meaning: 'Wave momentum — higher values mean more energy and tighter ripples.' },
          { symbol: 'λ', meaning: 'Distance between two wave crests (shorter λ packs stripes closer).' },
          { symbol: 'V(x,y)', meaning: 'Wall height / energy landscape that blocks or bends the wave.' },
        ],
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
        symbolGuide: [
          { symbol: 'η', meaning: 'How strongly a detector peeks at which slit the particle took (0 = off, 1 = full).' },
          { symbol: 'V', meaning: 'Stripe sharpness / visibility (1 = crisp zebra stripes, 0 = flat piles).' },
          { symbol: 'D', meaning: 'How confidently you can tell which slit was used.' },
          { symbol: 'V² + D² = 1', meaning: 'Strict tradeoff: knowing the path kills the wave stripes.' },
        ],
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
        symbolGuide: [
          { symbol: 'V₀ / E', meaning: 'Wall height compared to the particle’s energy (>1 means taller than the particle).' },
          { symbol: 'a', meaning: 'Thickness of the energy wall.' },
          { symbol: 'κ', meaning: 'How rapidly the wave fades inside the wall.' },
          { symbol: 'T_WKB', meaning: 'Estimated percentage of particles that ghost through the wall.' },
        ],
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

  const intuitionCards: IntuitionCardSpec[] = useMemo(
    () => [
      {
        id: 'q-int-both-doors',
        accent: 'cyan',
        title: 'One Particle, Two Doors at Once',
        whatYouSee:
          'A glowing wave pours through both slits at the same time and ripples out like water waves. Bright stripes appear where crests stack together; dark gaps appear where crests cancel troughs.',
        whyItMatters:
          'Even when you fire particles one single dot at a time onto the right-hand screen, each hit looks random — yet over hundreds of hits, they secretly rebuild the exact zebra-stripe wave pattern.',
        realWorld:
          'Physicists have done this with single electrons, photons, and even massive molecules — confirming matter itself behaves like a probability wave.',
        legend: [
          { swatch: 'bg-cyan-300', label: 'Bright Wave', meaning: 'High chance of detecting a particle here.' },
          { swatch: 'bg-neutral-900 border border-white/35', label: 'Dark Stripe', meaning: 'Waves canceled out — particles rarely land here.' },
          { swatch: 'bg-amber-300', label: 'Gold Dots', meaning: 'Individual single-particle impacts hitting the screen.' },
        ],
        actions: [
          { label: "Load Young's Interference", onApply: () => applyPreset(PRESETS[0]) },
        ],
      },
      {
        id: 'q-int-peek',
        accent: 'purple',
        title: 'Why Peeking Erases the Stripes',
        whatYouSee:
          'Dragging Peek at Slits (η) toward 100% smoothly washes away the zebra stripes and leaves two ordinary smeared mounds — just like throwing marbles through two slots.',
        whyItMatters:
          'To know which slit the particle used, a detector has to interact with it. That information destroys the delicate phase alignment between the two paths, trading wave stripes for path certainty.',
        realWorld:
          'This exact fragility ("decoherence") is the #1 engineering hurdle keeping real quantum computers from losing their calculations.',
        actions: [
          { label: 'Partial Peek (60%)', onApply: () => applyPreset(PRESETS[2]) },
          { label: 'Full Peek (100%)', onApply: () => applyPreset(PRESETS[1]) },
        ],
      },
      {
        id: 'q-int-tunnel',
        accent: 'amber',
        title: 'Ghosting Through Solid Walls',
        whatYouSee:
          'Switch to Tunneling and fire a pulse at a wall taller than its own energy (V₀/E > 1). Most of the wave bounces back — yet a faint ripple still leaks out the far side.',
        whyItMatters:
          'A tennis ball thrown softly at a concrete wall bounces back 100% of the time. A quantum wave doesn’t stop dead at the edge; it decays smoothly inside and survives if the wall is thin enough.',
        realWorld:
          'Quantum tunneling lets the Sun fuse hydrogen into helium and powers every modern SSD flash memory chip and scanning tunneling microscope.',
        actions: [
          { label: 'Try Sub-Barrier Tunneling', onApply: () => applyPreset(PRESETS[3]) },
        ],
      },
    ],
    [applyPreset],
  );

  const narrator = useMemo(() => {
    if (mode === 2) {
      if (barrierRatio > 1.0) {
        return {
          headline: 'Quantum Tunneling',
          text: `The wall is ${barrierRatio.toFixed(2)}× taller than the particle’s energy — classically impossible to cross, yet ${(telemetry.transmittedProb * 100).toFixed(1)}% leaks through.`,
        };
      }
      return {
        headline: 'Low Energy Step',
        text: `The particle has more energy than the wall (${barrierRatio.toFixed(2)}×), so most passes over — though sharp edges still reflect ${(telemetry.reflectedProb * 100).toFixed(1)}%.`,
      };
    }
    if (mode === 1) {
      return {
        headline: 'Single Slit Diffraction',
        text: 'With only one opening, waves fan outward into one wide bright hump. Narrow the slit to make the wave spread even wider.',
      };
    }
    if (eta < 0.15) {
      return {
        headline: 'Wave Mode Active',
        text: 'Not peeking at the slits — each particle travels through both openings at once, so random detector dots self-organize into bright & dark stripes.',
      };
    }
    if (eta < 0.85) {
      return {
        headline: 'Partial Peeking',
        text: `Peeking at ${(eta * 100).toFixed(0)}% leaks some path information, blurring the interference stripes down to ${(visibility * 100).toFixed(0)}% sharpness.`,
      };
    }
    return {
      headline: 'Particle Mode Collapsed',
      text: 'Peeking 100% forces each particle to pick one slit. Interference stripes vanish completely into two normal marble-like piles.',
    };
  }, [barrierRatio, eta, mode, telemetry.reflectedProb, telemetry.transmittedProb, visibility]);

  const missionSteps: MissionStepSpec[] = useMemo(
    () => [
      {
        id: 'q-single-dots',
        title: 'Spot Single Particles',
        prompt: 'In Double Slit with Peek at 0%, set the hit rate to 2/s and watch individual dots land one by one.',
        aha: 'Every single particle hits the detector at one tiny random point — never smeared out like a wave.',
        isComplete: mode === 0 && eta <= 0.1 && detectionRate === 'slow' && totalHits >= 4,
        autoApplyLabel: 'Slow 2/s Hits',
        onAutoApply: () => {
          setActivePreset(null);
          setMode(0);
          setEta(0);
          setDetectionRate('slow');
          setIsPlaying(true);
          reconfigureSim(
            0,
            paramsRef.current.k0,
            paramsRef.current.slitWidth,
            paramsRef.current.slitSep,
            paramsRef.current.barrierRatio,
            paramsRef.current.barrierThickness,
            0,
          );
        },
      },
      {
        id: 'q-stripes',
        title: 'Watch Dots Build Stripes',
        prompt: 'Turn the hit rate up to 200/s and collect at least 250 hits while keeping Peek at 0%.',
        aha: 'Hundreds of seemingly random single-particle dots lock into crisp zebra stripes predicted by wave interference.',
        isComplete: mode === 0 && eta <= 0.15 && totalHits >= 250,
        autoApplyLabel: 'Flood 200/s',
        onAutoApply: () => {
          setActivePreset(null);
          if (mode !== 0 || eta > 0.15) {
            setMode(0);
            setEta(0);
            reconfigureSim(
              0,
              paramsRef.current.k0,
              paramsRef.current.slitWidth,
              paramsRef.current.slitSep,
              paramsRef.current.barrierRatio,
              paramsRef.current.barrierThickness,
              0,
            );
          }
          setDetectionRate('flood');
          setIsPlaying(true);
        },
      },
      {
        id: 'q-collapse',
        title: 'Peek at the Slits',
        prompt: 'Drag Peek at Slits (η) all the way to 1.00 and watch the right-hand detector pattern change.',
        aha: 'Measuring which door the particle took instantly erases the interference stripes — wave behavior vanishes.',
        isComplete: mode === 0 && eta >= 0.95,
        autoApplyLabel: 'Peek 100%',
        onAutoApply: () => {
          if (mode !== 0) {
            setMode(0);
            reconfigureSim(
              0,
              paramsRef.current.k0,
              paramsRef.current.slitWidth,
              paramsRef.current.slitSep,
              paramsRef.current.barrierRatio,
              paramsRef.current.barrierThickness,
              1.0,
            );
            setEta(1.0);
          } else {
            handleEtaChange(1.0);
          }
        },
      },
    ],
    [detectionRate, eta, handleEtaChange, mode, reconfigureSim, totalHits],
  );

  const anatomyCallouts: AnatomyCalloutSpec[] = useMemo(() => {
    const items: AnatomyCalloutSpec[] = [
      {
        id: 'q-emitter',
        xPct: 12,
        yPct: 50,
        placement: 'below',
        align: 'left',
        accent: 'cyan',
        title: 'Quantum Emitter',
        detail: 'Launches waves moving left to right.',
      },
    ];

    if (mode === 2) {
      items.push(
        {
          id: 'q-wall',
          xPct: 43,
          yPct: 34,
          placement: 'above',
          align: 'center',
          accent: 'amber',
          title: 'Solid Energy Wall',
          detail: 'Taller than the particle’s energy when V₀/E > 1.',
        },
        {
          id: 'q-tunnel-wave',
          xPct: 67,
          yPct: 50,
          placement: 'below',
          align: 'center',
          accent: 'emerald',
          title: 'Ghosted Transmitted Wave',
          detail: 'Small probability that leaked straight through the wall.',
        },
      );
    } else {
      items.push(
        {
          id: 'q-slits',
          xPct: 29,
          yPct: 34,
          placement: 'above',
          align: 'center',
          accent: 'purple',
          title: mode === 0 ? 'Double Slit Barrier' : 'Single Slit Barrier',
          detail:
            mode === 0
              ? 'Splits the wave into two overlapping ripples.'
              : 'Forces the wave through one narrow gap.',
        },
        {
          id: 'q-fringes',
          xPct: 56,
          yPct: 54,
          placement: 'below',
          align: 'center',
          accent: 'cyan',
          title: mode === 0 ? 'Interference Stripes' : 'Diffraction Spread',
          detail:
            mode === 0
              ? 'Bright = crests add; dark = crests cancel.'
              : 'Narrow openings fan the wave wider.',
        },
        {
          id: 'q-detector',
          xPct: 77,
          yPct: 72,
          placement: 'above',
          align: 'right',
          accent: 'amber',
          title: 'Detector & Hit Graph',
          detail: 'Tallies single particle dots into a live curve.',
        },
      );
    }

    return items;
  }, [mode]);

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
                Peek at Slits (η)
              </label>
              <span className="font-mono font-bold text-purple-100 tabular-nums">
                {Math.round(eta * 100)}%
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
              <span className="text-cyan-300">Stripes {Math.round(visibility * 100)}%</span>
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
              <span className="text-purple-300">Path {Math.round(distinguishability * 100)}%</span>
            </div>
          </div>

          <div className="min-w-0 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
            <div className="mb-0.5 flex items-center justify-between gap-2 text-[11px]">
              <label htmlFor="q-slit-sep" className="text-neutral-300">
                Gap Between Slits (d)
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
                Slit Opening (w)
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
              Slit Opening (w)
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
              Wall Height vs. Energy (V₀/E)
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
              Wall Thickness (a)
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
              Leaked {(telemetry.transmittedProb * 100).toFixed(1)}%
            </span>
            <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-neutral-200">
              Est. {(wkbTransmission * 100).toFixed(1)}%
            </span>
            <span className="rounded-md bg-cyan-500/15 px-1.5 py-0.5 text-cyan-200">
              Bounced {(telemetry.reflectedProb * 100).toFixed(1)}%
            </span>
          </div>
          <button
            type="button"
            onClick={handleFirePulse}
            className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-amber-500/20 px-3 text-xs font-semibold text-amber-100 ring-1 ring-amber-400/40 transition-colors hover:bg-amber-500/30"
          >
            <Zap className="h-3.5 w-3.5" aria-hidden="true" />
            Fire Wave Pulse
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
                Fire quantum waves at slits or solid walls · watch wave stripes &amp; tunneling live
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
                  ? 'border-cyan-400/50 bg-cyan-500/25 text-cyan-100'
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
          accent={mode === 2 ? 'amber' : 'purple'}
          narratorHeadline={narrator.headline}
          narratorText={narrator.text}
          steps={missionSteps}
        />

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

          {/* Interactive Plain-English HUD Chips */}
          <div className="pointer-events-none absolute top-2.5 left-2.5 z-10 flex max-w-[calc(100%-90px)] flex-wrap items-center gap-1.5 sm:max-w-[calc(100%-145px)]">
            <HudMetricChip
              label={viewMode === 0 ? 'Wave Brightness (|ψ|²)' : 'Wave Crests (Phase)'}
              accent={viewMode === 0 ? 'cyan' : 'purple'}
              tooltip={
                viewMode === 0
                  ? 'Brighter spots show higher probability of detecting a particle there.'
                  : 'Rainbow colors show the wave crest timing — matching colors add up, opposite colors cancel out.'
              }
            />
            <HudMetricChip
              label="Wavelength"
              value={`λ=${wavelength.toFixed(1)}`}
              tooltip="Distance between consecutive wave crests. Shorter waves pack interference stripes closer together."
            />
            {mode === 0 && (
              <HudMetricChip
                label={`Stripes ${Math.round(visibility * 100)}%`}
                value={`· Peek ${Math.round(eta * 100)}%`}
                accent="purple"
                tooltip="Wave-particle tradeoff: peeking harder at which slit a particle uses erases the interference stripes."
              />
            )}
            {mode === 2 && (
              <>
                <HudMetricChip
                  label="Leaked"
                  value={`${(telemetry.transmittedProb * 100).toFixed(1)}%`}
                  accent="amber"
                  tooltip="Share of the quantum wave that successfully tunneled through the wall to the right side."
                />
                <HudMetricChip
                  label="Est."
                  value={`${(wkbTransmission * 100).toFixed(1)}%`}
                  className="hidden sm:inline-flex"
                  tooltip="Quick textbook estimate (WKB formula) for how much of the wave should leak through."
                />
                <HudMetricChip
                  label="Bounced"
                  value={`${(telemetry.reflectedProb * 100).toFixed(1)}%`}
                  accent="cyan"
                  tooltip="Share of the wave reflected back to the left side of the barrier."
                />
              </>
            )}
            {!isPlaying && (
              <span className="rounded-lg border border-emerald-400/35 bg-emerald-950/70 px-2 py-1 text-[10px] font-semibold text-emerald-200 backdrop-blur-md sm:text-[11px]">
                Paused
              </span>
            )}
          </div>

          {/* Toggleable On-Canvas Anatomy Labels (disabled by default) */}
          <AnatomyOverlay isOpen={showLabels} callouts={anatomyCallouts} />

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
                  Wave Brightness (|ψ|²)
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
                  Wave Crests (Phase)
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
                    Particle Energy (k₀ · λ = {wavelength.toFixed(1)})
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
                  Wave Brightness (|ψ|²)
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
                  Wave Crests (Phase)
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
                  Particle Energy (k₀) <span className="text-neutral-500">(λ={wavelength.toFixed(1)})</span>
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

      {/* Non-blocking live intuition & equation panel */}
      <MathReveal
        isOpen={isMathOpen}
        onClose={() => setIsMathOpen(false)}
        title="Quantum Wave Guide"
        subtitle="Plain-English intuition & live Rust/WASM equations"
        intuitionCards={intuitionCards}
        cards={mathCards}
      />
    </div>
  );
};

export default QuantumWaveLab;
