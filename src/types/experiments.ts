export type ExperimentId =
  | 'kerr-lensing'
  | 'quantum-wave'
  | 'bell-chsh'
  | 'special-relativity';

export interface BellTelemetryData {
  e00: number;
  e01: number;
  e10: number;
  e11: number;
  sSigned: number;
  sAbs: number;
  pSameAB: number;
  pOppAB: number;
  wernerThreshold: number;
  violates: boolean;
}

export interface BellEmpiricalStats {
  e0Hat: number;
  e1Hat: number;
  e2Hat: number;
  e3Hat: number;
  sSignedHat: number;
  sAbsHat: number;
  sigmaS: number;
  totalTrials: number;
  aliceUpFrac: number;
  bobUpFrac: number;
}

export interface SrTelemetryData {
  beta: number;
  gamma: number;
  rapidity: number;
  contractedLength: number;
  coordTransit: number;
  properTransit: number;
  dopplerForward: number;
  dopplerRear: number;
  dopplerTransverse: number;
  headlightHalfAngleDeg: number;
  survivalClassical: number;
  survivalRelativistic: number;
}

export interface TwinMissionState {
  earthTime: number;
  shipTime: number;
  shipPos: number;
  instBeta: number;
  instGamma: number;
  earthSim: number;
  totalEarth: number;
  totalShip: number;
}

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

export interface SymbolGuideItem {
  symbol: string;
  meaning: string;
}

export interface VisualLegendItem {
  swatch: string;
  label: string;
  meaning: string;
}

export interface IntuitionCardSpec {
  id: string;
  accent: MathAccent;
  title: string;
  whatYouSee: string;
  whyItMatters: string;
  realWorld: string;
  legend?: VisualLegendItem[];
  actions?: MathPresetAction[];
}

export interface MissionStepSpec {
  id: string;
  title: string;
  prompt: string;
  aha: string;
  isComplete: boolean;
  autoApplyLabel: string;
  onAutoApply: () => void;
}

export interface AnatomyCalloutSpec {
  id: string;
  xPct: number;
  yPct: number;
  align?: 'left' | 'center' | 'right';
  placement?: 'above' | 'below';
  accent: MathAccent;
  title: string;
  detail: string;
}

export interface MathCardSpec {
  id: string;
  accent: MathAccent;
  title: string;
  summary: string;
  latex: string;
  symbolGuide?: SymbolGuideItem[];
  liveRows: MathLiveRow[];
  note?: string;
  actions?: MathPresetAction[];
}
