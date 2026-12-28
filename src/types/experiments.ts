export type ExperimentId = 'kerr-lensing' | 'quantum-wave';

export type MathAccent = 'cyan' | 'purple' | 'amber' | 'emerald' | 'rose';

export interface KerrTelemetryData {
  rsKm: number;
  rHorizonRs: number;
  rIscoProRs: number;
  rIscoRetroRs: number;
  rPhProRs: number;
  rPhRetroRs: number;
  bCritProRs: number;
  bCritRetroRs: number;
  betaInner: number;
  gammaInner: number;
  dopplerApproaching: number;
  dopplerReceding: number;
  gravRedshift: number;
  beamingBoostG4: number;
  nsSurfaceRedshift: number;
}

export type RayOutcome = 'escaped' | 'photon-ring' | 'captured';

export interface EquatorialRay {
  impactB: number;
  outcome: RayOutcome;
  points: Float32Array;
}

export interface MathLiveRow {
  label: string;
  value: string;
  highlight?: boolean;
}

export interface MathPresetAction {
  label: string;
  onApply: () => void;
}

export interface MathCardSpec {
  id: string;
  accent: MathAccent;
  title: string;
  summary: string;
  latex: string;
  liveRows: MathLiveRow[];
  note?: string;
  actions?: MathPresetAction[];
}
