import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadPure, ROOT, SRC } from './helpers.mjs';
import { CONTENT_JS, manifestFor } from '../../scripts/build.mjs';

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

test('content script list is the same in build and background', () => {
  const bg = readFileSync(join(SRC, 'background/background.js'), 'utf8');
  const m = /const CONTENT_JS = \[([\s\S]*?)\];/.exec(bg);
  assert.ok(m, 'CONTENT_JS in background.js');
  const list = [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
  assert.deepEqual(list, CONTENT_JS);
  for (const f of CONTENT_JS) assert.ok(existsSync(join(SRC, f)), f);
});

test('manifests', () => {
  for (const target of ['chrome', 'firefox']) {
    const m = manifestFor(target);
    assert.equal(m.manifest_version, 3);
    assert.equal(m.version, JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version);
    assert.deepEqual(m.host_permissions, [...allMatches()]);
    assert.deepEqual(m.content_scripts[0].matches, [...allMatches()]);
    assert.equal(m.content_scripts[0].all_frames, true);
    assert.ok(!m.permissions.includes('tabs'), 'no tabs permission');
    assert.ok(!m.host_permissions.includes('<all_urls>'));
    const files = [
      ...m.content_scripts[0].js,
      m.action.default_popup,
      m.options_ui.page,
      ...Object.values(m.icons),
      ...(m.background.scripts || [m.background.service_worker]),
    ];
    for (const f of files) assert.ok(existsSync(join(SRC, f)), `${target}: ${f}`);
  }
  assert.ok(manifestFor('chrome').background.service_worker);
  const ff = manifestFor('firefox');
  assert.ok(ff.background.scripts.at(-1).endsWith('background.js'));
  assert.match(ff.browser_specific_settings.gecko.id, /^[a-z0-9._-]+@[a-z0-9._-]+$/i);
  assert.deepEqual(ff.browser_specific_settings.gecko.data_collection_permissions, { required: ['none'] });
});
