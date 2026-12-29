import initWasm, {
  BellChshSim,
  QuantumWaveSim,
  compute_bell_telemetry,
  compute_kerr_telemetry,
  compute_sr_telemetry,
  compute_twin_mission_state,
  kerr_ergosphere_rs,
  quantum_visibility,
  quantum_wkb_transmission,
  trace_equatorial_rays,
  type InitOutput,
} from '../../core-engine/pkg/core_engine.js';
import type {
  BellEmpiricalStats,
  BellTelemetryData,
  EquatorialRay,
  KerrTelemetryData,
  RayOutcome,
  SrTelemetryData,
  TwinMissionState,
} from '../types/experiments';

/** Canonical neutron star radius in Schwarzschild radii (R_NS = 2.40 r_s). */
export const NEUTRON_STAR_RADIUS_RS = 2.4;

let wasmPromise: Promise<InitOutput> | null = null;
let wasmExports: InitOutput | null = null;

/** Initialize the Rust/WASM physics kernel once and cache its linear memory handle. */
export function ensureWasm(): Promise<InitOutput> {
  if (!wasmPromise) {
    wasmPromise = initWasm().then((exports) => {
      wasmExports = exports;
      return exports;
    });
  }
  return wasmPromise;
}

/** Return the initialized WASM memory (throws if called before `ensureWasm()` resolves). */
export function getWasmMemory(): WebAssembly.Memory {
  if (!wasmExports) {
    throw new Error('WASM physics engine not initialized yet. Call ensureWasm() first.');
  }
  return wasmExports.memory;
}

/** Exact analytical fallback used only on the very first paint before WASM finishes resolving. */
export function fallbackKerrTelemetry(
  massSolar: number,
  spin: number,
  inclinationDeg: number,
): KerrTelemetryData {
  const m = Math.max(1, massSolar);
  const a = Math.min(0.998, Math.abs(spin));
  const rsKm = m * 2.95325008;
  const rPlus = 0.5 * (1 + Math.sqrt(Math.max(0, 1 - a * a)));
  const z1 = 1 + Math.cbrt(Math.max(0, 1 - a * a)) * (Math.cbrt(1 + a) + Math.cbrt(1 - a));
  const z2 = Math.sqrt(3 * a * a + z1 * z1);
  const root = Math.sqrt(Math.max(0, (3 - z1) * (3 + z1 + 2 * z2)));
  const rIscoPro = 0.5 * (3 + z2 - root);
  const rIscoRetro = 0.5 * (3 + z2 + root);
  const rPhPro = 1 + Math.cos((2 / 3) * Math.acos(-a));
  const rPhRetro = 1 + Math.cos((2 / 3) * Math.acos(a));
  const incRad = (Math.min(90, Math.max(0, inclinationDeg)) * Math.PI) / 180;
  const rRg = 2 * rIscoPro;
  const r2 = rRg * rRg;
  const delta = Math.max(1e-4, r2 - 2 * rRg + a * a);
  const bigA = Math.max(1e-4, (r2 + a * a) ** 2 - a * a * delta);
  const zamoLapse = Math.sqrt(Math.max(0.01, (delta * r2) / bigA));
  const omega = 1 / (rRg ** 1.5 + a);
  const omegaZamo = (2 * a * rRg) / bigA;
  const varpi = Math.sqrt(bigA) / rRg;
  const beta = Math.min(0.92, Math.max(0, ((omega - omegaZamo) * varpi) / zamoLapse));
  const gamma = 1 / Math.sqrt(Math.max(1e-4, 1 - beta * beta));
  const dopplerApp = 1 / (gamma * Math.max(1e-4, 1 - beta * Math.sin(incRad)));
  const dopplerRec = 1 / (gamma * (1 + beta * Math.sin(incRad)));
  const grav = zamoLapse;
  const bBase = 1.5 * Math.sqrt(3);
  return {
    rsKm,
    rHorizonRs: rPlus,
    rIscoProRs: rIscoPro,
    rIscoRetroRs: rIscoRetro,
    rPhProRs: rPhPro,
    rPhRetroRs: rPhRetro,
    bCritProRs: Math.max(1.0, bBase - a * 1.45),
    bCritRetroRs: bBase + a * 0.85,
    betaInner: beta,
    gammaInner: gamma,
    dopplerApproaching: dopplerApp,
    dopplerReceding: dopplerRec,
    gravRedshift: grav,
    beamingBoostG4: (dopplerApp * grav) ** 4,
    nsSurfaceRedshift: 1 / Math.sqrt(1 - 1 / NEUTRON_STAR_RADIUS_RS) - 1,
  };
}

/** Query exact Kerr/BPT telemetry directly from the Rust/WASM kernel. */
export function getKerrTelemetry(
  massSolar: number,
  spin: number,
  inclinationDeg: number,
  isNeutronStar: boolean,
): KerrTelemetryData {
  if (!wasmExports) {
    return fallbackKerrTelemetry(massSolar, spin, inclinationDeg);
  }
  const v = compute_kerr_telemetry(massSolar, spin, inclinationDeg, isNeutronStar);
  return {
    rsKm: v[0],
    rHorizonRs: v[1],
    rIscoProRs: v[2],
    rIscoRetroRs: v[3],
    rPhProRs: v[4],
    rPhRetroRs: v[5],
    bCritProRs: v[6],
    bCritRetroRs: v[7],
    betaInner: v[8],
    gammaInner: v[9],
    dopplerApproaching: v[10],
    dopplerReceding: v[11],
    gravRedshift: v[12],
    beamingBoostG4: v[13],
    nsSurfaceRedshift: v[14],
  };
}

/** Decode packed Boyer–Lindquist RK4 equatorial ray bundle from WASM. */
export function getEquatorialRays(
  spin: number,
  isNeutronStar: boolean,
  numRays = 20,
  maxSteps = 480,
): EquatorialRay[] {
  if (!wasmExports) return [];
  const packed = trace_equatorial_rays(spin, isNeutronStar, numRays, maxSteps);
  const rays: EquatorialRay[] = [];
  let cursor = 0;
  while (cursor + 2 < packed.length) {
    const impactB = packed[cursor];
    const code = Math.round(packed[cursor + 1]);
    const pointCount = Math.max(0, Math.round(packed[cursor + 2]));
    const start = cursor + 3;
    const end = start + pointCount * 2;
    if (end > packed.length) break;
    const outcome: RayOutcome =
      code === 2 ? 'captured' : code === 1 ? 'photon-ring' : 'escaped';
    rays.push({
      impactB,
      outcome,
      points: packed.slice(start, end),
    });
    cursor = end;
  }
  return rays;
}

/** Construct a fresh zero-copy view over WASM linear memory (safe across memory growth). */
export function getTextureView(sim: QuantumWaveSim): Uint8Array {
  const mem = getWasmMemory();
  return new Uint8Array(mem.buffer, sim.texture_ptr(), sim.texture_len());
}

/** Construct a fresh zero-copy Float32 view of the detector profile. */
export function getDetectorProfileView(sim: QuantumWaveSim): Float32Array {
  const mem = getWasmMemory();
  return new Float32Array(mem.buffer, sim.detector_ptr(), sim.detector_len());
}

/** Construct a fresh zero-copy Uint32 view of the 80-bin impact histogram. */
export function getHistogramView(sim: QuantumWaveSim): Uint32Array {
  const mem = getWasmMemory();
  return new Uint32Array(mem.buffer, sim.histogram_ptr(), sim.histogram_len());
}

function wrapAbsDelta(thetaA: number, thetaB: number): number {
  const twoPi = 2 * Math.PI;
  const d = (((thetaA - thetaB) % twoPi) + twoPi) % twoPi;
  return d > Math.PI ? twoPi - d : d;
}

/** Exact analytical fallback for Bell/CHSH telemetry before WASM resolves. */
export function fallbackBellTelemetry(
  mode: number,
  aDeg: number,
  aPrimeDeg: number,
  bDeg: number,
  bPrimeDeg: number,
  purity: number,
): BellTelemetryData {
  const p = Math.min(1, Math.max(0, purity));
  const deg = Math.PI / 180;
  const corr = (ta: number, tb: number) =>
    mode === 1
      ? p * (-1 + (2 * wrapAbsDelta(ta, tb)) / Math.PI)
      : -p * Math.cos(ta - tb);

  const a = aDeg * deg;
  const ap = aPrimeDeg * deg;
  const b = bDeg * deg;
  const bp = bPrimeDeg * deg;
  const e00 = corr(a, b);
  const e01 = corr(a, bp);
  const e10 = corr(ap, b);
  const e11 = corr(ap, bp);
  const sSigned = e00 - e01 + e10 + e11;
  const sAbs = Math.abs(sSigned);

  return {
    e00,
    e01,
    e10,
    e11,
    sSigned,
    sAbs,
    pSameAB: 0.5 * (1 + e00),
    pOppAB: 0.5 * (1 - e00),
    wernerThreshold: Math.SQRT1_2,
    violates: sAbs > 2 + 1e-9,
  };
}

/** Query exact Bell/CHSH analytical telemetry directly from Rust/WASM. */
export function getBellTelemetry(
  mode: number,
  aDeg: number,
  aPrimeDeg: number,
  bDeg: number,
  bPrimeDeg: number,
  purity: number,
): BellTelemetryData {
  if (!wasmExports) {
    return fallbackBellTelemetry(mode, aDeg, aPrimeDeg, bDeg, bPrimeDeg, purity);
  }
  const v = compute_bell_telemetry(mode, aDeg, aPrimeDeg, bDeg, bPrimeDeg, purity);
  return {
    e00: v[0],
    e01: v[1],
    e10: v[2],
    e11: v[3],
    sSigned: v[4],
    sAbs: v[5],
    pSameAB: v[6],
    pOppAB: v[7],
    wernerThreshold: v[8],
    violates: v[9] > 0.5,
  };
}

/** Construct a fresh zero-copy Uint32 view of the 16-entry CHSH coincidence tally buffer. */
export function getBellCountsView(sim: BellChshSim): Uint32Array {
  const mem = getWasmMemory();
  return new Uint32Array(mem.buffer, sim.counts_ptr(), sim.counts_len());
}

/** Read empirical CHSH statistics from the stateful WASM Monte Carlo simulator. */
export function getBellEmpiricalStats(sim: BellChshSim): BellEmpiricalStats {
  const v = sim.empirical_stats();
  return {
    e0Hat: v[0],
    e1Hat: v[1],
    e2Hat: v[2],
    e3Hat: v[3],
    sSignedHat: v[4],
    sAbsHat: v[5],
    sigmaS: v[6],
    totalTrials: v[7],
    aliceUpFrac: v[8],
    bobUpFrac: v[9],
  };
}

/** Exact analytical fallback for Special Relativity telemetry before WASM resolves. */
export function fallbackSrTelemetry(
  betaIn: number,
  restLength: number,
  properLifetime: number,
): SrTelemetryData {
  const beta = Math.min(0.9995, Math.max(0, betaIn));
  const l0 = Math.max(0.1, restLength);
  const tau0 = Math.max(0.05, properLifetime);
  const oneMinusB2 = Math.max(1e-12, (1 - beta) * (1 + beta));
  const gamma = 1 / Math.sqrt(oneMinusB2);
  const rapidity = 0.5 * Math.log((1 + beta) / (1 - beta));
  const contractedLength = l0 / gamma;
  const effBeta = Math.max(1e-6, beta);
  const coordTransit = l0 / effBeta;
  const properTransit = contractedLength / effBeta;

  return {
    beta,
    gamma,
    rapidity,
    contractedLength,
    coordTransit,
    properTransit,
    dopplerForward: Math.sqrt((1 + beta) / (1 - beta)),
    dopplerRear: Math.sqrt((1 - beta) / (1 + beta)),
    dopplerTransverse: 1 / gamma,
    headlightHalfAngleDeg: (Math.acos(beta) * 180) / Math.PI,
    survivalClassical: beta < 1e-5 ? 0 : Math.exp(-coordTransit / tau0),
    survivalRelativistic: beta < 1e-5 ? 0 : Math.exp(-properTransit / tau0),
  };
}

/** Query exact Special Relativity kinematics directly from Rust/WASM. */
export function getSrTelemetry(
  beta: number,
  restLength: number,
  properLifetime: number,
): SrTelemetryData {
  if (!wasmExports) {
    return fallbackSrTelemetry(beta, restLength, properLifetime);
  }
  const v = compute_sr_telemetry(beta, restLength, properLifetime);
  return {
    beta: v[0],
    gamma: v[1],
    rapidity: v[2],
    contractedLength: v[3],
    coordTransit: v[4],
    properTransit: v[5],
    dopplerForward: v[6],
    dopplerRear: v[7],
    dopplerTransverse: v[8],
    headlightHalfAngleDeg: v[9],
    survivalClassical: v[10],
    survivalRelativistic: v[11],
  };
}

/** Exact analytical fallback for the 4-quarter Twin Round-Trip state before WASM resolves. */
export function fallbackTwinMissionState(
  progress: number,
  peakBetaIn: number,
  targetDistLy: number,
): TwinMissionState {
  const bMax = Math.min(0.995, Math.max(0.05, peakBetaIn));
  const d = Math.max(0.5, targetDistLy);
  const prog = Math.min(1, Math.max(0, progress));
  const gammaMax = 1 / Math.sqrt((1 - bMax) * (1 + bMax));
  const uMax = bMax * gammaMax;
  const a0 = Math.max(1e-9, (2 * (gammaMax - 1)) / d);
  const tQ = uMax / a0;
  const tauQ = Math.asinh(uMax) / a0;
  const totalEarth = 4 * tQ;
  const totalShip = 4 * tauQ;
  const t = prog * totalEarth;

  let shipTime: number;
  let shipPos: number;
  let instBeta: number;
  let instGamma: number;

  if (t <= tQ) {
    const u = a0 * t;
    const g = Math.sqrt(1 + u * u);
    shipTime = Math.asinh(u) / a0;
    shipPos = (g - 1) / a0;
    instBeta = u / g;
    instGamma = g;
  } else if (t <= 2 * tQ) {
    const rem = Math.max(0, 2 * tQ - t);
    const u = a0 * rem;
    const g = Math.sqrt(1 + u * u);
    shipTime = 2 * tauQ - Math.asinh(u) / a0;
    shipPos = d - (g - 1) / a0;
    instBeta = u / g;
    instGamma = g;
  } else if (t <= 3 * tQ) {
    const dt = Math.max(0, t - 2 * tQ);
    const u = a0 * dt;
    const g = Math.sqrt(1 + u * u);
    shipTime = 2 * tauQ + Math.asinh(u) / a0;
    shipPos = d - (g - 1) / a0;
    instBeta = -u / g;
    instGamma = g;
  } else {
    const rem = Math.max(0, 4 * tQ - t);
    const u = a0 * rem;
    const g = Math.sqrt(1 + u * u);
    shipTime = 4 * tauQ - Math.asinh(u) / a0;
    shipPos = (g - 1) / a0;
    instBeta = -u / g;
    instGamma = g;
  }

  const earthSim = Math.min(totalEarth, Math.max(0, t - instBeta * shipPos));
  return {
    earthTime: t,
    shipTime,
    shipPos,
    instBeta,
    instGamma,
    earthSim,
    totalEarth,
    totalShip,
  };
}

/** Query exact 4-quarter Twin Round-Trip state directly from Rust/WASM. */
export function getTwinMissionState(
  progress: number,
  peakBeta: number,
  targetDistLy: number,
): TwinMissionState {
  if (!wasmExports) {
    return fallbackTwinMissionState(progress, peakBeta, targetDistLy);
  }
  const v = compute_twin_mission_state(progress, peakBeta, targetDistLy);
  return {
    earthTime: v[0],
    shipTime: v[1],
    shipPos: v[2],
    instBeta: v[3],
    instGamma: v[4],
    earthSim: v[5],
    totalEarth: v[6],
    totalShip: v[7],
  };
}

export {
  BellChshSim,
  QuantumWaveSim,
  kerr_ergosphere_rs,
  quantum_visibility,
  quantum_wkb_transmission,
};
