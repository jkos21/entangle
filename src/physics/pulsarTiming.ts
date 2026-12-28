import { NEUTRON_STAR_RADIUS_RS } from './wasmEngine.ts';

/** Schwarzschild radius per solar mass in km. */
const RS_PER_SOLAR_MASS_KM = 2.95325008;

/** Speed of light in km/s. */
const SPEED_OF_LIGHT_KM_S = 299792.458;

export const PULSAR_MIN_MASS = 1.1;
export const PULSAR_MAX_MASS = 2.25;
export const PULSAR_DEFAULT_MASS = 1.4;

export const PULSAR_MIN_FREQ_HZ = 100;
export const PULSAR_MAX_FREQ_HZ = 716; // PSR J1748−2446ad (fastest known MSP)
export const PULSAR_DEFAULT_FREQ_HZ = 300;

export const MIN_SIM_MS_PER_SEC = 0.4; // 2,500× slower than real time
export const DEFAULT_SIM_MS_PER_SEC = 2.0; // 500× slower than real time
export const SIM_MS_STEP = 0.02;

/** Hard ceiling keeps both dipole beam sweeps distinct and below WCAG 2.3.1's 3 Hz flash limit. */
export const MAX_VISUAL_REV_PER_SEC = 1.1;
export const MAX_VISUAL_PULSES_PER_SEC = MAX_VISUAL_REV_PER_SEC * 2; // 2.20 pulses/s

export interface PulsarSlowMoState {
  freqHz: number;
  periodMs: number;
  maxSimMsPerSec: number;
  effectiveSimMsPerSec: number;
  slowMoFactor: number;
  visualRevPerSec: number;
  visualPulsesPerSec: number;
  isAtSpeedCap: boolean;
}

/** Derive approximate dimensionless Kerr spin a* = cJ / (GM²) for a uniformly rotating neutron star. */
export function computePulsarKerrSpin(massSolar: number, freqHz: number): number {
  const mass = Math.max(PULSAR_MIN_MASS, Math.min(PULSAR_MAX_MASS, massSolar));
  const freq = Math.max(PULSAR_MIN_FREQ_HZ, Math.min(PULSAR_MAX_FREQ_HZ, freqHz));
  const rsKm = mass * RS_PER_SOLAR_MASS_KM;
  // I ≈ 0.38 M R_NS² with R_NS = 2.40 r_s
  const aStar =
    0.38 *
    4 *
    Math.PI *
    NEUTRON_STAR_RADIUS_RS *
    NEUTRON_STAR_RADIUS_RS *
    ((freq * rsKm) / SPEED_OF_LIGHT_KM_S);
  return Math.max(0.01, Math.min(0.32, aStar));
}

/** Highest step-aligned ms/s playback rate that stays strictly within MAX_VISUAL_REV_PER_SEC. */
export function getMaxObservableSimMsPerSec(freqHz: number): number {
  const safeFreq = Math.max(PULSAR_MIN_FREQ_HZ, Math.min(PULSAR_MAX_FREQ_HZ, freqHz));
  const rawMax = (MAX_VISUAL_REV_PER_SEC * 1000) / safeFreq;
  const floored = Math.floor((rawMax + 1e-9) / SIM_MS_STEP) * SIM_MS_STEP;
  return Math.max(MIN_SIM_MS_PER_SEC, Number(floored.toFixed(2)));
}

/** Compute observable slow-motion playback metrics clamped to the hard speed ceiling. */
export function computePulsarSlowMoState(
  freqHz: number,
  requestedSimMsPerSec: number,
): PulsarSlowMoState {
  const safeFreq = Math.max(PULSAR_MIN_FREQ_HZ, Math.min(PULSAR_MAX_FREQ_HZ, freqHz));
  const periodMs = 1000 / safeFreq;
  const maxSimMsPerSec = getMaxObservableSimMsPerSec(safeFreq);
  const clampedReq = Number.isFinite(requestedSimMsPerSec)
    ? requestedSimMsPerSec
    : DEFAULT_SIM_MS_PER_SEC;
  const effectiveSimMsPerSec = Math.min(
    maxSimMsPerSec,
    Math.max(MIN_SIM_MS_PER_SEC, clampedReq),
  );
  const slowMoFactor = Math.round(1000 / effectiveSimMsPerSec);
  const visualRevPerSec = (safeFreq * effectiveSimMsPerSec) / 1000;
  const visualPulsesPerSec = visualRevPerSec * 2;
  const isAtSpeedCap = effectiveSimMsPerSec >= maxSimMsPerSec - 0.015;

  return {
    freqHz: safeFreq,
    periodMs,
    maxSimMsPerSec,
    effectiveSimMsPerSec,
    slowMoFactor,
    visualRevPerSec,
    visualPulsesPerSec,
    isAtSpeedCap,
  };
}

/** Beloborodov (2002) fraction of a compact star's surface visible at once due to light bending. */
export function computeBeloborodovVisibleFraction(rNsRs: number): number {
  if (rNsRs <= 2) return 1;
  return 1 / (2 * (1 - 1 / rNsRs));
}
