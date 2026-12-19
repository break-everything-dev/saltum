import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadPure } from './helpers.mjs';

const S = loadPure();
const { normalize, siteKey, siteEnabled, customEnabled, DEFAULTS, DELAY_CHOICES } = S.settings;

test('normalize() fills defaults from nothing', () => {
  for (const raw of [undefined, null, 42, 'x', [], {}]) {
    const s = normalize(raw);
    assert.equal(s.enabled, true);
    assert.deepEqual({ ...s.categories }, { ...DEFAULTS.categories });
    assert.equal(s.delayMs, 0);
    assert.equal(s.toast, true);
    assert.deepEqual([...s.disabledSites], []);
  }
});

test('stillWatching is off by default, everything else on', () => {
  const s = normalize(null);
  assert.equal(s.categories.stillWatching, false);
  for (const c of ['intro', 'recap', 'credits', 'nextEpisode']) assert.equal(s.categories[c], true, c);
});

test('normalize() keeps valid values and drops junk', () => {
  const s = normalize({
    enabled: false,
    categories: { intro: false, recap: 'yes', bogus: true },
    delayMs: 99999,
    toast: 0,
    sites: { netflix: false, 'Bad Id!': false, hulu: 'no' },
    disabledSites: ['http://192.0.2.20:8080/web/', 'https://media.example', 'http://192.0.2.20', 'ftp://x', 'nonsense', 5],
    extra: 'dropped',
  });
  assert.equal(s.enabled, false);
  assert.equal(s.categories.intro, false);
  assert.equal(s.categories.recap, true, 'non-boolean falls back to default');
  assert.equal('bogus' in s.categories, false);
  assert.equal(s.delayMs, 10000, 'clamped');
  assert.equal(s.toast, true);
  assert.deepEqual({ ...s.sites }, { netflix: false });
  assert.deepEqual([...s.disabledSites], ['http://192.0.2.20', 'https://media.example']);
  assert.equal('extra' in s, false);
});

test('negative and fractional delays', () => {
  assert.equal(normalize({ delayMs: -5 }).delayMs, 0);
  assert.equal(normalize({ delayMs: 1499.6 }).delayMs, 1500);
  assert.equal(normalize({ delayMs: 'abc' }).delayMs, 0);
});

test('siteKey drops port and path, keeps scheme', () => {
  assert.equal(siteKey('http://192.0.2.20:8080/web/index.html#!/details'), 'http://192.0.2.20');
  assert.equal(siteKey('https://Media.Example.org/'), 'https://media.example.org');
  assert.equal(siteKey('http://[::1]:8080/'), 'http://[::1]');
  assert.equal(siteKey('about:blank'), null);
  assert.equal(siteKey('chrome://extensions'), null);
  assert.equal(siteKey('file:///home/x.html'), null);
  assert.equal(siteKey(''), null);
});

test('sites default to enabled', () => {
  const s = normalize({ sites: { netflix: false }, disabledSites: ['http://192.0.2.20:8080/'] });
  assert.equal(siteEnabled(s, 'netflix'), false);
  assert.equal(siteEnabled(s, 'crunchyroll'), true);
  assert.equal(customEnabled(s, 'http://192.0.2.20'), false);
  assert.equal(customEnabled(s, 'http://192.0.2.21'), true);
});

test('the menu cycles through the wait choices, all valid', () => {
  assert.equal(DELAY_CHOICES[0], 0);
  for (const d of DELAY_CHOICES) assert.equal(normalize({ delayMs: d }).delayMs, d);
});
