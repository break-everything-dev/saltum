/*
 * Saltum Captions as a whole: the built script in a jsdom page with a
 * stand-in for the manager, the network and the clock. Real managers and
 * real media are in test/e2e/captions.test.mjs.
 */
import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { SCRIPTS, userscriptSource } from '../../scripts/build.mjs';
import { ass, playAnswer, vtt } from './captions-samples.mjs';

const SOURCE = userscriptSource(SCRIPTS.find((s) => s.file === 'saltum-captions.user.js'));
const settle = () => new Promise((r) => setTimeout(r, 5)); // lets promises finish
const MANIFESTS = 'https://www.crunchyroll.com/playback/v2/manifest/GDUB00001/static/majin/asset01';
const SIGNS_VIDEO = `${MANIFESTS}/enus/cenc/dash/manifest.mpd?accountid=1`;
const CLEAN_VIDEO = `${MANIFESTS}/clean/cenc/dash/manifest.mpd?accountid=1`;

const open = [];
afterEach(() => {
  while (open.length) open.pop().close();
});

/**
 * A page with the script running. `files(url)` answers downloads with text,
 * a status number, or null for "blocked".
 */
function start({ stored = {}, answer = playAnswer(), files = {}, manager = null, path = '/watch/GDUB00001/a-dub' } = {}) {
  const dom = new JSDOM('<!doctype html><body><div id="player"><video></video></div></body>', {
    url: `https://www.crunchyroll.com${path}`,
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  });
  const win = dom.window;
  open.push(win);
  let now = 1_000_000;
  win.Date.now = () => now;
  const intervals = new Map();
  let nextId = 1;
  win.setInterval = (fn, ms) => (intervals.set(nextId, { fn, ms }), nextId++);
  win.clearInterval = (id) => intervals.delete(id);
  let observer = null;
  win.PerformanceObserver = class {
    constructor(fn) {
      observer = fn;
    }
    observe() {}
  };
  const video = win.document.querySelector('video');
  const media = { currentTime: 0, duration: 66 };
  for (const k of Object.keys(media)) Object.defineProperty(video, k, { get: () => media[k] });
  win.Element.prototype.getBoundingClientRect = function box() {
    return { left: 0, top: 0, width: this === video ? 960 : 0, height: this === video ? 540 : 0 };
  };

  const texts = { 'cc.vtt': vtt, 'signs.ass': ass(), ...files };
  const requests = [];
  win.fetch = async (url) => {
    requests.push(String(url));
    const body = /\/play$/.test(url) ? JSON.stringify(typeof answer === 'function' ? answer(url) : answer) : texts[new URL(url).pathname.slice(1)];
    if (body == null) throw new TypeError('blocked');
    const respond = () => ({ ok: typeof body === 'string', status: typeof body === 'string' ? 200 : body, clone: respond, text: async () => body });
    return respond();
  };
  const pageFetch = win.fetch;
  if (manager) win.GM_xmlhttpRequest = manager;

  const store = { ...stored };
  let menu = [];
  win.GM_getValue = (k, d) => (k in store ? structuredClone(store[k]) : d);
  win.GM_setValue = (k, v) => void (store[k] = structuredClone(v));
  win.GM_registerMenuCommand = (label, fn, options) => (menu.push({ id: nextId, label, fn, title: options.title }), nextId++);
  win.GM_unregisterMenuCommand = (id) => void (menu = menu.filter((m) => m.id !== id));
  win.GM_addValueChangeListener = () => 1;
  const alerts = [];
  win.alert = (text) => alerts.push(text);
  win.eval(SOURCE);

  const t = {
    win,
    media,
    store,
    requests,
    alerts,
    pageFetch,
    /** Let `ms` pass: the script's timers run, promises settle. */
    async wait(ms = 500) {
      now += ms;
      for (const { fn } of [...intervals.values()]) fn();
      await settle();
      for (const { fn } of [...intervals.values()]) fn();
    },
    timers: () => intervals.size,
    loaded: (...urls) => observer({ getEntries: () => urls.map((name) => ({ name })) }),
    /** The player opens an episode with this video. */
    async play(manifest = SIGNS_VIDEO, id = 'GDUB00001') {
      await win.fetch(`https://www.crunchyroll.com/playback/v4/${id}/web/chrome/play`);
      await settle();
      this.loaded(manifest);
      await this.wait();
    },
    async at(seconds) {
      media.currentTime = seconds;
      await this.wait(50);
      return this.text();
    },
    text() {
      const host = win.document.querySelector('saltum-captions');
      return host ? [...host.shadowRoot.querySelectorAll('.row')].map((r) => r.textContent).join(' / ') : null;
    },
    entry: (start) => menu.find((m) => m.label.startsWith(start)),
    status: () => (menu.find((m) => m.label.startsWith('ℹ️')) || {}).label,
    menu: () => menu.map((m) => m.label),
  };
  return t;
}

test('"English" chosen: captions in time with the episode, over the player, and only its own files requested', async () => {
  const t = start();
  assert.equal(t.status(), 'ℹ️ This episode: none is playing here yet');
  await t.play();
  assert.equal(t.status(), 'ℹ️ This episode: captions added');
  assert.equal(await t.at(2), '', 'the opener: the episode has not started');
  assert.equal(await t.at(7.6), 'Turn left at the bookshop.');
  assert.equal(await t.at(15.6), '', 'between captions');
  assert.equal(await t.at(18), '[door creaks] / I know this place.');
  assert.equal(t.win.document.querySelector('saltum-captions').parentElement.id, 'player');
  assert.deepEqual(t.requests.slice(1), ['https://files.crunchyrollcdn.com/cc.vtt?t=1', 'https://files.crunchyrollcdn.com/signs.ass?t=1']);
});

test('the page gets the very answer its own request got', async () => {
  const t = start();
  const answer = await t.win.fetch('https://www.crunchyroll.com/playback/v4/GDUB00001/web/chrome/play');
  assert.deepEqual(JSON.parse(await answer.text()), playAnswer());
  await assert.rejects(t.win.fetch('https://www.crunchyroll.com/missing'), /blocked/);
});

test('"English [CC]" chosen: nothing drawn, nothing downloaded, and the menu says what to choose', async () => {
  const t = start();
  await t.play(CLEAN_VIDEO);
  assert.equal(await t.at(8), null);
  assert.equal(t.requests.length, 1);
  assert.equal(t.status(), 'ℹ️ This episode: choose "English" in the player, without [CC]');
  t.loaded(SIGNS_VIDEO); // and then "English" is chosen
  await t.wait();
  assert.equal(await t.at(8), 'Turn left at the bookshop.');
  t.loaded(CLEAN_VIDEO); // and [CC] again
  await t.wait();
  assert.equal(await t.at(8), null);
});

test('the next episode, loaded ahead: the current captions stay until the page moves on', async () => {
  const next = playAnswer({
    captions: { 'en-US': { url: 'https://files.crunchyrollcdn.com/next.vtt?t=9' } },
    hardSubs: { 'en-US': { url: SIGNS_VIDEO.replaceAll('GDUB00001', 'GDUB00009') } },
    stitchedElements: [],
    versions: [{ guid: 'GDUB00009' }],
  });
  const t = start({
    answer: (url) => (url.includes('GDUB00009') ? next : playAnswer()),
    files: { 'next.vtt': vtt.replace('Turn left at the bookshop.', 'Previously, at the bookshop.') },
  });
  await t.play();
  await t.play(SIGNS_VIDEO.replaceAll('GDUB00001', 'GDUB00009'), 'GDUB00009');
  assert.equal(await t.at(8), 'Turn left at the bookshop.');
  t.win.history.pushState({}, '', '/watch/GDUB00009/next');
  await t.wait();
  await t.wait();
  assert.equal(await t.at(3), 'Previously, at the bookshop.', 'and no opener in this one');
});

test('an ad in the same player gets no captions', async () => {
  const t = start();
  await t.play();
  t.media.duration = 20;
  await t.wait();
  assert.equal(await t.at(8), null);
  t.media.duration = 66;
  await t.wait();
  assert.equal(await t.at(8), 'Turn left at the bookshop.');
});

test('signs file closed to pages: the manager fetches it; unavailable altogether: captions without it', async () => {
  const asked = [];
  const manager = (r) => {
    asked.push([r.url, r.anonymous]);
    r.onload({ status: 200, responseText: ass() });
  };
  const t = start({ files: { 'signs.ass': null }, manager });
  await t.play();
  assert.deepEqual(asked, [['https://files.crunchyrollcdn.com/signs.ass?t=1', true]]);
  t.entry('ℹ️').fn();
  assert.match(t.alerts[0], /Captions: 4, signs: 1/);

  const without = start({ files: { 'signs.ass': 403 }, manager: (r) => r.onload({ status: 403, responseText: '' }) });
  await without.play();
  assert.equal(await without.at(8), 'Turn left at the bookshop.');
});

test('the manager is never asked for an address outside Crunchyroll', async () => {
  const asked = [];
  const answer = playAnswer({ captions: { 'en-US': { url: 'https://crunchyroll.com.example.org/cc.vtt' } } });
  const t = start({ answer, files: { 'cc.vtt': null }, manager: (r) => asked.push(r.url) });
  await t.play();
  assert.ok(!asked.some((u) => u.includes('example.org')), asked.join());
  assert.match(t.status(), /couldn't load the captions/);
});

test('captions that fail to load are tried three times, then left, and the menu says why', async () => {
  const t = start({ files: { 'cc.vtt': 403 }, manager: (r) => r.onload({ status: 403, responseText: '' }) });
  await t.play();
  for (let i = 0; i < 8; i++) await t.wait(6000);
  assert.equal(t.requests.filter((u) => u.includes('cc.vtt')).length, 3);
  assert.equal(t.status(), "ℹ️ This episode: couldn't load the captions (HTTP 403)");
  assert.equal(await t.at(8), null);
});

test('not seen which video is playing: captions after a while, unless the player writes its own', async () => {
  const t = start();
  await t.win.fetch('https://www.crunchyroll.com/playback/v4/GDUB00001/web/chrome/play');
  await settle();
  await t.wait();
  assert.equal(await t.at(8), null, 'waits to see');
  await t.wait(6000);
  assert.equal(await t.at(8), 'Turn left at the bookshop.');
  t.win.document.getElementById('player').insertAdjacentHTML('beforeend', '<div><ul><li>Turn left at the bookshop.</li></ul></div>');
  assert.equal(await t.at(18), '');
});

test('nothing to add: Japanese audio, no [CC], or subtitles with the spoken lines', async () => {
  const japanese = start({ answer: playAnswer({ audioLocale: 'ja-JP' }) });
  await japanese.play();
  assert.equal(japanese.status(), 'ℹ️ This episode: its subtitles already have the spoken lines');

  const none = start({ answer: playAnswer({ captions: {} }) });
  await none.play();
  assert.equal(none.status(), 'ℹ️ This episode: Crunchyroll has no English [CC] for it');

  const clock = (s) => `0:${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}.00`;
  const times = Array.from({ length: 30 }, (_, i) => i * 2);
  const full = start({
    files: {
      'cc.vtt': `WEBVTT\n\n${times.map((s) => `0${clock(s)}0 --> 0${clock(s + 1)}0\nLine ${s}`).join('\n\n')}`,
      'signs.ass': ass(times.map((s) => `Dialogue: 0,${clock(s)},${clock(s + 1)},Default,,0,0,0,,Line ${s}`).join('\n')),
    },
  });
  await full.play();
  assert.equal(full.status(), 'ℹ️ This episode: its subtitles already have the spoken lines');
  assert.equal(await full.at(5.6), null);
});

test('the menu: switch, size and details', async () => {
  const t = start();
  await t.play();
  assert.deepEqual(t.menu(), ['✅ Add captions to the translated signs', '🔠 Text size: normal (change to large)', 'ℹ️ This episode: captions added']);
  await t.at(8);
  const size = () => parseFloat(t.win.document.querySelector('saltum-captions').shadowRoot.querySelector('.picture').style.fontSize);
  assert.equal(size(), 28.1);
  t.entry('🔠').fn();
  await t.wait();
  assert.equal(size(), 36.7);
  assert.equal(t.store.settings.size, 'large');
  assert.equal(await t.at(8), 'Turn left at the bookshop.');
  t.entry('✅').fn();
  assert.equal(t.text(), null, 'gone at once');
  assert.equal(t.timers(), 0, 'and nothing keeps running');
  assert.deepEqual(t.menu(), ['⬜ Add captions to the translated signs', '🔠 Text size: large (change to small)']);
  t.entry('⬜').fn();
  await t.wait();
  await t.wait();
  assert.equal(await t.at(8), 'Turn left at the bookshop.', 'back again');
  t.entry('ℹ️').fn();
  assert.match(t.alerts[0], /Audio: en-US\nSubtitles in the picture: en-US\nCaptions: 4, signs: 1\nEpisode starts at: 5.5 s/);
  assert.ok(!/https?:|token|GDUB/.test(t.alerts[0]), 'nothing private in it');
});

test('switched off from the start: the page is not touched', () => {
  const t = start({ stored: { settings: { enabled: false } } });
  assert.equal(t.win.fetch, t.pageFetch);
  assert.equal(t.timers(), 0);
});

test('started after the player: says so', async () => {
  const t = start();
  t.loaded('https://www.crunchyroll.com/playback/v4/GDUB00001/web/chrome/play', SIGNS_VIDEO);
  await t.wait();
  assert.equal(t.status(), 'ℹ️ This episode: started after the player; reload the page');
});

test('adds nothing to the page itself', () => {
  const { win } = start();
  assert.equal(win.Saltum, undefined);
});
