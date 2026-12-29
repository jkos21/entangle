import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Pause,
  Play,
  RotateCcw,
  Route,
  Sigma,
  SlidersHorizontal,
} from 'lucide-react';
import MathReveal from './MathReveal';
import GeodesicOverlay from './GeodesicOverlay';
import { fragmentShaderSource, vertexShaderSource } from './shaders/blackhole';
import {
  NEUTRON_STAR_RADIUS_RS,
  ensureWasm,
  getEquatorialRays,
  getKerrTelemetry,
} from '../physics/wasmEngine';
import {
  DEFAULT_SIM_MS_PER_SEC,
  MIN_SIM_MS_PER_SEC,
  PULSAR_DEFAULT_FREQ_HZ,
  PULSAR_DEFAULT_MASS,
  PULSAR_MAX_FREQ_HZ,
  PULSAR_MAX_MASS,
  PULSAR_MIN_FREQ_HZ,
  PULSAR_MIN_MASS,
  SIM_MS_STEP,
  computeBeloborodovVisibleFraction,
  computePulsarKerrSpin,
  computePulsarSlowMoState,
  getMaxObservableSimMsPerSec,
} from '../physics/pulsarTiming';
import type { MathCardSpec } from '../types/experiments';

interface GravitationalLensingProps {
  onBack: () => void;
  initialPreset?: string | null;
}

type CompactObjectType = 0 | 1; // 0 = Kerr Black Hole, 1 = Millisecond Pulsar

interface CameraState {
  pitch: number; // radians; 0 = equatorial edge-on (i=90°), ±pi/2 = polar face-on (i=0°)
  yaw: number;
  distance: number;
}

interface PresetConfig {
  id: string;
  label: string;
  shortLabel: string;
  objectType: CompactObjectType;
  mass: number;
  spin: number;
  diskBrightness: number;
  diskTemp: number;
  showDisk: boolean;
  showJets: boolean;
  jetIntensity: number;
  jetSpread: number;
  pulsarFreqHz?: number;
  pulsarSimMsPerSec?: number;
  bgMode: number;
  camera: CameraState;
}

const MIN_CAMERA_DIST = 5.5;
const MAX_CAMERA_DIST = 38.0;

const SKY_MODES = [
  { id: 0, shortLabel: 'Stars', label: 'Deep Starfield' },
  { id: 1, shortLabel: 'Grid', label: 'Celestial Grid' },
  { id: 2, shortLabel: 'Galaxy', label: 'Galactic Bulge' },
  { id: 3, shortLabel: 'Nebula', label: 'Emission Nebula' },
] as const;

const PRESETS: PresetConfig[] = [
  {
    id: 'eht',
    label: 'EHT / Gargantua',
    shortLabel: 'Gargantua',
    objectType: 0,
    mass: 100,
    spin: 0.94,
    diskBrightness: 1.35,
    diskTemp: 6200,
    showDisk: true,
    showJets: false,
    jetIntensity: 0.75,
    jetSpread: 0.14,
    bgMode: 2,
    camera: { pitch: 0.14, yaw: 0.25, distance: 13.5 },
  },
  {
    id: 'einstein-ring',
    label: 'Einstein Ring',
    shortLabel: 'Einstein Ring',
    objectType: 0,
    mass: 180,
    spin: 0.0,
    diskBrightness: 0.0,
    diskTemp: 5800,
    showDisk: false,
    showJets: false,
    jetIntensity: 0.0,
    jetSpread: 0.15,
    bgMode: 1,
    camera: { pitch: 0.02, yaw: 0.0, distance: 11.5 },
  },
  {
    id: 'quasar',
    label: 'Quasar Jets',
    shortLabel: 'Quasar',
    objectType: 0,
    mass: 450,
    spin: 0.99,
    diskBrightness: 1.6,
    diskTemp: 7600,
    showDisk: true,
    showJets: true,
    jetIntensity: 0.95,
    jetSpread: 0.13,
    bgMode: 3,
    camera: { pitch: 0.34, yaw: -0.32, distance: 17.5 },
  },
  {
    id: 'pulsar',
    label: 'Millisecond Pulsar',
    shortLabel: 'Pulsar',
    objectType: 1,
    mass: PULSAR_DEFAULT_MASS,
    spin: computePulsarKerrSpin(PULSAR_DEFAULT_MASS, PULSAR_DEFAULT_FREQ_HZ),
    diskBrightness: 0.55,
    diskTemp: 8200,
    showDisk: false,
    showJets: true,
    jetIntensity: 1.0,
    jetSpread: 0.17,
    pulsarFreqHz: PULSAR_DEFAULT_FREQ_HZ,
    pulsarSimMsPerSec: DEFAULT_SIM_MS_PER_SEC,
    bgMode: 0,
    camera: { pitch: 0.24, yaw: 0.22, distance: 12.2 },
  },
];

const DEFAULT_PRESET = PRESETS[0];

function resolvePreset(presetId?: string | null): PresetConfig {
  if (!presetId) return DEFAULT_PRESET;
  return PRESETS.find((p) => p.id === presetId) ?? DEFAULT_PRESET;
}

function inclinationDegFromPitch(pitch: number): number {
  const camDirY = Math.sin(pitch);
  return (Math.acos(Math.min(1, Math.abs(camDirY))) * 180) / Math.PI;
}

function clampPitch(pitch: number): number {
  const limit = Math.PI / 2 - 0.03;
  return Math.max(-limit, Math.min(limit, pitch));
}

function clampDistance(dist: number): number {
  return Math.max(MIN_CAMERA_DIST, Math.min(MAX_CAMERA_DIST, dist));
}

function detectMobileTier(cssWidth: number, cssHeight: number): boolean {
  const coarse =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  return coarse || Math.min(cssWidth, cssHeight) < 640;
}

const GravitationalLensing: React.FC<GravitationalLensingProps> = ({
  onBack,
  initialPreset = null,
}) => {
  const initialConfig = resolvePreset(initialPreset);

  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [activePresetId, setActivePresetId] = useState<string | null>(initialConfig.id);
  const [objectType, setObjectType] = useState<CompactObjectType>(initialConfig.objectType);
  const [bhMass, setBhMass] = useState<number>(
    initialConfig.objectType === 0 ? initialConfig.mass : DEFAULT_PRESET.mass,
  );
  const [bhSpin, setBhSpin] = useState<number>(
    initialConfig.objectType === 0 ? initialConfig.spin : DEFAULT_PRESET.spin,
  );
  const [pulsarMass, setPulsarMass] = useState<number>(
    initialConfig.objectType === 1 ? initialConfig.mass : PULSAR_DEFAULT_MASS,
  );
  const [pulsarFreqHz, setPulsarFreqHz] = useState<number>(
    initialConfig.pulsarFreqHz ?? PULSAR_DEFAULT_FREQ_HZ,
  );
  const [pulsarSimMsPerSec, setPulsarSimMsPerSec] = useState<number>(
    initialConfig.pulsarSimMsPerSec ?? DEFAULT_SIM_MS_PER_SEC,
  );
  const [diskBrightness, setDiskBrightness] = useState<number>(
    initialConfig.showDisk
      ? Math.max(initialConfig.diskBrightness, 0.85)
      : initialConfig.diskBrightness,
  );
  const [showDisk, setShowDisk] = useState<boolean>(initialConfig.showDisk);
  const [showJets, setShowJets] = useState<boolean>(initialConfig.showJets);
  const [bgMode, setBgMode] = useState<number>(initialConfig.bgMode);
  const [showPaths, setShowPaths] = useState<boolean>(false);
  const [isMathOpen, setIsMathOpen] = useState<boolean>(false);
  const [isPlaying, setIsPlaying] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
    return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });
  const [isControlsExpanded, setIsControlsExpanded] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return window.innerWidth >= 1024;
  });
  const [wasmReady, setWasmReady] = useState<boolean>(false);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [inclinationDeg, setInclinationDeg] = useState<number>(() =>
    inclinationDegFromPitch(initialConfig.camera.pitch),
  );
  const [cameraDistance, setCameraDistance] = useState<number>(initialConfig.camera.distance);

  // Live refs read directly inside the single WebGL2 rAF loop (zero shader recompiles)
  const cameraRef = useRef<CameraState>({ ...initialConfig.camera });
  const lastHudPushRef = useRef<number>(0);
  const wheelSyncTimerRef = useRef<number | null>(null);
  const simTimeRef = useRef<number>(0);
  const pulsarPhaseRef = useRef<number>(0);
  const isPlayingRef = useRef<boolean>(isPlaying);
  const dirtyRef = useRef<boolean>(true);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchDistRef = useRef<number | null>(null);

  const initialSlowMo = computePulsarSlowMoState(
    initialConfig.pulsarFreqHz ?? PULSAR_DEFAULT_FREQ_HZ,
    initialConfig.pulsarSimMsPerSec ?? DEFAULT_SIM_MS_PER_SEC,
  );

  const renderParamsRef = useRef({
    objectType: initialConfig.objectType,
    mass: initialConfig.mass,
    spin: initialConfig.spin,
    diskBrightness: initialConfig.diskBrightness,
    diskTemp: initialConfig.diskTemp,
    showDisk: initialConfig.showDisk,
    showJets: initialConfig.showJets,
    jetIntensity: initialConfig.jetIntensity,
    jetSpread: initialConfig.jetSpread,
    pulsarVisualRevPerSec: initialSlowMo.visualRevPerSec,
    bgMode: initialConfig.bgMode,
    rHorizon: 0.67,
    rIsco: 1.01,
  });

  const isNeutronStar = objectType === 1;
  const effectiveMass = isNeutronStar ? pulsarMass : bhMass;
  const effectiveSpin = useMemo(
    () => (isNeutronStar ? computePulsarKerrSpin(pulsarMass, pulsarFreqHz) : bhSpin),
    [isNeutronStar, pulsarMass, pulsarFreqHz, bhSpin],
  );
  const slowMo = useMemo(
    () => computePulsarSlowMoState(pulsarFreqHz, pulsarSimMsPerSec),
    [pulsarFreqHz, pulsarSimMsPerSec],
  );
  const visibleSurfacePct = useMemo(
    () => computeBeloborodovVisibleFraction(NEUTRON_STAR_RADIUS_RS) * 100,
    [],
  );

  // Initialize Rust/WASM kernel once
  useEffect(() => {
    let active = true;
    ensureWasm()
      .then(() => {
        if (active) setWasmReady(true);
      })
      .catch((err) => {
        console.error('Failed to initialize WASM physics engine:', err);
      });
    return () => {
      active = false;
    };
  }, []);

  // Exact Rust/WASM telemetry bundle for HUD, shader uniforms, overlay, and MathReveal
  const telemetry = useMemo(() => {
    void wasmReady;
    return getKerrTelemetry(effectiveMass, effectiveSpin, inclinationDeg, isNeutronStar);
  }, [wasmReady, effectiveMass, effectiveSpin, inclinationDeg, isNeutronStar]);

  // Equatorial RK4 ray bundle computed only when the overlay is open (or spin/mode changes)
  const equatorialRays = useMemo(() => {
    if (!showPaths || !wasmReady) return [];
    return getEquatorialRays(effectiveSpin, isNeutronStar, 20, 480);
  }, [showPaths, wasmReady, effectiveSpin, isNeutronStar]);

  // Keep live shader ref synchronized with React controls & exact WASM radii
  useEffect(() => {
    isPlayingRef.current = isPlaying;
    dirtyRef.current = true;
  }, [isPlaying]);

  useEffect(() => {
    const activePreset = PRESETS.find((p) => p.id === activePresetId);
    renderParamsRef.current = {
      objectType,
      mass: effectiveMass,
      spin: effectiveSpin,
      diskBrightness,
      diskTemp: isNeutronStar ? 8200 : (activePreset?.diskTemp ?? 6400),
      showDisk,
      showJets,
      jetIntensity: isNeutronStar ? 1.0 : (activePreset?.jetIntensity ?? 0.85),
      jetSpread: isNeutronStar ? 0.17 : (activePreset?.jetSpread ?? 0.14),
      pulsarVisualRevPerSec: slowMo.visualRevPerSec,
      bgMode,
      rHorizon: telemetry.rHorizonRs,
      rIsco: telemetry.rIscoProRs,
    };
    dirtyRef.current = true;
  }, [
    activePresetId,
    objectType,
    effectiveMass,
    effectiveSpin,
    diskBrightness,
    showDisk,
    showJets,
    bgMode,
    isNeutronStar,
    slowMo.visualRevPerSec,
    telemetry.rHorizonRs,
    telemetry.rIscoProRs,
  ]);

  const syncCameraHud = useCallback((force = false) => {
    const now = performance.now();
    // Throttle live UI/MathReveal updates to ~14 Hz while dragging/pinching/scrolling
    if (!force && now - lastHudPushRef.current < 72) return;
    lastHudPushRef.current = now;
    setInclinationDeg(inclinationDegFromPitch(cameraRef.current.pitch));
    setCameraDistance(cameraRef.current.distance);
  }, []);

  const applyPreset = useCallback((presetId: string) => {
    const preset = resolvePreset(presetId);
    setActivePresetId(preset.id);
    setObjectType(preset.objectType);
    if (preset.objectType === 1) {
      setPulsarMass(preset.mass);
      setPulsarFreqHz(preset.pulsarFreqHz ?? PULSAR_DEFAULT_FREQ_HZ);
      setPulsarSimMsPerSec(preset.pulsarSimMsPerSec ?? DEFAULT_SIM_MS_PER_SEC);
    } else {
      setBhMass(preset.mass);
      setBhSpin(preset.spin);
    }
    setDiskBrightness(
      preset.showDisk ? preset.diskBrightness : Math.max(preset.diskBrightness, 0.95),
    );
    setShowDisk(preset.showDisk);
    setShowJets(preset.showJets);
    setBgMode(preset.bgMode);
    cameraRef.current = { ...preset.camera };
    dirtyRef.current = true;
    setInclinationDeg(inclinationDegFromPitch(preset.camera.pitch));
    setCameraDistance(preset.camera.distance);
  }, []);

  const switchObjectType = useCallback(
    (nextType: CompactObjectType) => {
      setObjectType(nextType);
      setActivePresetId(null);
      if (nextType === 1 && !showJets && !showDisk) {
        setShowJets(true);
      }
    },
    [showJets, showDisk],
  );

  const handlePulsarFreqChange = useCallback((nextFreq: number) => {
    const clampedFreq = Math.max(PULSAR_MIN_FREQ_HZ, Math.min(PULSAR_MAX_FREQ_HZ, nextFreq));
    const nextMax = getMaxObservableSimMsPerSec(clampedFreq);
    setPulsarFreqHz(clampedFreq);
    setPulsarSimMsPerSec((prev) => Math.min(prev, nextMax));
    setActivePresetId(null);
  }, []);

  // Sync if parent updates initialPreset while mounted
  const prevPresetPropRef = useRef<string | null>(initialPreset);
  useEffect(() => {
    if (initialPreset && initialPreset !== prevPresetPropRef.current) {
      prevPresetPropRef.current = initialPreset;
      applyPreset(initialPreset);
    }
  }, [initialPreset, applyPreset]);

  const handleResetView = useCallback(() => {
    const target = resolvePreset(activePresetId).camera;
    cameraRef.current = { ...target };
    dirtyRef.current = true;
    setInclinationDeg(inclinationDegFromPitch(target.pitch));
    setCameraDistance(target.distance);
  }, [activePresetId]);

  const handleDistanceSlider = useCallback((value: number) => {
    const nextDist = clampDistance(value);
    cameraRef.current.distance = nextDist;
    dirtyRef.current = true;
    setCameraDistance(nextDist);
    setActivePresetId(null);
  }, []);

  const setCameraPitchDeg = useCallback((degFromEquator: number) => {
    const incRad = (Math.max(2, Math.min(90, degFromEquator)) * Math.PI) / 180;
    const pitch = clampPitch(Math.PI / 2 - incRad);
    cameraRef.current.pitch = pitch;
    dirtyRef.current = true;
    setInclinationDeg(inclinationDegFromPitch(pitch));
  }, []);

  const handleToggleMath = useCallback(() => {
    setIsMathOpen((prev) => {
      const next = !prev;
      if (next && typeof window !== 'undefined' && window.innerWidth < 1024) {
        setIsControlsExpanded(false);
      }
      return next;
    });
  }, []);

  const handleToggleControls = useCallback(() => {
    setIsControlsExpanded((prev) => {
      const next = !prev;
      if (next && typeof window !== 'undefined' && window.innerWidth < 1024) {
        setIsMathOpen(false);
      }
      return next;
    });
  }, []);

  // Keep WebGL2 shader compiled ONCE on mount with ResizeObserver, adaptive scaling & cleanup
  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;

    const gl = canvas.getContext('webgl2', {
      antialias: false,
      alpha: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
    });

    if (!gl) {
      setWebglError('WebGL2 is required for real-time relativistic ray tracing.');
      return;
    }

    const compileShader = (type: number, source: string): WebGLShader | null => {
      const shader = gl.createShader(type);
      if (!shader) return null;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        console.error('Shader compile error:', gl.getShaderInfoLog(shader));
        gl.deleteShader(shader);
        return null;
      }
      return shader;
    };

    const vs = compileShader(gl.VERTEX_SHADER, vertexShaderSource);
    const fs = compileShader(gl.FRAGMENT_SHADER, fragmentShaderSource);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      setWebglError('Failed to compile relativistic ray-tracing shader.');
      return;
    }

    const program = gl.createProgram();
    if (!program) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      setWebglError('Failed to create WebGL2 shader program.');
      return;
    }

    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.error('Program link error:', gl.getProgramInfoLog(program));
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      setWebglError('Failed to link WebGL2 shader program.');
      return;
    }

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    const positionBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    );

    const posLoc = gl.getAttribLocation(program, 'a_position');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    gl.useProgram(program);

    const uniforms = {
      resolution: gl.getUniformLocation(program, 'u_resolution'),
      time: gl.getUniformLocation(program, 'u_time'),
      spin: gl.getUniformLocation(program, 'u_spin'),
      rHorizon: gl.getUniformLocation(program, 'u_rHorizon'),
      rIsco: gl.getUniformLocation(program, 'u_rIsco'),
      massScale: gl.getUniformLocation(program, 'u_massScale'),
      diskBrightness: gl.getUniformLocation(program, 'u_diskBrightness'),
      diskTemp: gl.getUniformLocation(program, 'u_diskTemp'),
      jetIntensity: gl.getUniformLocation(program, 'u_jetIntensity'),
      jetSpread: gl.getUniformLocation(program, 'u_jetSpread'),
      pulsarPhase: gl.getUniformLocation(program, 'u_pulsarPhase'),
      objectType: gl.getUniformLocation(program, 'u_objectType'),
      bgMode: gl.getUniformLocation(program, 'u_bgMode'),
      qualityTier: gl.getUniformLocation(program, 'u_qualityTier'),
      cameraPos: gl.getUniformLocation(program, 'u_cameraPos'),
      cameraTarget: gl.getUniformLocation(program, 'u_cameraTarget'),
    };

    let cssWidth = 1;
    let cssHeight = 1;
    let mobileTier = false;
    let renderScale = 1.0;
    let slowFrames = 0;
    let fastFrames = 0;

    const applyCanvasResolution = () => {
      const dprCap = mobileTier ? 1.0 : 1.5;
      const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
      const targetWidth = Math.max(1, Math.round(cssWidth * dpr * renderScale));
      const targetHeight = Math.max(1, Math.round(cssHeight * dpr * renderScale));
      if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
        canvas.width = targetWidth;
        canvas.height = targetHeight;
        gl.viewport(0, 0, targetWidth, targetHeight);
        dirtyRef.current = true;
      }
    };

    const resizeCanvas = () => {
      const rect = stage.getBoundingClientRect();
      cssWidth = Math.max(1, Math.round(rect.width));
      cssHeight = Math.max(1, Math.round(rect.height));
      mobileTier = detectMobileTier(cssWidth, cssHeight);
      const minScale = mobileTier ? 0.65 : 0.75;
      if (renderScale < minScale) {
        renderScale = minScale;
      }
      applyCanvasResolution();
    };

    resizeCanvas();
    const resizeObserver = new ResizeObserver(resizeCanvas);
    resizeObserver.observe(stage);

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const delta = event.deltaY * 0.015;
      cameraRef.current.distance = clampDistance(cameraRef.current.distance + delta);
      dirtyRef.current = true;
      syncCameraHud(false);
      if (wheelSyncTimerRef.current !== null) {
        window.clearTimeout(wheelSyncTimerRef.current);
      }
      wheelSyncTimerRef.current = window.setTimeout(() => {
        wheelSyncTimerRef.current = null;
        syncCameraHud(true);
      }, 110);
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });

    const onVisibilityChange = () => {
      if (!document.hidden) {
        lastTimestamp = performance.now();
        dirtyRef.current = true;
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    let frameId = 0;
    let lastTimestamp = performance.now();

    const render = (now: number) => {
      const rawDtMs = Math.max(0, now - lastTimestamp);
      const dt = Math.min(0.05, rawDtMs * 0.001);
      lastTimestamp = now;

      if (document.hidden) {
        frameId = requestAnimationFrame(render);
        return;
      }

      const playing = isPlayingRef.current;
      if (!playing && !dirtyRef.current) {
        frameId = requestAnimationFrame(render);
        return;
      }

      const p = renderParamsRef.current;

      if (playing) {
        simTimeRef.current += dt;
        pulsarPhaseRef.current =
          (pulsarPhaseRef.current + dt * p.pulsarVisualRevPerSec * Math.PI * 2) %
          (Math.PI * 2);
        // Dynamic frame-time scaling with hysteresis keeps mobile frame pacing smooth.
        if (rawDtMs > 0 && rawDtMs < 100) {
          const minScale = mobileTier ? 0.65 : 0.75;
          if (rawDtMs > 23) {
            slowFrames += 1;
            fastFrames = 0;
            if (slowFrames >= 14 && renderScale > minScale) {
              renderScale = Math.max(minScale, Math.round((renderScale - 0.1) * 100) / 100);
              slowFrames = 0;
              applyCanvasResolution();
            }
          } else if (rawDtMs < 12.5) {
            fastFrames += 1;
            slowFrames = 0;
            if (fastFrames >= 50 && renderScale < 1.0) {
              renderScale = Math.min(1.0, Math.round((renderScale + 0.1) * 100) / 100);
              fastFrames = 0;
              applyCanvasResolution();
            }
          } else {
            slowFrames = 0;
            fastFrames = 0;
          }
        }
      }

      dirtyRef.current = false;

      const cam = cameraRef.current;
      const cy = Math.cos(cam.yaw);
      const sy = Math.sin(cam.yaw);
      const cp = Math.cos(cam.pitch);
      const sp = Math.sin(cam.pitch);

      const camX = cam.distance * cp * sy;
      const camY = cam.distance * sp;
      const camZ = cam.distance * cp * cy;

      const massScale =
        p.objectType === 1
          ? 0.94 + 0.14 * ((p.mass - PULSAR_MIN_MASS) / (PULSAR_MAX_MASS - PULSAR_MIN_MASS))
          : 0.92 + 0.16 * (Math.max(0, Math.log10(Math.max(10, p.mass)) - 1) / 2);

      gl.uniform2f(uniforms.resolution, canvas.width, canvas.height);
      gl.uniform1f(uniforms.time, simTimeRef.current);
      gl.uniform1f(uniforms.spin, p.spin);
      gl.uniform1f(uniforms.rHorizon, p.rHorizon);
      gl.uniform1f(uniforms.rIsco, p.rIsco);
      gl.uniform1f(uniforms.massScale, massScale);
      gl.uniform1f(uniforms.diskBrightness, p.showDisk ? p.diskBrightness : 0.0);
      gl.uniform1f(uniforms.diskTemp, p.diskTemp);
      gl.uniform1f(uniforms.jetIntensity, p.showJets ? p.jetIntensity : 0.0);
      gl.uniform1f(uniforms.jetSpread, p.jetSpread);
      gl.uniform1f(uniforms.pulsarPhase, pulsarPhaseRef.current);
      gl.uniform1i(uniforms.objectType, p.objectType);
      gl.uniform1i(uniforms.bgMode, p.bgMode);
      gl.uniform1i(uniforms.qualityTier, mobileTier ? 0 : 1);
      gl.uniform3f(uniforms.cameraPos, camX, camY, camZ);
      gl.uniform3f(uniforms.cameraTarget, 0.0, 0.0, 0.0);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
      frameId = requestAnimationFrame(render);
    };

    frameId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      canvas.removeEventListener('wheel', onWheel);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (wheelSyncTimerRef.current !== null) {
        window.clearTimeout(wheelSyncTimerRef.current);
        wheelSyncTimerRef.current = null;
      }
      if (positionBuffer) gl.deleteBuffer(positionBuffer);
      if (vao) gl.deleteVertexArray(vao);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [syncCameraHud]);

  // PointerEvent 1-finger orbit & 2-finger pinch zoom
  const handlePointerDown = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      pinchDistRef.current = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    }
  }, []);

  const handlePointerMove = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      const prev = pointersRef.current.get(event.pointerId);
      if (!prev) return;
      const curr = { x: event.clientX, y: event.clientY };
      pointersRef.current.set(event.pointerId, curr);

      if (pointersRef.current.size === 1) {
        const dx = curr.x - prev.x;
        const dy = curr.y - prev.y;
        const sens = 0.0062;
        cameraRef.current.yaw -= dx * sens;
        cameraRef.current.pitch = clampPitch(cameraRef.current.pitch + dy * sens);
        dirtyRef.current = true;
        syncCameraHud(false);
      } else if (pointersRef.current.size >= 2) {
        const pts = Array.from(pointersRef.current.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        if (pinchDistRef.current !== null && pinchDistRef.current > 10) {
          const ratio = pinchDistRef.current / Math.max(10, dist);
          cameraRef.current.distance = clampDistance(cameraRef.current.distance * ratio);
          dirtyRef.current = true;
          syncCameraHud(false);
        }
        pinchDistRef.current = dist;
      }
    },
    [syncCameraHud],
  );

  const handlePointerEnd = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      pointersRef.current.delete(event.pointerId);
      if (pointersRef.current.size < 2) {
        pinchDistRef.current = null;
      }
      if (pointersRef.current.size === 0) {
        syncCameraHud(true);
      }
    },
    [syncCameraHud],
  );

  // Live-substituted MathReveal cards backed by exact Rust/WASM telemetry
  const mathCards: MathCardSpec[] = useMemo(() => {
    const primaryCard: MathCardSpec = isNeutronStar
      ? {
          id: 'ns-redshift',
          accent: 'purple',
          title: 'Neutron Star Redshift & Light-Bending',
          summary:
            'A magnetized millisecond pulsar packs a TOV-bounded stellar mass inside R_NS = 2.40 rₛ, bending light over the limb so both magnetic poles stay visible at once.',
          latex: String.raw`\begin{aligned}z_g &= \left(1 - \frac{r_s}{R_{\text{NS}}}\right)^{-1/2} - 1 = ${telemetry.nsSurfaceRedshift.toFixed(3)} \\ f_{\text{vis}} &= \frac{1}{2(1 - r_s/R_{\text{NS}})} = ${visibleSurfacePct.toFixed(1)}\%\end{aligned}`,
          liveRows: [
            { label: 'Schwarzschild radius rₛ', value: `${telemetry.rsKm.toFixed(2)} km` },
            {
              label: 'Crust radius R_NS (2.40 rₛ)',
              value: `${(telemetry.rsKm * NEUTRON_STAR_RADIUS_RS).toFixed(1)} km`,
            },
            {
              label: 'Surface redshift z_g',
              value: telemetry.nsSurfaceRedshift.toFixed(3),
              highlight: true,
            },
            {
              label: 'Lensed visible surface',
              value: `${visibleSurfacePct.toFixed(1)}% (vs. 50% flat)`,
              highlight: true,
            },
          ],
          note: 'This Beloborodov light-bending effect is how NASA’s NICER X-ray telescope measures real neutron-star radii.',
          actions: [
            { label: 'Compare Black Hole', onApply: () => applyPreset('eht') },
            { label: 'Quasar Jets', onApply: () => applyPreset('quasar') },
          ],
        }
      : {
          id: 'kerr-isco',
          accent: 'cyan',
          title: 'Event Horizon & BPT ISCO',
          summary:
            'Frame-dragging lets prograde orbits skim dramatically closer to a spinning Kerr black hole (Bardeen–Press–Teukolsky 1972) while pushing retrograde orbits outward.',
          latex: String.raw`\begin{aligned}\frac{r_+}{r_s} &= \frac{1 + \sqrt{1 - a_*^2}}{2} = ${telemetry.rHorizonRs.toFixed(3)} \\ r_{\text{ISCO}}^+ &= ${telemetry.rIscoProRs.toFixed(2)}\,r_s\end{aligned}`,
          liveRows: [
            { label: 'Schwarzschild rₛ (2GM/c²)', value: `${telemetry.rsKm.toFixed(0)} km` },
            { label: 'Outer horizon r₊', value: `${telemetry.rHorizonRs.toFixed(3)} rₛ` },
            {
              label: 'Prograde r_ISCO⁺',
              value: `${telemetry.rIscoProRs.toFixed(3)} rₛ`,
              highlight: true,
            },
            { label: 'Retrograde r_ISCO⁻', value: `${telemetry.rIscoRetroRs.toFixed(3)} rₛ` },
          ],
          note: `At a* = ${effectiveSpin.toFixed(2)}, the disk inner edge moves from 3.00 rₛ (Schwarzschild) down to ${telemetry.rIscoProRs.toFixed(2)} rₛ.`,
          actions: [
            {
              label: 'Set Max Spin',
              onApply: () => {
                setBhSpin(0.99);
                setActivePresetId(null);
              },
            },
            {
              label: 'Schwarzschild (a*=0)',
              onApply: () => {
                setBhSpin(0.0);
                setActivePresetId(null);
              },
            },
            { label: 'Compare Pulsar', onApply: () => applyPreset('pulsar') },
          ],
        };

    const middleCard: MathCardSpec = isNeutronStar
      ? {
          id: 'msp-slowmo',
          accent: 'amber',
          title: 'Millisecond Spin & Relativistic Time Slowdown',
          summary:
            'Real millisecond pulsars spin at 100–716 Hz (several revolutions per 60 FPS frame). Playback is deliberately slowed and capped below 2.20 pulses/s so every sweep stays observable and flash-safe.',
          latex: String.raw`\begin{aligned}S &= \frac{1000\,\text{ms}}{\tau_{\text{sim}}} = ${slowMo.slowMoFactor.toLocaleString()}\times \\ f_{\text{pulse,vis}} &= \frac{2 f_{\text{spin}}}{S} = ${slowMo.visualPulsesPerSec.toFixed(2)}\,\text{Hz} \le 2.20\,\text{Hz}\end{aligned}`,
          liveRows: [
            { label: 'Real spin frequency f_spin', value: `${slowMo.freqHz} Hz` },
            { label: 'Rotation period P = 1/f', value: `${slowMo.periodMs.toFixed(2)} ms` },
            { label: 'Induced Kerr spin a*', value: effectiveSpin.toFixed(3) },
            {
              label: 'Slow-motion factor S',
              value: `${slowMo.slowMoFactor.toLocaleString()}× slower`,
              highlight: true,
            },
            {
              label: 'On-screen pulse cadence',
              value: `${slowMo.visualPulsesPerSec.toFixed(2)} pulses/s`,
            },
          ],
          note: `At 1× real time, a ${slowMo.freqHz} Hz pulsar completes ${(slowMo.freqHz / 60).toFixed(1)} full rotations every 60 Hz frame and blurs into a steady cone.`,
          actions: [
            {
              label: 'Fastest MSP (716 Hz)',
              onApply: () => handlePulsarFreqChange(716),
            },
            {
              label: 'Canonical 300 Hz (500×)',
              onApply: () => {
                setPulsarFreqHz(300);
                setPulsarSimMsPerSec(2.0);
                setActivePresetId('pulsar');
              },
            },
            {
              label: 'Ultra Slow-Mo (2,000×)',
              onApply: () => {
                setPulsarSimMsPerSec(0.5);
                setActivePresetId(null);
              },
            },
          ],
        }
      : {
          id: 'photon-sphere',
          accent: 'amber',
          title: 'Photon Sphere & Critical Shadow',
          summary:
            'Unstable circular null orbits trap light near r_ph±, splitting the Kerr shadow edge into asymmetric prograde (b_crit⁺) and retrograde (b_crit⁻) impact parameters.',
          latex: String.raw`r_{\text{ph}}^{\pm} = r_s\!\left[1 + \cos\!\left(\tfrac{2}{3}\arccos(\mp a_*)\right)\right]`,
          liveRows: [
            { label: 'Prograde r_ph⁺', value: `${telemetry.rPhProRs.toFixed(3)} rₛ` },
            { label: 'Retrograde r_ph⁻', value: `${telemetry.rPhRetroRs.toFixed(3)} rₛ` },
            {
              label: 'Critical b_crit⁺',
              value: `${telemetry.bCritProRs.toFixed(3)} rₛ`,
              highlight: true,
            },
            { label: 'Critical b_crit⁻', value: `${telemetry.bCritRetroRs.toFixed(3)} rₛ` },
            {
              label: 'Shadow asymmetry Δb',
              value: `${(telemetry.bCritRetroRs - telemetry.bCritProRs).toFixed(3)} rₛ`,
            },
          ],
          note: 'Enable Photon Paths to inspect the exact Boyer–Lindquist RK4 equatorial ray bundle and watch the prograde ring hug the horizon.',
          actions: [
            {
              label: showPaths ? 'Hide Photon Paths' : 'Show Photon Paths',
              onApply: () => setShowPaths((v) => !v),
            },
            { label: 'Einstein Ring', onApply: () => applyPreset('einstein-ring') },
          ],
        };

    const dopplerCard: MathCardSpec = {
      id: 'doppler-beaming',
      accent: 'emerald',
      title: 'Relativistic Doppler Beaming (I ∝ g⁴)',
      summary:
        'By Liouville’s theorem (I_ν / ν³ = const), plasma approaching at inclination i is blueshifted and boosted by the fourth power of the total redshift factor g.',
      latex: String.raw`\frac{I_{\text{obs}}}{I_{\text{emit}}} = g^4 = \left(\delta_{\text{app}} \cdot g_{\text{grav}}\right)^4 = ${telemetry.beamingBoostG4.toFixed(2)}\times`,
      liveRows: [
        { label: 'Inclination i (0°=polar, 90°=edge)', value: `${inclinationDeg.toFixed(1)}°` },
        { label: 'Inner orbital speed β = v/c', value: `${telemetry.betaInner.toFixed(3)} c` },
        { label: 'Lorentz factor γ', value: telemetry.gammaInner.toFixed(3) },
        { label: 'Approaching shift δ_app', value: `${telemetry.dopplerApproaching.toFixed(3)}×` },
        { label: 'Receding shift δ_rec', value: `${telemetry.dopplerReceding.toFixed(3)}×` },
        { label: 'Gravitational shift g_grav', value: `${telemetry.gravRedshift.toFixed(3)}×` },
        {
          label: 'Peak beaming boost g⁴',
          value: `${telemetry.beamingBoostG4.toFixed(2)}×`,
          highlight: true,
        },
      ],
      note: 'Drag toward edge-on (i → 90°) to maximize beaming asymmetry; drag face-on (i → 0°) to equalize both sides of the disk.',
      actions: [
        { label: 'Set Edge-On (88°)', onApply: () => setCameraPitchDeg(88) },
        { label: 'Set Face-On (8°)', onApply: () => setCameraPitchDeg(8) },
        { label: 'EHT / Gargantua', onApply: () => applyPreset('eht') },
      ],
    };

    return [primaryCard, middleCard, dopplerCard];
  }, [
    applyPreset,
    effectiveSpin,
    handlePulsarFreqChange,
    inclinationDeg,
    isNeutronStar,
    setCameraPitchDeg,
    showPaths,
    slowMo,
    telemetry,
    visibleSurfacePct,
  ]);

  return (
    <div className="relative flex w-full h-full overflow-hidden bg-black">
      {/* Flex-column stage guarantees controls and header never cover the centered compact object */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {/* Static Top HUD Header */}
        <header className="z-20 flex shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-neutral-950/92 pt-[max(0.45rem,env(safe-area-inset-top))] pb-2 pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] sm:px-4 sm:py-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="min-h-11 min-w-11 px-2.5 sm:px-3.5 flex items-center justify-center gap-1.5 rounded-xl bg-white/[0.05] hover:bg-white/12 border border-white/12 text-neutral-200 hover:text-white text-xs sm:text-sm font-medium transition-colors cursor-pointer shrink-0"
              aria-label="Back to Lab"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">Lab</span>
            </button>

            <h1 className="hidden md:inline text-sm font-bold tracking-tight text-white whitespace-nowrap">
              {isNeutronStar ? 'Millisecond Pulsar Lab' : 'Kerr Lab'}
            </h1>

            <div className="hidden min-[360px]:flex items-center gap-1.5 px-2.5 min-h-9 rounded-xl bg-black/50 border border-white/10 text-[10px] sm:text-[11px] font-mono text-neutral-200 tabular-nums overflow-hidden whitespace-nowrap">
              {isNeutronStar ? (
                <>
                  <span>
                    <span className="text-neutral-400"></span>
                    {slowMo.freqHz}Hz
                  </span>
                  <span className="text-white/20">·</span>
                  <span className="text-purple-300 font-semibold">
                    {slowMo.slowMoFactor.toLocaleString()}× Slow
                  </span>
                  <span className="hidden sm:inline text-white/20">·</span>
                  <span className="hidden sm:inline">
                    <span className="text-neutral-400">R_NS</span>{' '}
                    {NEUTRON_STAR_RADIUS_RS.toFixed(2)}rₛ
                  </span>
                  <span className="hidden lg:inline text-white/20">·</span>
                  <span className="hidden lg:inline">
                    <span className="text-neutral-400">z_g</span>{' '}
                    {telemetry.nsSurfaceRedshift.toFixed(2)}
                  </span>
                </>
              ) : (
                <>
                  <span>
                    <span className="text-neutral-400">a*</span> {effectiveSpin.toFixed(2)}
                  </span>
                  <span className="text-white/20">·</span>
                  <span>
                    <span className="text-neutral-400">i</span> {inclinationDeg.toFixed(0)}°
                  </span>
                  <span className="hidden sm:inline text-white/20">·</span>
                  <span className="hidden sm:inline">
                    <span className="text-neutral-400">ISCO</span>{' '}
                    {telemetry.rIscoProRs.toFixed(2)}rₛ
                  </span>
                  <span className="hidden lg:inline text-white/20">·</span>
                  <span className="hidden lg:inline">
                    <span className="text-neutral-400">g⁴</span>{' '}
                    {telemetry.beamingBoostG4.toFixed(2)}×
                  </span>
                </>
              )}
            </div>

            {!isPlaying && (
              <span className="hidden sm:inline-flex items-center px-2 min-h-7 rounded-lg bg-emerald-950/70 border border-emerald-400/40 text-[10px] font-semibold uppercase tracking-wider text-emerald-200 shrink-0">
                Paused
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsPlaying((v) => !v)}
              aria-label={isPlaying ? 'Pause simulation' : 'Play simulation'}
              className={`min-w-11 min-h-11 px-2.5 flex items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                isPlaying
                  ? 'bg-white/[0.05] hover:bg-white/12 border-white/12 text-neutral-200 hover:text-white'
                  : 'bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400/50 text-emerald-200'
              }`}
            >
              {isPlaying ? (
                <Pause className="w-4 h-4" aria-hidden="true" />
              ) : (
                <>
                  <Play className="w-4 h-4" aria-hidden="true" />
                  <span className="hidden sm:inline">Play</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleResetView}
              aria-label="Reset camera view"
              className="min-w-11 min-h-11 flex items-center justify-center rounded-xl bg-white/[0.05] hover:bg-white/12 border border-white/12 text-neutral-200 hover:text-white transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setShowPaths((v) => !v)}
              aria-pressed={showPaths}
              aria-label={showPaths ? 'Hide photon paths' : 'Show photon paths'}
              className={`min-h-11 min-w-11 px-2.5 sm:px-3 flex items-center justify-center gap-1.5 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                showPaths
                  ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                  : 'bg-white/[0.05] hover:bg-white/12 border-white/12 text-neutral-200 hover:text-white'
              }`}
            >
              <Route className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">Paths</span>
            </button>

            <button
              type="button"
              onClick={handleToggleMath}
              aria-pressed={isMathOpen}
              aria-label={isMathOpen ? 'Hide math panel' : 'Reveal math panel'}
              className={`min-h-11 min-w-11 px-2.5 sm:px-3.5 flex items-center justify-center gap-1.5 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                isMathOpen
                  ? 'bg-cyan-500/25 border-cyan-400/70 text-cyan-100'
                  : 'bg-cyan-950/55 hover:bg-cyan-900/55 border-cyan-500/40 text-cyan-200'
              }`}
            >
              <Sigma className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">{isMathOpen ? 'Hide Math' : 'Reveal Math'}</span>
            </button>
          </div>
        </header>

        {/* Dedicated Unobstructed WebGL2 Canvas Stage */}
        <div
          ref={stageRef}
          className="relative min-h-0 w-full flex-1 overflow-hidden bg-black"
        >
          <div
            className="w-full h-full touch-none cursor-grab active:cursor-grabbing select-none"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerEnd}
            onPointerCancel={handlePointerEnd}
          >
            <canvas
              ref={canvasRef}
              className="w-full h-full block"
              aria-label="Interactive relativistic Kerr black hole and pulsar gravitational lensing canvas"
            />
          </div>

          {webglError && (
            <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/90 p-6 text-center">
              <div className="max-w-sm rounded-2xl border border-rose-500/40 bg-rose-950/30 p-5 text-sm text-rose-200">
                {webglError}
              </div>
            </div>
          )}

          {/* Toggleable Equatorial RK4 Geodesic Overlay */}
          {showPaths && (
            <GeodesicOverlay
              rays={equatorialRays}
              spin={effectiveSpin}
              isNeutronStar={isNeutronStar}
              telemetry={telemetry}
              isPlaying={isPlaying}
              onClose={() => setShowPaths(false)}
            />
          )}

          {/* Unmistakable On-Stage Slow-Motion Clock Readout (Pulsar Mode) */}
          {isNeutronStar && (
            <aside
              aria-label="Millisecond pulsar slow-motion time scale"
              className={`absolute top-2.5 right-2.5 sm:top-3 sm:right-3 z-10 pointer-events-none max-w-[calc(100vw-1.25rem)] rounded-2xl bg-purple-950/82 border border-purple-400/45 px-2.5 py-2 sm:px-3.5 sm:py-2.5 backdrop-blur-md shadow-[0_10px_30px_rgba(0,0,0,0.65)] space-y-1 ${
                showPaths ? 'hidden sm:block' : ''
              }`}
            >
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    isPlaying
                      ? 'bg-purple-300 shadow-[0_0_8px_rgba(216,180,254,0.9)] motion-safe:animate-pulse'
                      : 'bg-neutral-400'
                  }`}
                  aria-hidden="true"
                />
                <span className="text-[11px] sm:text-xs font-bold font-mono tracking-wide text-purple-100 whitespace-nowrap">
                  TIME SLOWED {slowMo.slowMoFactor.toLocaleString()}×
                </span>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-black/50 border border-purple-400/30 text-purple-200 tabular-nums whitespace-nowrap">
                  1 s = {slowMo.effectiveSimMsPerSec.toFixed(2)} ms
                </span>
              </div>

              <div className="text-[10px] sm:text-[11px] font-mono text-neutral-200 tabular-nums">
                Real {slowMo.freqHz} Hz (P = {slowMo.periodMs.toFixed(2)} ms) →{' '}
                <span className="text-cyan-200 font-semibold">
                  {slowMo.visualPulsesPerSec.toFixed(2)} pulses/s
                </span>{' '}
                shown
              </div>

              {slowMo.isAtSpeedCap ? (
                <div className="text-[10px] font-medium text-amber-300">
                  Max observable speed cap (real {slowMo.freqHz} Hz blurs at 1×)
                </div>
              ) : (
                <div className="text-[10px] text-purple-200/80">
                  Slowed so individual millisecond beam sweeps are observable
                </div>
              )}
            </aside>
          )}
        </div>

        {/* Non-Obscuring Static Bottom Control Dock */}
        <footer className="z-20 shrink-0 border-t border-white/10 bg-neutral-950/94 backdrop-blur-xl pb-[max(0.5rem,env(safe-area-inset-bottom))] pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] pt-1.5 sm:px-3.5 sm:pt-2">
          {/* Top Dock Strip (always visible) */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <button
                type="button"
                onClick={handleToggleControls}
                aria-expanded={isControlsExpanded}
                className="min-h-11 px-2.5 sm:px-3 flex items-center gap-1.5 rounded-xl bg-white/[0.08] hover:bg-white/15 border border-white/12 text-xs font-semibold text-white shrink-0 cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-cyan-300" aria-hidden="true" />
                <span>Tune</span>
                {isControlsExpanded ? (
                  <ChevronDown className="w-3.5 h-3.5 text-neutral-400" aria-hidden="true" />
                ) : (
                  <ChevronUp className="w-3.5 h-3.5 text-neutral-400" aria-hidden="true" />
                )}
              </button>

              <div className="flex items-center gap-1 shrink-0" role="group" aria-label="Discovery presets">
                {PRESETS.map((preset) => {
                  const active = activePresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyPreset(preset.id)}
                      className={`min-h-11 px-2 sm:px-2.5 rounded-xl border text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                        active
                          ? 'bg-cyan-500/20 border-cyan-400/55 text-cyan-100'
                          : 'bg-white/[0.04] hover:bg-white/10 border-white/10 text-neutral-300'
                      }`}
                    >
                      <span className="sm:hidden">{preset.shortLabel}</span>
                      <span className="hidden sm:inline">{preset.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Desktop inline mode, toggles & sky pills (keeps desktop dock to 2 slim rows) */}
            {isControlsExpanded && (
              <div className="hidden lg:flex items-center gap-2 shrink-0">
                <div className="flex rounded-xl bg-black/55 p-0.5 border border-white/10">
                  <button
                    type="button"
                    onClick={() => switchObjectType(0)}
                    className={`min-h-9 px-2.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                      objectType === 0
                        ? 'bg-cyan-500/25 text-cyan-100 border border-cyan-400/40'
                        : 'text-neutral-400 hover:text-white border border-transparent'
                    }`}
                  >
                    Black Hole
                  </button>
                  <button
                    type="button"
                    onClick={() => switchObjectType(1)}
                    className={`min-h-9 px-2.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                      objectType === 1
                        ? 'bg-purple-500/25 text-purple-100 border border-purple-400/40'
                        : 'text-neutral-400 hover:text-white border border-transparent'
                    }`}
                  >
                    Pulsar
                  </button>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setShowDisk((v) => !v)}
                    aria-pressed={showDisk}
                    className={`min-h-9 px-2.5 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                      showDisk
                        ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                        : 'bg-white/[0.03] border-white/10 text-neutral-400 hover:text-white'
                    }`}
                  >
                    Disk
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowJets((v) => !v)}
                    aria-pressed={showJets}
                    className={`min-h-9 px-2.5 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                      showJets
                        ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                        : 'bg-white/[0.03] border-white/10 text-neutral-400 hover:text-white'
                    }`}
                  >
                    Jets
                  </button>
                </div>

                <div className="flex rounded-xl bg-black/55 p-0.5 border border-white/10" role="group" aria-label="Background sky map">
                  {SKY_MODES.map((sky) => (
                    <button
                      key={sky.id}
                      type="button"
                      title={sky.label}
                      aria-pressed={bgMode === sky.id}
                      onClick={() => setBgMode(sky.id)}
                      className={`min-h-9 px-2 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                        bgMode === sky.id
                          ? 'bg-white/15 text-white border border-white/20'
                          : 'text-neutral-400 hover:text-white border border-transparent'
                      }`}
                    >
                      {sky.shortLabel}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Expanded Parameter Panel */}
          {isControlsExpanded && (
            <div className="mt-2 border-t border-white/10 pt-2 max-h-[38dvh] overflow-y-auto space-y-2 lg:overflow-visible">
              {/* Mobile/tablet object toggles & sky pills (no blocking native select) */}
              <div className="space-y-1.5 lg:hidden">
                <div className="flex items-center gap-1.5">
                  <div className="grid grid-cols-2 flex-1 rounded-xl bg-black/55 p-0.5 border border-white/10">
                    <button
                      type="button"
                      onClick={() => switchObjectType(0)}
                      className={`min-h-10 px-2 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                        objectType === 0
                          ? 'bg-cyan-500/25 text-cyan-100 border border-cyan-400/40'
                          : 'text-neutral-400 hover:text-white border border-transparent'
                      }`}
                    >
                      Black Hole
                    </button>
                    <button
                      type="button"
                      onClick={() => switchObjectType(1)}
                      className={`min-h-10 px-2 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                        objectType === 1
                          ? 'bg-purple-500/25 text-purple-100 border border-purple-400/40'
                          : 'text-neutral-400 hover:text-white border border-transparent'
                      }`}
                    >
                      Pulsar
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowDisk((v) => !v)}
                    aria-pressed={showDisk}
                    className={`min-h-11 px-3 rounded-xl border text-[11px] font-medium transition-colors cursor-pointer shrink-0 ${
                      showDisk
                        ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                        : 'bg-white/[0.03] border-white/10 text-neutral-400 hover:text-white'
                    }`}
                  >
                    Disk
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowJets((v) => !v)}
                    aria-pressed={showJets}
                    className={`min-h-11 px-3 rounded-xl border text-[11px] font-medium transition-colors cursor-pointer shrink-0 ${
                      showJets
                        ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                        : 'bg-white/[0.03] border-white/10 text-neutral-400 hover:text-white'
                    }`}
                  >
                    Jets
                  </button>
                </div>

                <div className="grid grid-cols-4 gap-1 rounded-xl bg-black/55 p-0.5 border border-white/10" role="group" aria-label="Background sky map">
                  {SKY_MODES.map((sky) => (
                    <button
                      key={sky.id}
                      type="button"
                      title={sky.label}
                      aria-pressed={bgMode === sky.id}
                      onClick={() => setBgMode(sky.id)}
                      className={`min-h-10 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                        bgMode === sky.id
                          ? 'bg-white/15 text-white border border-white/20'
                          : 'text-neutral-400 hover:text-white border border-transparent'
                      }`}
                    >
                      {sky.shortLabel}
                    </button>
                  ))}
                </div>
              </div>

              {/* 4 Unified Sliders (2×2 compact grid on mobile, 1×4 row on desktop) */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-x-3 gap-y-1.5 lg:gap-x-4">
                {isNeutronStar ? (
                  <>
                    <div className="min-w-0">
                      <div className="flex items-center justify-between gap-1 text-[11px]">
                        <label htmlFor="pulsar-mass-slider" className="text-neutral-300 font-medium truncate">
                          Mass (TOV)
                        </label>
                        <span className="font-mono text-cyan-300 tabular-nums whitespace-nowrap">
                          {pulsarMass.toFixed(2)} M☉
                          <span className="hidden sm:inline"> · {telemetry.rsKm.toFixed(1)} km</span>
                        </span>
                      </div>
                      <input
                        id="pulsar-mass-slider"
                        type="range"
                        min={PULSAR_MIN_MASS}
                        max={PULSAR_MAX_MASS}
                        step={0.05}
                        value={pulsarMass}
                        aria-valuetext={`${pulsarMass.toFixed(2)} solar masses`}
                        onChange={(e) => {
                          setPulsarMass(Number(e.target.value));
                          setActivePresetId(null);
                        }}
                        className="entangle-slider"
                      />
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center justify-between gap-1 text-[11px]">
                        <label htmlFor="pulsar-freq-slider" className="text-neutral-300 font-medium truncate">
                          Spin Rate
                        </label>
                        <span className="font-mono text-purple-300 tabular-nums whitespace-nowrap">
                          {pulsarFreqHz} Hz
                          <span className="hidden sm:inline"> · {slowMo.periodMs.toFixed(1)} ms</span>
                        </span>
                      </div>
                      <input
                        id="pulsar-freq-slider"
                        type="range"
                        min={PULSAR_MIN_FREQ_HZ}
                        max={PULSAR_MAX_FREQ_HZ}
                        step={2}
                        value={pulsarFreqHz}
                        aria-valuetext={`${pulsarFreqHz} hertz, period ${slowMo.periodMs.toFixed(2)} milliseconds`}
                        onChange={(e) => handlePulsarFreqChange(Number(e.target.value))}
                        className="entangle-slider entangle-slider-purple"
                      />
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center justify-between gap-1 text-[11px]">
                        <label htmlFor="pulsar-slowmo-slider" className="text-neutral-300 font-medium truncate">
                          Slow-Mo Speed
                        </label>
                        <span className="inline-flex items-center gap-1 font-mono text-amber-300 tabular-nums whitespace-nowrap">
                          {slowMo.slowMoFactor.toLocaleString()}× slower
                          {slowMo.isAtSpeedCap && (
                            <span className="px-1 rounded bg-amber-500/20 border border-amber-400/40 text-[9px] font-bold text-amber-200">
                              MAX
                            </span>
                          )}
                        </span>
                      </div>
                      <input
                        id="pulsar-slowmo-slider"
                        type="range"
                        min={MIN_SIM_MS_PER_SEC}
                        max={slowMo.maxSimMsPerSec}
                        step={SIM_MS_STEP}
                        value={slowMo.effectiveSimMsPerSec}
                        aria-valuetext={`${slowMo.slowMoFactor} times slower than real time, ${slowMo.visualPulsesPerSec.toFixed(2)} pulses per second`}
                        onChange={(e) => {
                          setPulsarSimMsPerSec(Number(e.target.value));
                          setActivePresetId(null);
                        }}
                        className="entangle-slider entangle-slider-amber"
                      />
                    </div>
                  </>
                ) : (
                  <>
                    <div className="min-w-0">
                      <div className="flex items-center justify-between gap-1 text-[11px]">
                        <label htmlFor="kerr-mass-slider" className="text-neutral-300 font-medium truncate">
                          Mass
                        </label>
                        <span className="font-mono text-cyan-300 tabular-nums whitespace-nowrap">
                          {bhMass.toFixed(0)} M☉
                          <span className="hidden sm:inline"> · {telemetry.rsKm.toFixed(0)} km</span>
                        </span>
                      </div>
                      <input
                        id="kerr-mass-slider"
                        type="range"
                        min={10}
                        max={1000}
                        step={1}
                        value={bhMass}
                        onChange={(e) => {
                          setBhMass(Number(e.target.value));
                          setActivePresetId(null);
                        }}
                        className="entangle-slider"
                      />
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center justify-between gap-1 text-[11px]">
                        <label htmlFor="kerr-spin-slider" className="text-neutral-300 font-medium truncate">
                          Spin (a*)
                        </label>
                        <span className="font-mono text-purple-300 tabular-nums whitespace-nowrap">
                          {bhSpin.toFixed(2)}
                        </span>
                      </div>
                      <input
                        id="kerr-spin-slider"
                        type="range"
                        min={0}
                        max={0.99}
                        step={0.01}
                        value={bhSpin}
                        onChange={(e) => {
                          setBhSpin(Number(e.target.value));
                          setActivePresetId(null);
                        }}
                        className="entangle-slider entangle-slider-purple"
                      />
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center justify-between gap-1 text-[11px]">
                        <label htmlFor="kerr-disk-slider" className="text-neutral-300 font-medium truncate">
                          Disk Glow
                        </label>
                        <span className="font-mono text-amber-300 tabular-nums whitespace-nowrap">
                          {diskBrightness.toFixed(2)}
                        </span>
                      </div>
                      <input
                        id="kerr-disk-slider"
                        type="range"
                        min={0}
                        max={2.5}
                        step={0.05}
                        value={diskBrightness}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setDiskBrightness(v);
                          if (v > 0.01 && !showDisk) setShowDisk(true);
                        }}
                        className="entangle-slider entangle-slider-amber"
                      />
                    </div>
                  </>
                )}

                <div className="min-w-0">
                  <div className="flex items-center justify-between gap-1 text-[11px]">
                    <label htmlFor="kerr-distance-slider" className="text-neutral-300 font-medium truncate">
                      Distance
                    </label>
                    <span className="font-mono text-emerald-300 tabular-nums whitespace-nowrap">
                      {cameraDistance.toFixed(1)} rₛ
                    </span>
                  </div>
                  <input
                    id="kerr-distance-slider"
                    type="range"
                    min={MIN_CAMERA_DIST}
                    max={MAX_CAMERA_DIST}
                    step={0.5}
                    value={cameraDistance}
                    onChange={(e) => handleDistanceSlider(Number(e.target.value))}
                    className="entangle-slider entangle-slider-emerald"
                  />
                </div>
              </div>
            </div>
          )}
        </footer>
      </div>

      {/* Non-Blocking Live Equation Split-Stage Panel */}
      <MathReveal
        isOpen={isMathOpen}
        onClose={() => setIsMathOpen(false)}
        title={isNeutronStar ? 'Millisecond Pulsar Physics' : 'Kerr Black Hole Physics'}
        subtitle="Exact Rust/WASM telemetry substituted live into equations"
        cards={mathCards}
      />
    </div>
  );
};

export default GravitationalLensing;
