import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadPure, ROOT, SRC } from './helpers.mjs';
import { SCRIPTS, metadata } from '../../scripts/build.mjs';

const S = loadPure();
const { SITES, forHostname, allMatches } = S.sites;
const CATEGORIES = new Set(S.settings.CATEGORIES);

test('hostname detection', () => {
  const cases = {
    'www.netflix.com': 'netflix',
    'netflix.com': 'netflix',
    'www.primevideo.com': 'primevideo',
    'www.amazon.co.uk': 'primevideo',
    'www.disneyplus.com': 'disneyplus',
    'play.max.com': 'hbomax',
    'play.hbomax.com': 'hbomax',
    'www.crunchyroll.com': 'crunchyroll',
    'static.crunchyroll.com': 'crunchyroll',
    'www.paramountplus.com': 'paramountplus',
    'www.hulu.com': 'hulu',
    'tv.apple.com': 'appletv',
    'www.peacocktv.com': 'peacock',
    'app.plex.tv': 'plex',
    'www.hidive.com': 'hidive',
    'www.hotstar.com': 'hotstar',
  };
  for (const [host, id] of Object.entries(cases)) assert.equal(forHostname(host)?.id, id, host);
  for (const host of ['evilnetflix.com', 'netflix.com.evil.io', 'apple.com', 'www.apple.com', 'plex.tv', 'example.com', '', null]) {
    assert.equal(forHostname(host), null, String(host));
  }
});

test('site table is well-formed', () => {
  const ids = new Set();
  const pattern = /^(\*|https?):\/\/(\*|\*\.[a-z0-9.-]+|[a-z0-9.-]+)\/.*$/;
  for (const site of SITES) {
    assert.match(site.id, /^[a-z0-9-]+$/);
    assert.ok(!ids.has(site.id), `duplicate id ${site.id}`);
    ids.add(site.id);
    assert.ok(site.name);
    assert.ok(site.matches.length, `${site.id} has match patterns`);
    for (const m of site.matches) assert.match(m, pattern, m);
    // Every host is covered by a match pattern and vice versa.
    for (const h of site.hosts) {
      assert.ok(site.matches.some((m) => m.includes(`.${h}/`) || m.includes(`//${h}/`)), `${site.id}: ${h} not matched`);
    }
    for (const r of site.rules) {
      assert.ok(r.css && typeof r.css === 'string');
      assert.ok(r.category === 'auto' || CATEGORIES.has(r.category), `${site.id}: bad category ${r.category}`);
      if (r.category === 'auto') {
        // "auto" rules may only ever fall back to a skip category.
        assert.ok(['intro', 'recap', 'credits'].includes(r.fallback), `${site.id}: auto rule needs a skip fallback`);
      }
    }
  }
});

test('next episode and still watching only come from explicit rules', () => {
  // The generic matcher can't produce them (see patterns.test), and no
  // "auto" rule may fall back to them.
  for (const site of SITES) {
    for (const r of site.rules) {
      if (r.category === 'auto') assert.ok(!['nextEpisode', 'stillWatching'].includes(r.fallback));
    }
  }
});

test('userscript metadata matches the site table', () => {
  const meta = metadata();
  const get = (k) => meta.filter(([key]) => key === k).map(([, v]) => v);
  assert.deepEqual(get('match'), [...allMatches()]);
  assert.deepEqual(get('grant'), SCRIPTS[0].grants);
  assert.equal(get('version')[0], JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version);
  assert.equal(get('run-at')[0], 'document-start');
  assert.match(get('icon')[0], /^data:image\/png;base64,/);
  assert.ok(!get('match').some((m) => m === '*://*/*' || m === '<all_urls>'), 'never every site');
  for (const f of SCRIPTS[0].sources) assert.ok(existsSync(join(SRC, f)), f);
});
