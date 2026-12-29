import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function extractPresetIds(source: string): string[] {
  const ids: string[] = [];
  const blockMatch = source.match(/const PRESETS[\s\S]*?\n\];/);
  const scope = blockMatch ? blockMatch[0] : source;
  for (const match of scope.matchAll(/\bid:\s*['"]([a-z0-9-]+)['"]/g)) {
    ids.push(match[1]);
  }
  return ids;
}

function extractLauncherPresetIds(source: string, experimentId: string): string[] {
  const expIndex = source.indexOf(`id: '${experimentId}'`);
  assert.ok(expIndex >= 0, `expected experiment '${experimentId}' in Laboratory.tsx`);
  const slice = source.slice(expIndex);
  const presetsMatch = slice.match(/presets:\s*\[([\s\S]*?)\n\s*\],/);
  assert.ok(presetsMatch, `expected presets array for '${experimentId}' in Laboratory.tsx`);
  return [...presetsMatch[1].matchAll(/\bid:\s*['"]([a-z0-9-]+)['"]/g)].map((m) => m[1]);
}

test('launcher preset IDs are subsets of simulator PRESETS', () => {
  const labSrc = fs.readFileSync(path.join(ROOT, 'src', 'components', 'Laboratory.tsx'), 'utf8');
  const kerrSrc = fs.readFileSync(
    path.join(ROOT, 'src', 'components', 'GravitationalLensing.tsx'),
    'utf8',
  );
  const quantumSrc = fs.readFileSync(
    path.join(ROOT, 'src', 'components', 'QuantumWaveLab.tsx'),
    'utf8',
  );
  const bellSrc = fs.readFileSync(
    path.join(ROOT, 'src', 'components', 'BellInequalityLab.tsx'),
    'utf8',
  );
  const srSrc = fs.readFileSync(
    path.join(ROOT, 'src', 'components', 'SpecialRelativityLab.tsx'),
    'utf8',
  );

  const kerrValid = new Set(extractPresetIds(kerrSrc));
  const quantumValid = new Set(extractPresetIds(quantumSrc));
  const bellValid = new Set(extractPresetIds(bellSrc));
  const srValid = new Set(extractPresetIds(srSrc));

  const labKerr = extractLauncherPresetIds(labSrc, 'kerr-lensing');
  const labQuantum = extractLauncherPresetIds(labSrc, 'quantum-wave');
  const labBell = extractLauncherPresetIds(labSrc, 'bell-chsh');
  const labSr = extractLauncherPresetIds(labSrc, 'special-relativity');

  assert.ok(labKerr.length >= 1, 'expected at least one Kerr launcher preset');
  assert.ok(labQuantum.length >= 1, 'expected at least one Quantum launcher preset');
  assert.ok(labBell.length >= 1, 'expected at least one Bell launcher preset');
  assert.ok(labSr.length >= 1, 'expected at least one Special Relativity launcher preset');

  for (const id of labKerr) {
    assert.ok(kerrValid.has(id), `Kerr launcher preset '${id}' missing from GravitationalLensing.tsx`);
  }
  for (const id of labQuantum) {
    assert.ok(quantumValid.has(id), `Quantum launcher preset '${id}' missing from QuantumWaveLab.tsx`);
  }
  for (const id of labBell) {
    assert.ok(bellValid.has(id), `Bell launcher preset '${id}' missing from BellInequalityLab.tsx`);
  }
  for (const id of labSr) {
    assert.ok(srValid.has(id), `Special Relativity launcher preset '${id}' missing from SpecialRelativityLab.tsx`);
  }
});

test('App.tsx delegates / directly to the Instrument Workbench shell', () => {
  const appSrc = fs.readFileSync(path.join(ROOT, 'src', 'App.tsx'), 'utf8');
  assert.doesNotMatch(appSrc, /text-6xl font-extrabold/);
  assert.doesNotMatch(appSrc, /pt-12 pb-16/);
  assert.match(appSrc, /<Laboratory[\s\S]*onSelectExperiment=/);
  assert.match(appSrc, /entangle:last-session/);
});

test('Laboratory.tsx renders direct-launch instrument sections without 2-step tablist indirection and uses native <dialog>', () => {
  const labSrc = fs.readFileSync(path.join(ROOT, 'src', 'components', 'Laboratory.tsx'), 'utf8');
  assert.doesNotMatch(labSrc, /role="tablist"/);
  assert.doesNotMatch(labSrc, /role="tabpanel"/);
  assert.match(labSrc, /<InstrumentPreview\b/);
  assert.match(labSrc, /<dialog\b/);
  assert.doesNotMatch(labSrc, /<dialog[^>]*role="dialog"/);
  assert.doesNotMatch(labSrc, /<dialog[^>]*aria-modal/);
});
