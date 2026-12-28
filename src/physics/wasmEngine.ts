import initWasm, {
  QuantumWaveSim,
  compute_kerr_telemetry,
  kerr_ergosphere_rs,
  quantum_visibility,
  quantum_wkb_transmission,
  trace_equatorial_rays,
  type InitOutput,
} from '../../core-engine/pkg/core_engine.js';
import type { EquatorialRay, KerrTelemetryData, RayOutcome } from '../types/experiments';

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

export {
  QuantumWaveSim,
  kerr_ergosphere_rs,
  quantum_visibility,
  quantum_wkb_transmission,
};
