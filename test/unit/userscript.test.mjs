import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { userscriptSource, SCRIPTS } from '../../scripts/build.mjs';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, SRC } from './helpers.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Each run() starts the engine's timers; close the windows so they stop.
const open = [];
afterEach(() => {
  while (open.length) open.pop().close();
});

/** jsdom page with a fake userscript manager, running the built bundle. */
function run(url, stored = {}, tweak = () => {}) {
  const dom = new JSDOM('<!doctype html><html><body><video></video></body></html>', { url, runScripts: 'outside-only', pretendToBeVisual: true });
  const win = dom.window;
  open.push(win);
  // jsdom has no layout: give every element a real-looking box.
  win.Element.prototype.getBoundingClientRect = () => ({ left: 10, top: 10, right: 110, bottom: 50, width: 100, height: 40 });
  const store = { ...stored };
  const menu = new Map();
  let nextId = 1;
  win.GM_getValue = (k, d) => (k in store ? JSON.parse(JSON.stringify(store[k])) : d);
  win.GM_setValue = (k, v) => {
    store[k] = JSON.parse(JSON.stringify(v));
  };
  win.GM_registerMenuCommand = (label, fn, options) => {
    const id = nextId++;
    menu.set(id, { label, fn, title: options && options.title });
    return id;
  };
  win.GM_unregisterMenuCommand = (id) => menu.delete(id);
  win.GM_addValueChangeListener = () => 1;
  tweak(win);
  win.eval(userscriptSource());
  return { win, doc: win.document, store, menu };
}

test('bundle lists only existing files, has metadata and leaks nothing', () => {
  for (const f of SCRIPTS[0].sources) assert.ok(existsSync(join(SRC, f)), f);
  const src = userscriptSource();
  assert.match(src, /^\/\/ ==UserScript==/);
  assert.match(src, /@match\s+\*:\/\/\*\.netflix\.com\/\*/);
  assert.match(src, /@grant\s+GM_getValue/);
  const { win } = run('https://www.netflix.com/watch/1');
  assert.equal(win.Saltum, undefined, 'no namespace on the page window');
});

test('presses Skip Intro on Netflix, shows the note and counts it', async () => {
  const { doc, store } = run('https://www.netflix.com/watch/1');
  let clicks = 0;
  const btn = doc.createElement('button');
  btn.dataset.uia = 'player-skip-intro';
  btn.textContent = 'Skip Intro';
  btn.addEventListener('click', () => clicks++);
  doc.body.append(btn);
  await sleep(600);
  assert.equal(clicks, 1);
  assert.ok(doc.querySelector('saltum-toast'), 'toast shown');
  await sleep(1700);
  assert.equal(store.stats.counts.intro, 1);
});

test('menu toggles settings; a switched-off category is left alone', async () => {
  const { doc, store, menu } = run('https://www.netflix.com/watch/1');
  const labels = [...menu.values()].map((m) => m.label);
  assert.ok(labels.includes('✅ Saltum is on'), labels.join(' | '));
  assert.ok(labels.includes('✅ Saltum on Netflix'));
  assert.ok(labels.includes('⬜ Answer "Are you still watching?" (Netflix only)'));
  assert.ok(labels.includes('⏱ Wait before pressing: none (change to 1 s)'));
  assert.equal(labels.length, 11, 'one entry per setting, no duplicates');
  [...menu.values()].find((m) => m.label === '✅ Skip recap').fn();
  assert.equal(store.settings.categories.recap, false);
  assert.ok([...menu.values()].some((m) => m.label === '⬜ Skip recap'), 'menu rebuilt');
  [...menu.values()].find((m) => m.label.startsWith('⏱')).fn();
  assert.equal(store.settings.delayMs, 1000);
  assert.ok([...menu.values()].some((m) => m.label === '⏱ Wait before pressing: 1 s (change to 2 s)'));
  let clicks = 0;
  const btn = doc.createElement('button');
  btn.dataset.uia = 'player-skip-recap';
  btn.textContent = 'Skip Recap';
  btn.addEventListener('click', () => clicks++);
  doc.body.append(btn);
  await sleep(600);
  assert.equal(clicks, 0);
});

test('pages added as user matches work as custom sites (text matching)', async () => {
  const { doc } = run('http://192.0.2.20:8080/web/index.html');
  let clicks = 0;
  const btn = doc.createElement('button');
  btn.className = 'skip-button';
  btn.textContent = 'Skip Intro';
  btn.addEventListener('click', () => clicks++);
  doc.body.append(btn);
  await sleep(1300); // the text matcher waits for the video check on the poll
  assert.equal(clicks, 1);
});

test('stored settings are respected (master switch off)', async () => {
  const { doc } = run('https://www.netflix.com/watch/1', { settings: { enabled: false } });
  let clicks = 0;
  const btn = doc.createElement('button');
  btn.dataset.uia = 'player-skip-intro';
  btn.textContent = 'Skip Intro';
  btn.addEventListener('click', () => clicks++);
  doc.body.append(btn);
  await sleep(600);
  assert.equal(clicks, 0);
});

test('switching a self-added site off from the menu', async () => {
  const { doc, store, menu } = run('http://192.0.2.20:8080/web/index.html');
  const entry = [...menu.values()].find((m) => m.label === '✅ Saltum on 192.0.2.20');
  assert.ok(entry, [...menu.values()].map((m) => m.label).join(' | '));
  entry.fn();
  assert.deepEqual(store.settings.disabledSites, ['http://192.0.2.20']);
  let clicks = 0;
  const btn = doc.createElement('button');
  btn.textContent = 'Skip Intro';
  btn.addEventListener('click', () => clicks++);
  doc.body.append(btn);
  await sleep(1300);
  assert.equal(clicks, 0);
});

test('Apple TV+: closed shadow roots are made readable at document start', async () => {
  const { win, doc } = run('https://tv.apple.com/us/episode/x');
  // The page builds its player after the script started.
  const host = doc.createElement('amp-player');
  doc.body.append(host);
  const sr = host.attachShadow({ mode: 'closed' });
  assert.equal(host.shadowRoot, sr, 'same root, now reachable');
  sr.innerHTML = '<div role="button" tabindex="0">Skip Intro</div>';
  let clicks = 0;
  sr.querySelector('div').addEventListener('click', () => clicks++);
  await sleep(1300);
  assert.equal(clicks, 1);
  assert.equal(win.Element.prototype.attachShadow.name, 'attachShadow');
});

test('other sites keep closed shadow roots closed', () => {
  const { doc } = run('https://www.netflix.com/watch/1');
  const host = doc.createElement('x-player');
  doc.body.append(host);
  host.attachShadow({ mode: 'closed' });
  assert.equal(host.shadowRoot, null);
});

test('Amazon product pages: nothing in the menu until the Prime Video player is there', async () => {
  const { doc, menu } = run('https://www.amazon.com/Some-Gadget/dp/B000000000');
  assert.equal(menu.size, 0, 'no entries on a shopping page');
  const player = doc.createElement('div');
  player.className = 'webPlayerSDKContainer';
  doc.body.append(player);
  await sleep(1200); // it looks once a second
  assert.ok([...menu.values()].some((m) => m.label.includes('Prime Video')), 'entries once the player is open');
  let clicks = 0;
  const btn = doc.createElement('button');
  btn.className = 'atvwebplayersdk-skipelement-button';
  btn.textContent = 'Skip Intro';
  btn.addEventListener('click', () => {
    clicks++;
    btn.remove();
  });
  player.append(btn);
  await sleep(1500);
  assert.equal(clicks, 1, 'and it works there');
});

test('switched off, the menu stays on Amazon pages so Saltum can be switched back on', () => {
  const { menu } = run('https://www.amazon.com/Some-Gadget/dp/B000000000', { settings: { enabled: false } });
  assert.ok(menu.size > 0);
});

test('Apple TV+: switched off, everywhere or just there, Saltum leaves the page alone', () => {
  for (const settings of [{ enabled: false }, { sites: { appletv: false } }]) {
    const { win, doc } = run('https://tv.apple.com/us/episode/x', { settings });
    const host = doc.createElement('amp-player');
    doc.body.append(host);
    host.attachShadow({ mode: 'closed' });
    assert.equal(host.shadowRoot, null, JSON.stringify(settings));
    const plain = new JSDOM('').window;
    assert.equal(win.Element.prototype.attachShadow.toString(), plain.Element.prototype.attachShadow.toString(), 'attachShadow untouched');
    plain.close();
  }
});

test('Apple TV+: other switches do not matter', () => {
  const { doc } = run('https://tv.apple.com/us/episode/x', { settings: { sites: { netflix: false }, toast: false } });
  const host = doc.createElement('amp-player');
  doc.body.append(host);
  host.attachShadow({ mode: 'closed' });
  assert.ok(host.shadowRoot);
});

test('every menu entry has a tooltip that says more than its label', () => {
  const { menu } = run('https://www.netflix.com/watch/1');
  for (const { label, title } of menu.values()) assert.ok(title && title.length > 25, `${label}: ${title}`);
});

test('the menu still works in a manager that does not take options', () => {
  const { win, menu } = run('https://www.netflix.com/watch/1', {}, (w) => {
    const register = w.GM_registerMenuCommand;
    w.GM_registerMenuCommand = (label, fn, options) => {
      if (options !== undefined) throw new TypeError('expected a string');
      return register(label, fn);
    };
  });
  assert.equal(menu.size, 11);
  assert.ok(win);
});

test('every built file carries the licence and says it is not affiliated', () => {
  for (const script of SCRIPTS) {
    const src = userscriptSource(script);
    const plain = src.replace(/^ \* ?/gm, '');
    assert.ok(plain.includes(readFileSync(join(ROOT, 'LICENSE'), 'utf8').trim()), 'the whole MIT notice');
    assert.match(src, /Not affiliated with any streaming service/);
    assert.ok(src.indexOf('==/UserScript==') < src.indexOf('MIT License'), 'after the metadata block, which must come first');
  }
});
