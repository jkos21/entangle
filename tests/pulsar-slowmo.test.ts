import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { compute_kerr_telemetry, initSync } from '../core-engine/pkg/core_engine.js';
import {
  DEFAULT_SIM_MS_PER_SEC,
  MAX_VISUAL_PULSES_PER_SEC,
  MAX_VISUAL_REV_PER_SEC,
  PULSAR_MAX_FREQ_HZ,
  PULSAR_MIN_FREQ_HZ,
  SIM_MS_STEP,
  computeBeloborodovVisibleFraction,
  computePulsarKerrSpin,
  computePulsarSlowMoState,
  getMaxObservableSimMsPerSec,
} from '../src/physics/pulsarTiming.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WASM_PATH = path.join(ROOT, 'core-engine', 'pkg', 'core_engine_bg.wasm');

test('pulsar slow-motion clock enforces hard observable speed ceiling across all frequencies', () => {
  for (let freq = PULSAR_MIN_FREQ_HZ; freq <= PULSAR_MAX_FREQ_HZ; freq += 14) {
    const maxRate = getMaxObservableSimMsPerSec(freq);
    const steps = maxRate / SIM_MS_STEP;
    assert.ok(
      Math.abs(steps - Math.round(steps)) < 1e-6,
      `maxRate ${maxRate} at ${freq} Hz must align to step ${SIM_MS_STEP}`,
    );

    for (const req of [0.01, 0.4, 1.0, DEFAULT_SIM_MS_PER_SEC, 5.0, 50, 1000, 10000]) {
      const state = computePulsarSlowMoState(freq, req);
      assert.ok(
        state.visualRevPerSec <= MAX_VISUAL_REV_PER_SEC + 1e-6,
        `visualRevPerSec ${state.visualRevPerSec} exceeded cap at freq=${freq}, req=${req}`,
      );
      assert.ok(
        state.visualPulsesPerSec <= MAX_VISUAL_PULSES_PER_SEC + 1e-6,
        `visualPulsesPerSec ${state.visualPulsesPerSec} exceeded cap at freq=${freq}, req=${req}`,
      );
      if (req > state.maxSimMsPerSec + 0.001) {
        assert.equal(state.isAtSpeedCap, true, `expected isAtSpeedCap at freq=${freq}, req=${req}`);
      }
    }
  }

  const canonical = computePulsarSlowMoState(300, DEFAULT_SIM_MS_PER_SEC);
  assert.equal(canonical.slowMoFactor, 500);
  assert.ok(Math.abs(canonical.visualPulsesPerSec - 1.2) < 1e-6);

  const fastest = computePulsarSlowMoState(716, 1000);
  assert.equal(fastest.isAtSpeedCap, true);
  assert.ok(fastest.visualPulsesPerSec <= MAX_VISUAL_PULSES_PER_SEC + 1e-6);
  assert.ok(fastest.slowMoFactor > 600);
});

test('pulsar induced Kerr spin is monotonic and physically bounded', () => {
  const aLow = computePulsarKerrSpin(1.4, 100);
  const aMid = computePulsarKerrSpin(1.4, 300);
  const aHigh = computePulsarKerrSpin(1.4, 716);
  const aHeavy = computePulsarKerrSpin(2.2, 716);

  assert.ok(aLow < aMid && aMid < aHigh && aHigh < aHeavy);
  assert.ok(aLow >= 0.01 && aHeavy <= 0.32);
});

test('Beloborodov visible surface fraction matches 6/7 at R_NS = 2.40 r_s', () => {
  const f = computeBeloborodovVisibleFraction(2.4);
  assert.ok(Math.abs(f - 6 / 7) < 1e-6, `expected 6/7 (~0.857143), got ${f}`);
  assert.equal(computeBeloborodovVisibleFraction(1.8), 1);
});

test('WASM telemetry reflects TOV 1.40 M_sun mass and R_NS = 2.40 r_s redshift', () => {
  const wasmBytes = fs.readFileSync(WASM_PATH);
  initSync({ module: wasmBytes });

  const aStar = computePulsarKerrSpin(1.4, 300);
  const m = compute_kerr_telemetry(1.4, aStar, 75, true);
  assert.ok(Math.abs(m[0] - 1.4 * 2.95325008) < 1e-3, `unexpected rs_km ${m[0]}`);
  const expectedZg = 1 / Math.sqrt(1 - 1 / 2.4) - 1;
  assert.ok(Math.abs(m[14] - expectedZg) < 1e-4, `expected z_g ≈ ${expectedZg}, got ${m[14]}`);
});
