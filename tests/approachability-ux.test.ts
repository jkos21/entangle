import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const LAB_FILES = [
  'GravitationalLensing.tsx',
  'QuantumWaveLab.tsx',
  'BellInequalityLab.tsx',
  'SpecialRelativityLab.tsx',
] as const;

test('all four labs integrate Options A–E with AnatomyOverlay disabled by default', () => {
  for (const filename of LAB_FILES) {
    const src = fs.readFileSync(path.join(ROOT, 'src', 'components', filename), 'utf8');

    // Option E: toggleable and disabled by default (no labels on initial load)
    assert.match(
      src,
      /const \[showLabels,\s*setShowLabels\] = useState<boolean>\(false\);/,
      `${filename} must initialize showLabels to false`,
    );
    assert.doesNotMatch(
      src,
      /setShowLabels\(true\)/,
      `${filename} must never force showLabels on automatically`,
    );
    assert.match(
      src,
      /<AnatomyOverlay\s+isOpen=\{showLabels\}\s+callouts=\{anatomyCallouts\}\s*\/>/,
      `${filename} must gate AnatomyOverlay with isOpen={showLabels}`,
    );

    // Option A: interactive plain-English HUD metric chips
    assert.match(src, /<HudMetricChip\b/, `${filename} must render HudMetricChip`);

    // Options B & C: live narrator strip + 3-step guided mini-missions
    assert.match(src, /<LabStageGuide\b/, `${filename} must render LabStageGuide`);

    // Option D: plain-English intuition cards + symbol decoders passed to MathReveal
    assert.match(src, /intuitionCards=\{intuitionCards\}/, `${filename} must pass intuitionCards`);
    assert.match(src, /symbolGuide:/, `${filename} must provide symbolGuide decoders`);
  }
});

test('MathReveal exposes accessible two-tab Explain It / Live Math panel defaulting to intuition', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src', 'components', 'MathReveal.tsx'), 'utf8');
  assert.match(src, /defaultTab = 'intuition'/);
  assert.match(src, /role="tablist"/);
  assert.match(src, /role="tab"/);
  assert.match(src, /role="tabpanel"/);
  assert.match(src, /Explain It/);
  assert.match(src, /Live Math/);
  assert.match(src, /Symbol Decoder/);
});

test('AnatomyOverlay renders nothing when disabled and uses pointer-events-none when open', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src', 'components', 'AnatomyOverlay.tsx'), 'utf8');
  assert.match(src, /if \(!isOpen \|\| callouts\.length === 0\) \{\s*return null;/);
  assert.match(src, /pointer-events-none absolute inset-0/);
});
