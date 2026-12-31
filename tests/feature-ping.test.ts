import assert from 'node:assert/strict';
import test from 'node:test';
import { pingFeature, resetSeenFeaturesForTests } from '../src/utils/featurePing.ts';

const LAB_SLUGS = [
  'kerr-lensing',
  'quantum-wave',
  'bell-chsh',
  'special-relativity',
] as const;

test('pingFeature sends cookieless GET requests for all 4 lab slugs', () => {
  resetSeenFeaturesForTests();
  const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
  const fakeFetch: typeof fetch = (async (input, init) => {
    calls.push({ url: String(input), init });
    return new Response(null, { status: 204 });
  }) as typeof fetch;

  for (const slug of LAB_SLUGS) {
    assert.equal(pingFeature(slug, fakeFetch), true);
  }

  assert.equal(calls.length, LAB_SLUGS.length);
  for (let i = 0; i < LAB_SLUGS.length; i += 1) {
    const { url, init } = calls[i];
    assert.equal(url, `/_feature/${LAB_SLUGS[i]}`);
    assert.equal(init?.method, 'GET');
    assert.equal(init?.keepalive, true);
    assert.equal(init?.cache, 'no-store');
    assert.equal((init as Record<string, unknown>)?.priority, 'low');
  }
});

test('pingFeature deduplicates repeated slugs until reset', () => {
  resetSeenFeaturesForTests();
  let count = 0;
  const fakeFetch: typeof fetch = (async () => {
    count += 1;
    return new Response(null, { status: 204 });
  }) as typeof fetch;

  assert.equal(pingFeature('kerr-lensing', fakeFetch), true);
  assert.equal(pingFeature('kerr-lensing', fakeFetch), false);
  assert.equal(count, 1);

  resetSeenFeaturesForTests();
  assert.equal(pingFeature('kerr-lensing', fakeFetch), true);
  assert.equal(count, 2);
});

test('pingFeature rejects invalid slugs without calling fetch', () => {
  resetSeenFeaturesForTests();
  let count = 0;
  const fakeFetch: typeof fetch = (async () => {
    count += 1;
    return new Response(null, { status: 204 });
  }) as typeof fetch;

  const invalid = [
    '',
    'UpperCase',
    '-leading-dash',
    '_leading_underscore',
    'has/slash',
    'has space',
    'has?query=1',
    '../traversal',
    'a'.repeat(65),
  ];

  for (const slug of invalid) {
    assert.equal(pingFeature(slug, fakeFetch), false, `expected invalid slug: ${slug}`);
  }
  assert.equal(count, 0);
});

test('pingFeature suppresses synchronous throws and rejected promises', async () => {
  resetSeenFeaturesForTests();
  const throwingFetch: typeof fetch = (() => {
    throw new Error('network down');
  }) as typeof fetch;

  assert.equal(pingFeature('quantum-wave', throwingFetch), false);

  const rejectingFetch: typeof fetch = (async () => {
    throw new Error('offline');
  }) as typeof fetch;

  assert.equal(pingFeature('bell-chsh', rejectingFetch), true);
  await Promise.resolve();
});
