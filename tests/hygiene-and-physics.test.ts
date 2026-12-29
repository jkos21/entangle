import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  BellChshSim,
  QuantumWaveSim,
  compute_bell_telemetry,
  compute_kerr_telemetry,
  compute_sr_telemetry,
  compute_twin_mission_state,
  initSync,
  quantum_visibility,
  quantum_wkb_transmission,
  trace_equatorial_rays,
} from '../core-engine/pkg/core_engine.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WASM_PATH = path.join(ROOT, 'core-engine', 'pkg', 'core_engine_bg.wasm');

const FORBIDDEN_PATTERNS: RegExp[] = [
  /arn:aws:[a-z0-9-]+:\d{0,12}:\d{12}:/i,
  /\bZ[A-Z0-9]{13}\b/,
  /\bs3:\/\/[a-z0-9.-]+-public-sites\b/i,
  /\/Users\/[a-z0-9._-]+\//i,
  /\]\(\.\.\/[^)]+\)/,
  /managed\s+privately/i,
  /"tmp-app"/,
  /<title>tmp-app<\/title>/i,
];

function collectFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(full, out);
    } else if (/\.(ts|tsx|css|js|mjs|md|yml|yaml|html|json)$/i.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

test('public hygiene: zero private infra identifiers or local paths in repo files', () => {
  const candidates = [
    path.join(ROOT, 'README.md'),
    path.join(ROOT, 'ROADMAP.md'),
    path.join(ROOT, 'AGENTS.md'),
    path.join(ROOT, 'LICENSE'),
    path.join(ROOT, 'index.html'),
    path.join(ROOT, 'package.json'),
    path.join(ROOT, 'vite.config.ts'),
    ...collectFiles(path.join(ROOT, '.github')),
    ...collectFiles(path.join(ROOT, 'src')),
    ...collectFiles(path.join(ROOT, 'core-engine', 'src')),
    ...collectFiles(path.join(ROOT, 'tests')).filter((p) => !p.endsWith('hygiene-and-physics.test.ts')),
  ].filter((p) => fs.existsSync(p));

  const violations: string[] = [];
  for (const file of candidates) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(ROOT, file);
    for (const pattern of FORBIDDEN_PATTERNS) {
      if (pattern.test(content)) {
        violations.push(`${rel} matched ${pattern}`);
      }
    }
  }

  assert.deepEqual(violations, [], `Hygiene violations found:\n${violations.join('\n')}`);
});

test('dist/index.html enforces strict CSP and has zero inline script bodies', () => {
  const distHtmlPath = path.join(ROOT, 'dist', 'index.html');
  assert.ok(fs.existsSync(distHtmlPath), 'dist/index.html must exist after vite build');
  const html = fs.readFileSync(distHtmlPath, 'utf8');

  assert.match(html, /<title>Entangle — Interactive Relativity &amp; Quantum Sandbox<\/title>/);
  assert.match(html, /http-equiv="Content-Security-Policy"/);
  assert.match(html, /script-src 'self' 'wasm-unsafe-eval'/);
  assert.doesNotMatch(html, /https?:\/\/fonts\.(googleapis|gstatic)\.com/i);

  const scriptTags = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  assert.ok(scriptTags.length >= 1, 'expected at least one external module script tag');
  for (const [, attrs, body] of scriptTags) {
    assert.match(attrs, /\bsrc=/i, `inline script without src is forbidden: <script ${attrs}>`);
    assert.equal(body.trim(), '', `inline script body must be empty, got: ${body.trim().slice(0, 80)}`);
  }

  // Ensure Vite emitted all fonts as real self-hosted files (zero data:font/* URIs blocked by default-src 'self').
  const assetsDir = path.join(ROOT, 'dist', 'assets');
  for (const entry of fs.readdirSync(assetsDir)) {
    if (entry.endsWith('.css')) {
      const css = fs.readFileSync(path.join(assetsDir, entry), 'utf8');
      assert.doesNotMatch(css, /data:font\//i, `inlined data:font URI found in ${entry}`);
    }
  }
});

test('WASM integration: Kerr exact metrics and Boyer-Lindquist RK4 ray bundle', () => {
  const wasmBytes = fs.readFileSync(WASM_PATH);
  const exports = initSync({ module: wasmBytes });
  assert.ok(exports.memory instanceof WebAssembly.Memory);

  const schw = compute_kerr_telemetry(100, 0, 90, false);
  assert.equal(schw.length, 15);
  assert.ok(Math.abs(schw[1] - 1.0) < 1e-6, 'Schwarzschild horizon should be 1.0 r_s');
  assert.ok(Math.abs(schw[2] - 3.0) < 1e-6, 'Schwarzschild ISCO should be 3.0 r_s');
  assert.ok(Math.abs(schw[4] - 1.5) < 1e-6, 'Schwarzschild photon sphere should be 1.5 r_s');
  assert.ok(Math.abs(schw[6] - 1.5 * Math.sqrt(3)) < 1e-5, 'b_crit should be 3*sqrt(3)/2 r_s');

  const kerr = compute_kerr_telemetry(100, 0.94, 84, false);
  assert.ok(kerr[2] < 1.2 && kerr[2] > 0.95, `expected prograde ISCO ~1.01 r_s, got ${kerr[2]}`);
  assert.ok(kerr[10] > kerr[11], 'approaching Doppler factor should exceed receding factor');
  const expectedG4 = (kerr[10] * kerr[12]) ** 4;
  assert.ok(
    Math.abs(kerr[13] - expectedG4) < 1e-5,
    `g^4 beaming boost (${kerr[13]}) should match (delta_app * g_grav)^4 (${expectedG4})`,
  );
  assert.ok(kerr[13] > 0.4 && kerr[13] < 20.0, `unexpected beaming boost ${kerr[13]}`);

  const rays = trace_equatorial_rays(0.5, false, 20, 480);
  let cursor = 0;
  let count = 0;
  while (cursor < rays.length) {
    const pts = Math.round(rays[cursor + 2]);
    assert.ok(pts >= 2, `ray ${count} should have >= 2 points`);
    cursor += 3 + pts * 2;
    count += 1;
  }
  assert.equal(count, 20);
});

test('WASM integration: QuantumWaveSim duality, detector sampling, and tunneling', () => {
  const wasmBytes = fs.readFileSync(WASM_PATH);
  const exports = initSync({ module: wasmBytes });

  for (const eta of [0, 0.3, 0.6, 0.9, 1.0]) {
    const v = quantum_visibility(eta);
    assert.ok(Math.abs(v * v + eta * eta - 1.0) < 1e-5, `V^2 + D^2 != 1 at eta=${eta}`);
  }

  const t1 = quantum_wkb_transmission(1.2, 6, 0.78);
  const t2 = quantum_wkb_transmission(1.8, 12, 0.78);
  assert.ok(t2 < t1 && t1 > 0 && t1 < 1);

  const sim = new QuantumWaveSim();
  try {
    assert.equal(sim.grid_width(), 224);
    assert.equal(sim.grid_height(), 160);
    sim.step(12, 0.0);

    const tex = new Uint8Array(exports.memory.buffer, sim.texture_ptr(), sim.texture_len());
    assert.equal(tex.length, 224 * 160 * 4);
    assert.ok(tex.some((byte) => byte > 0), 'wavefield texture should contain nonzero data');

    const hits = sim.sample_detector_hits(250);
    assert.equal(hits.length, 250);
    const hist = new Uint32Array(exports.memory.buffer, sim.histogram_ptr(), sim.histogram_len());
    const sum = hist.reduce((a, b) => a + b, 0);
    assert.equal(sum, 250);

    sim.configure(2, 0.78, 9, 28, 1.35, 10);
    sim.step(60, 0.0);
    assert.ok(sim.reflected_prob() + sim.transmitted_prob() > 0.99);
  } finally {
    sim.free();
  }
});

test('blackhole shader invariants: zoom-out accuracy, Velocity-Verlet, and mobile safety', () => {
  const shaderPath = path.join(ROOT, 'src', 'components', 'shaders', 'blackhole.ts');
  const source = fs.readFileSync(shaderPath, 'utf8');

  assert.match(source, /#version 300 es/);
  assert.match(source, /uniform int u_qualityTier;/);
  assert.match(source, /tailCoeff/, 'expected asymptotic weak-field deflection tail on escape');
  assert.match(
    source,
    /endR2\s*<\s*rHorizon\s*\*\s*rHorizon\s*\*\s*3\.61/,
    'expected horizon capture safety guard for trapped rays at step exhaustion',
  );
  assert.doesNotMatch(source, /fwidth\s*\(/, 'non-uniform fwidth() must not appear in blackhole.ts');

  const loopStart = source.indexOf('for (int i = 0; i < 152; i++)');
  assert.ok(loopStart > 0, 'expected bounded Velocity-Verlet raymarch loop');
  const loopBody = source.slice(loopStart);
  const accelCallsInLoop = [...loopBody.matchAll(/\bgetAccel\s*\(/g)].length;
  assert.equal(accelCallsInLoop, 1, 'expected exactly 1 getAccel evaluation per Verlet step inside loop');

  assert.match(source, /rawPhi\s*\+\s*u_time\s*\*\s*omegaVis/, 'expected prograde Keplerian disk rotation');
  assert.match(source, /hotspotBoost/, 'expected orbiting disk flare hotspots');
  assert.match(source, /shockPulse/, 'expected outward relativistic jet shock pulses');
  assert.match(source, /skyDriftRate/, 'expected lensed sky drift when unpaused');
});

test('WASM integration: BellChshSim Tsirelson bound, LHV ceiling, and Werner threshold', () => {
  const wasmBytes = fs.readFileSync(WASM_PATH);
  const exports = initSync({ module: wasmBytes });

  const qm = compute_bell_telemetry(0, 0, 90, 45, 135, 1.0);
  assert.equal(qm.length, 10);
  assert.ok(Math.abs(qm[5] - 2 * Math.SQRT2) < 1e-8, `expected Tsirelson 2√2, got ${qm[5]}`);
  assert.equal(qm[9], 1.0);

  const lhv = compute_bell_telemetry(1, 0, 90, 45, 135, 1.0);
  assert.ok(Math.abs(lhv[5] - 2.0) < 1e-8, `expected LHV ceiling 2.0, got ${lhv[5]}`);
  assert.equal(lhv[9], 0.0);

  const atWerner = compute_bell_telemetry(0, 0, 90, 45, 135, Math.SQRT1_2);
  assert.ok(Math.abs(atWerner[5] - 2.0) < 1e-8);
  assert.equal(atWerner[9], 0.0);

  const sim = new BellChshSim();
  try {
    sim.configure(0, 0, 90, 45, 135, 1.0);
    const recent = sim.sample_trials(12000, true);
    assert.equal(recent.length, 24 * 3);
    assert.equal(sim.counts_len(), 16);
    const counts = new Uint32Array(exports.memory.buffer, sim.counts_ptr(), sim.counts_len());
    const sum = counts.reduce((a, b) => a + b, 0);
    assert.equal(sum, 12000);
    const stats = sim.empirical_stats();
    assert.ok(Math.abs(stats[5] - 2 * Math.SQRT2) < 0.1, `empirical |S_hat|=${stats[5]}`);
    assert.ok(Math.abs(stats[8] - 0.5) < 0.03);
    assert.ok(Math.abs(stats[9] - 0.5) < 0.03);
  } finally {
    sim.free();
  }
});

test('WASM integration: Special Relativity Lorentz kinematics and Twin round-trip', () => {
  const wasmBytes = fs.readFileSync(WASM_PATH);
  initSync({ module: wasmBytes });

  const sr = compute_sr_telemetry(0.8, 12.0, 2.2);
  assert.equal(sr.length, 12);
  assert.ok(Math.abs(sr[1] - 5 / 3) < 1e-8, `expected gamma=5/3, got ${sr[1]}`);
  assert.ok(Math.abs(sr[3] - 7.2) < 1e-8, `expected L=7.2, got ${sr[3]}`);
  assert.ok(Math.abs(sr[6] * sr[7] - 1.0) < 1e-10, 'expected D+ * D- == 1');
  assert.ok(
    Math.abs(sr[4] * sr[4] - 12.0 * 12.0 - sr[5] * sr[5]) < 1e-7,
    'expected invariant spacetime interval',
  );

  const muon = compute_sr_telemetry(0.994, 15.0, 2.2);
  assert.ok(muon[11] > muon[10] * 10, 'relativistic muon survival should dwarf classical');

  const mid = compute_twin_mission_state(0.5, 0.95, 12.0);
  assert.equal(mid.length, 8);
  assert.ok(Math.abs(mid[2] - 12.0) < 1e-8, 'twin ship should reach target distance at progress=0.5');
  assert.ok(Math.abs(mid[3]) < 1e-8, 'twin ship should be momentarily at rest at turnaround');
  assert.ok(mid[7] < mid[6], 'ship proper round-trip time must be less than Earth time');
});

test('bellStage and lorentzCorridor shaders compile cleanly as #version 300 es without fwidth()', () => {
  for (const name of ['bellStage.ts', 'lorentzCorridor.ts']) {
    const src = fs.readFileSync(path.join(ROOT, 'src', 'components', 'shaders', name), 'utf8');
    assert.match(src, /#version 300 es/, `${name} must declare #version 300 es`);
    assert.doesNotMatch(src, /fwidth\s*\(/, `${name} must not use fwidth()`);
  }
});
