import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, makeEngine, clickCounter } from './helpers.mjs';
import { LANGUAGES } from './languages.mjs';

function setup(html, url) {
  const win = makeWindow(`<!doctype html><html><body>${html}</body></html>`, url ? { url } : undefined);
  return { win, doc: win.document, S: win.Saltum };
}

const netflix = (S) => S.sites.byId('netflix');

// ---------- basic pressing ----------

test('presses Netflix Skip Intro once, after the settle time', () => {
  const { win, doc, S } = setup('<button data-uia="player-skip-intro">Skip Intro</button>');
  const btn = doc.querySelector('button');
  const clicks = clickCounter(btn);
  const t = makeEngine(win, netflix(S));
  assert.equal(t.scan(), null, 'not before the settle time');
  assert.equal(clicks.n, 0);
  t.advance(200);
  const cand = t.scan();
  assert.equal(cand?.category, 'intro');
  assert.equal(clicks.n, 1);
  assert.equal(t.skips.length, 1);
  assert.equal(t.skips[0].source, 'rule');
  // Scanning again straight away doesn't press it again.
  t.advance(100);
  t.scan();
  assert.equal(clicks.n, 1);
});

test('Netflix recap, preplay, next episode and still watching', () => {
  const cases = [
    ['player-skip-recap', 'recap'],
    ['player-skip-preplay', 'recap'],
    ['next-episode-seamless-button', 'nextEpisode'],
    ['next-episode-seamless-button-draining', 'nextEpisode'],
    ['interrupt-autoplay-continue', 'stillWatching'],
  ];
  for (const [uia, category] of cases) {
    const { win, doc, S } = setup(`<button data-uia="${uia}">Whatever text</button>`);
    const clicks = clickCounter(doc.querySelector('button'));
    const t = makeEngine(win, netflix(S));
    assert.equal(t.settleAndScan()?.category, category, uia);
    assert.equal(clicks.n, 1, uia);
  }
});

test('Netflix "Watch credits" and the control-bar next button are never pressed', () => {
  const { win, doc, S } = setup(`
    <button data-uia="watch-credits-seamless-button">Watch Credits</button>
    <button data-uia="control-next" aria-label="Next Episode"></button>
    <video></video>`);
  const counters = [...doc.querySelectorAll('button')].map(clickCounter);
  const t = makeEngine(win, netflix(S));
  t.settleAndScan();
  t.advance(20000);
  t.scan();
  assert.deepEqual(counters.map((c) => c.n), [0, 0]);
});

// ---------- settings ----------

test('respects categories, the master switch and the delay', () => {
  {
    const { win, doc, S } = setup('<button data-uia="player-skip-intro">Skip Intro</button>');
    const clicks = clickCounter(doc.querySelector('button'));
    const t = makeEngine(win, netflix(S), { config: { categories: { intro: false } } });
    t.settleAndScan();
    assert.equal(clicks.n, 0, 'category off');
  }
  {
    const { win, doc, S } = setup('<button data-uia="player-skip-intro">Skip Intro</button>');
    const clicks = clickCounter(doc.querySelector('button'));
    const t = makeEngine(win, netflix(S), { config: { enabled: false } });
    t.settleAndScan();
    assert.equal(clicks.n, 0, 'master off');
    t.cfg.enabled = true;
    t.settleAndScan();
    assert.equal(clicks.n, 1, 'works once switched back on');
  }
  {
    const { win, doc, S } = setup('<button data-uia="player-skip-intro">Skip Intro</button>');
    const clicks = clickCounter(doc.querySelector('button'));
    const t = makeEngine(win, netflix(S), { config: { delayMs: 2000 } });
    t.scan();
    t.advance(1500);
    t.scan();
    assert.equal(clicks.n, 0, 'still waiting');
    t.advance(700);
    t.scan();
    assert.equal(clicks.n, 1, 'pressed after the delay');
  }
});

// ---------- visibility ----------

test('hidden, disabled or unclickable buttons are left alone', () => {
  const variants = [
    'style="display:none"',
    'style="visibility:hidden"',
    'style="opacity:0"',
    'hidden',
    'disabled',
    'aria-disabled="true"',
    'style="pointer-events:none"',
    'data-zero',
    'data-offscreen',
  ];
  for (const attrs of variants) {
    const { win, doc, S } = setup(`<button data-uia="player-skip-intro" ${attrs}>Skip Intro</button>`);
    const clicks = clickCounter(doc.querySelector('button'));
    const t = makeEngine(win, netflix(S));
    t.settleAndScan();
    assert.equal(clicks.n, 0, attrs);
  }
  // Hidden by an ancestor, and inert.
  for (const wrap of ['<div style="display:none">', '<div style="opacity:0">', '<div inert>']) {
    const { win, doc, S } = setup(`${wrap}<button data-uia="player-skip-intro">Skip Intro</button></div>`);
    const clicks = clickCounter(doc.querySelector('button'));
    makeEngine(win, netflix(S)).settleAndScan();
    assert.equal(clicks.n, 0, wrap);
  }
});

test('a button that fades in is pressed once it is visible', () => {
  const { win, doc, S } = setup('<button data-uia="player-skip-intro" style="opacity:0">Skip Intro</button>');
  const btn = doc.querySelector('button');
  const clicks = clickCounter(btn);
  const t = makeEngine(win, netflix(S));
  t.settleAndScan();
  assert.equal(clicks.n, 0);
  btn.style.opacity = '0.4';
  t.scan(); // first seen usable now
  assert.equal(clicks.n, 0, 'settle time restarts when it becomes visible');
  t.advance(200);
  t.scan();
  assert.equal(clicks.n, 1);
});

// ---------- retries and cooldowns ----------

test('retries a button that survives the click, at most three times', () => {
  const { win, doc, S } = setup('<button data-uia="player-skip-intro">Skip Intro</button>');
  const btn = doc.querySelector('button');
  const clicks = clickCounter(btn);
  const t = makeEngine(win, netflix(S));
  t.settleAndScan();
  assert.equal(clicks.n, 1);
  t.advance(500);
  t.scan();
  assert.equal(clicks.n, 1, 'too soon to retry');
  t.advance(800);
  t.scan();
  assert.equal(clicks.n, 2, 'second attempt');
  assert.ok(clicks.events.includes('mousedown'), 'retry uses a full mouse sequence');
  for (let i = 0; i < 5; i++) {
    t.advance(1300);
    t.scan();
  }
  assert.equal(clicks.n, 3, 'gives up after three attempts');
  assert.equal(t.skips.length, 1, 'counted once');
});

test('next episode: pressed once, never retried, never twice for the same episode', () => {
  const { win, doc, S } = setup('<button data-uia="next-episode-seamless-button">Next Episode</button>');
  let btn = doc.querySelector('button');
  const first = clickCounter(btn);
  const t = makeEngine(win, netflix(S));
  t.settleAndScan();
  assert.equal(first.n, 1);
  t.advance(5000);
  t.scan();
  assert.equal(first.n, 1, 'no retry for next episode');
  // Hidden and shown again: the same element is never pressed twice.
  btn.style.display = 'none';
  t.scan();
  btn.style.display = '';
  t.advance(20000);
  t.settleAndScan();
  assert.equal(first.n, 1, 'same element, still once');
  // The player re-renders a fresh button on the same episode, much later.
  btn.remove();
  doc.body.insertAdjacentHTML('beforeend', '<button data-uia="next-episode-seamless-button">Next Episode</button>');
  btn = doc.querySelector('button');
  const second = clickCounter(btn);
  t.advance(60000);
  t.settleAndScan();
  assert.equal(second.n, 0, 'the same episode never skips twice');
  // The next episode is a different page (and video): its end card is fine.
  win.history.pushState({}, '', '/watch/2');
  t.advance(1000);
  t.settleAndScan();
  assert.equal(second.n, 1);
});

test('a reused element (Prime: intro now, recap later) is pressed each time it shows', () => {
  const { win, doc, S } = setup('<button class="atvwebplayersdk-skipelement-button">Skip Intro</button>');
  const btn = doc.querySelector('button');
  const clicks = clickCounter(btn);
  const t = makeEngine(win, S.sites.byId('primevideo'));
  assert.equal(t.settleAndScan()?.category, 'intro');
  btn.style.display = 'none';
  t.advance(1300);
  t.scan();
  t.advance(60000);
  btn.textContent = 'Skip Recap';
  btn.style.display = '';
  assert.equal(t.settleAndScan()?.category, 'recap');
  assert.equal(clicks.n, 2);
  assert.deepEqual(t.skips.map((s) => s.category), ['intro', 'recap']);
});

// ---------- site rules ----------

test('Prime Video: auto rules classify by text, fall back to intro, skip ads', () => {
  const prime = (html) => {
    const { win, doc, S } = setup(html);
    const t = makeEngine(win, S.sites.byId('primevideo'));
    return { t, doc };
  };
  {
    const { t } = prime('<button class="atvwebplayersdk-skipelement-button">Saltar resumen</button>');
    assert.equal(t.settleAndScan()?.category, 'recap');
  }
  {
    const { t } = prime('<button class="atvwebplayersdk-skipelement-button">Ugrás</button>');
    assert.equal(t.settleAndScan()?.category, 'intro', 'unknown language falls back');
  }
  {
    const { t, doc } = prime('<button class="atvwebplayersdk-skipelement-button">Skip Ad</button>');
    const clicks = clickCounter(doc.querySelector('button'));
    t.settleAndScan();
    assert.equal(clicks.n, 0, 'ads are excluded even via auto rules');
  }
  {
    const { t, doc } = prime('<div class="nextup-card"><span>Next up: S1 E3 The Return</span><div class="atvwebplayersdk-nextupcard-button" role="button">Play</div></div><button id="atvwebplayersdk-next-episode-button">Next</button>');
    const [card, bar] = [...doc.querySelectorAll('[role=button], button')].map(clickCounter);
    assert.equal(t.settleAndScan()?.category, 'nextEpisode');
    assert.equal(card.n, 1);
    assert.equal(bar.n, 0);
  }
});

test('Disney+: nested shadow roots (skip-overlay >>> skip-button >>> button)', () => {
  const { win, doc, S } = setup('<skip-overlay></skip-overlay><up-next-lite-v1></up-next-lite-v1>');
  const overlay = doc.querySelector('skip-overlay').attachShadow({ mode: 'open' });
  const skipButton = doc.createElement('skip-button');
  overlay.append(skipButton);
  const inner = skipButton.attachShadow({ mode: 'open' });
  inner.innerHTML = '<button>Skip Recap</button>';
  const clicks = clickCounter(inner.querySelector('button'));
  const t = makeEngine(win, S.sites.byId('disneyplus'));
  assert.equal(t.settleAndScan()?.category, 'recap');
  assert.equal(clicks.n, 1);
});

test('closed shadow roots are reached through the browser API', () => {
  const { win, doc, S } = setup('<player-ui></player-ui><video></video>');
  const host = doc.querySelector('player-ui');
  const closed = host.attachShadow({ mode: 'closed' });
  closed.innerHTML = '<div role="button">Skip Intro</div>';
  const clicks = clickCounter(closed.querySelector('div'));
  const custom = S.sites.CUSTOM_SITE;
  const withoutApi = makeEngine(win, custom);
  withoutApi.settleAndScan();
  assert.equal(clicks.n, 0, 'invisible without the API');
  const domApi = { openOrClosedShadowRoot: (el) => (el === host ? closed : null) };
  const t = makeEngine(win, custom, { domApi });
  assert.equal(t.settleAndScan()?.category, 'intro');
  assert.equal(clicks.n, 1);
});

test('Crunchyroll skip button (aria-label on a button with an icon)', () => {
  const { win, doc, S } = setup(
    '<video></video><button aria-label="Skip Credits"><svg data-testid="skip-intro-icon"></svg><span>SKIP</span></button><button data-testid="next-episode-button" aria-label="Next Episode"></button>',
    'https://static.crunchyroll.com/vilos-v2/web/vilos/player.html'
  );
  const [skip, next] = [...doc.querySelectorAll('button')].map(clickCounter);
  const t = makeEngine(win, S.sites.byId('crunchyroll'));
  assert.equal(t.settleAndScan()?.category, 'credits');
  assert.equal(skip.n, 1);
  t.advance(30000);
  t.scan();
  assert.equal(next.n, 0, "the player's own next-episode control is never pressed");
});

test('an auto rule on a wrapper clicks the button inside it', () => {
  const { win, doc, S } = setup('<div data-testid="skipButton"><div role="button" tabindex="0">SKIP INTRO</div></div>');
  const inner = clickCounter(doc.querySelector('[role=button]'));
  const t = makeEngine(win, S.sites.byId('crunchyroll'));
  t.settleAndScan();
  assert.equal(inner.n, 1);
});

// ---------- generic text matcher ----------

test('generic matcher: needs a video, short text, and a real button', () => {
  const custom = (html) => {
    const { win, doc, S } = setup(html, 'http://192.0.2.20:8080/web/index.html');
    return { t: makeEngine(win, S.sites.CUSTOM_SITE), doc };
  };
  {
    const { t, doc } = custom('<video></video><button class="skip-button">Skip Intro</button>');
    const c = clickCounter(doc.querySelector('button'));
    assert.equal(t.settleAndScan()?.source, 'text');
    assert.equal(c.n, 1);
  }
  {
    const { t, doc } = custom('<button class="skip-button">Skip Intro</button>');
    const c = clickCounter(doc.querySelector('button'));
    t.settleAndScan();
    assert.equal(c.n, 0, 'no video, no generic matching');
  }
  {
    const { t, doc } = custom('<video></video><button>Skip intro and recap segments automatically for all your shows</button>');
    const c = clickCounter(doc.querySelector('button'));
    t.settleAndScan();
    assert.equal(c.n, 0, 'long labels are not player buttons');
  }
  for (const attrs of ['role="switch"', 'role="checkbox"', 'role="menuitem"', 'aria-checked="true"', 'aria-pressed="false"']) {
    const { t, doc } = custom(`<video></video><div tabindex="0" ${attrs}>Skip Intro</div>`);
    const c = clickCounter(doc.querySelector('div'));
    t.settleAndScan();
    assert.equal(c.n, 0, attrs);
  }
  {
    const { t, doc } = custom('<video></video><label><input type="checkbox"> Skip intro</label>');
    const c = clickCounter(doc.querySelector('input'));
    t.settleAndScan();
    assert.equal(c.n, 0, 'settings checkboxes are left alone');
  }
});

test('generic matcher never presses next-episode or still-watching buttons', () => {
  const { win, doc, S } = setup(
    '<video></video><button>Next Episode</button><button>Continue watching</button><button>Play next</button><button>Skip</button>',
    'http://192.0.2.20/'
  );
  const counters = [...doc.querySelectorAll('button')].map(clickCounter);
  const t = makeEngine(win, S.sites.CUSTOM_SITE);
  t.settleAndScan();
  t.advance(20000);
  t.scan();
  assert.deepEqual(counters.map((c) => c.n), [0, 0, 0, 0]);
});

test('generic matcher prefers the innermost element', () => {
  const { win, doc, S } = setup('<video></video><div class="skip-container" role="button"><button class="skip-btn">Skip Intro</button></div>', 'http://192.0.2.20/');
  const outer = clickCounter(doc.querySelector('div'));
  const inner = clickCounter(doc.querySelector('button'));
  const t = makeEngine(win, S.sites.CUSTOM_SITE);
  t.settleAndScan();
  assert.equal(inner.n, 1);
  // The inner click bubbles to the wrapper once; the wrapper is not clicked separately.
  assert.equal(outer.n, 1);
});

test('generic matcher finds buttons in open shadow roots', () => {
  const { win, doc, S } = setup('<video></video><div id="host"></div>', 'https://tv.apple.com/');
  const sr = doc.getElementById('host').attachShadow({ mode: 'open' });
  sr.innerHTML = '<button>Skip Recap</button>';
  const c = clickCounter(sr.querySelector('button'));
  const t = makeEngine(win, S.sites.byId('appletv'));
  assert.equal(t.settleAndScan()?.category, 'recap');
  assert.equal(c.n, 1);
});

test('our own toast is never mistaken for a button', () => {
  const { win, doc, S } = setup('<video></video>', 'http://192.0.2.20/');
  S.toast.show(doc, 'Skipped intro');
  const t = makeEngine(win, S.sites.CUSTOM_SITE);
  assert.equal(t.settleAndScan(), null);
});

// ---------- extras ----------

test('reports the main video and its time before the press', () => {
  const { win, doc, S } = setup('<video id="small"></video><video id="main"></video><button data-uia="player-skip-intro">Skip Intro</button>');
  const main = doc.getElementById('main');
  Object.defineProperty(main, 'paused', { value: false });
  Object.defineProperty(main, 'currentTime', { value: 42, writable: true });
  const t = makeEngine(win, netflix(S));
  t.settleAndScan();
  assert.equal(t.skips[0].video, main);
  assert.equal(t.skips[0].before, 42);
});

test('a broken selector disables only that rule', () => {
  const { win, doc, S } = setup('<button data-uia="player-skip-intro">Skip Intro</button>');
  const site = { ...netflix(S), rules: [{ css: 'button:unknown-pseudo(x)', category: 'intro' }, ...netflix(S).rules] };
  const c = clickCounter(doc.querySelector('button'));
  const t = makeEngine(win, site);
  t.settleAndScan();
  assert.equal(c.n, 1);
});

test('toast goes inside the fullscreen element', () => {
  const { doc, S } = setup('<div id="player"></div>');
  const player = doc.getElementById('player');
  Object.defineProperty(doc, 'fullscreenElement', { configurable: true, get: () => player });
  const host = S.toast.show(doc, 'Skipped intro');
  assert.equal(host.parentNode, player);
  // A fullscreen <video> can't hold children: fall back to the body.
  const video = doc.createElement('video');
  doc.body.append(video);
  Object.defineProperty(doc, 'fullscreenElement', { configurable: true, get: () => video });
  const host2 = S.toast.show(doc, 'Skipped recap');
  assert.equal(host2.parentNode, doc.body);
  assert.equal(doc.querySelectorAll('saltum-toast').length, 1, 'one toast at a time');
});

// ---------- QA round 1 ----------

test('the text matcher never follows links to other pages', () => {
  const { win, doc, S } = setup(
    '<video></video><a href="/watch/other-title" data-x="nav">Skip the Intro</a><a href="#" role="button" class="skip">Skip Intro</a>',
    'https://www.hulu.com/watch/1'
  );
  const [nav, hash] = [...doc.querySelectorAll('a')].map(clickCounter);
  const t = makeEngine(win, S.sites.byId('hulu'));
  t.settleAndScan();
  assert.equal(nav.n, 0, 'navigation link left alone');
  assert.equal(hash.n, 1, 'a "#" link acting as a button is fine');
});

test('rewinding into a skipped intro lets you watch it; a later segment is still skipped', () => {
  const { win, doc, S } = setup('<video></video><button data-uia="player-skip-intro">Skip Intro</button>');
  const video = doc.querySelector('video');
  let time = 30;
  Object.defineProperty(video, 'currentTime', { get: () => time, set: (v) => (time = v) });
  Object.defineProperty(video, 'paused', { value: false });
  let btn = doc.querySelector('button');
  btn.addEventListener('click', () => {
    time = 95; // the player jumps past the intro
    btn.remove();
  });
  const t = makeEngine(win, netflix(S));
  t.settleAndScan();
  // Where the skip landed is read 1.5 s later.
  t.engine.memory.forEach((entry) => (entry.intro.after = 95));
  // The viewer goes back to 40 s; the player shows Skip Intro again.
  time = 40;
  t.advance(10000);
  doc.body.insertAdjacentHTML('beforeend', '<button data-uia="player-skip-intro">Skip Intro</button>');
  btn = doc.querySelector('button');
  const again = clickCounter(btn);
  t.settleAndScan();
  t.advance(5000);
  t.scan();
  assert.equal(again.n, 0, 'left alone: they went back to watch it');
  // Much later in the episode, another "Skip Intro" (a second segment) is fine.
  time = 900;
  t.advance(5000);
  t.scan();
  assert.equal(again.n, 1);
});

test('a skip that did not move the video can be tried again on a new button', () => {
  const { win, doc, S } = setup('<video></video><button data-uia="player-skip-intro">Skip Intro</button>');
  const video = doc.querySelector('video');
  let time = 30;
  Object.defineProperty(video, 'currentTime', { get: () => time });
  const btn = doc.querySelector('button');
  btn.addEventListener('click', () => btn.remove()); // the click "worked" but nothing moved
  const t = makeEngine(win, netflix(S));
  t.settleAndScan();
  t.engine.memory.forEach((entry) => (entry.intro.after = 31.5));
  time = 32;
  t.advance(4000);
  doc.body.insertAdjacentHTML('beforeend', '<button data-uia="player-skip-intro">Skip Intro</button>');
  const again = clickCounter(doc.querySelector('button'));
  t.settleAndScan();
  assert.equal(again.n, 1);
});

test('labels on icons and spans inside the real button', () => {
  const cases = [
    '<button class="skip-button"><span class="skip-button__label" style="pointer-events:none">Skip Intro</span></button>',
    '<button class="player-btn"><svg aria-label="Skip intro" style="pointer-events:none"></svg></button>',
    '<button class="player-btn"><img alt="Skip intro"></button>',
    '<span id="lbl">Skip Intro</span><button class="player-btn" aria-labelledby="lbl"></button>',
  ];
  for (const html of cases) {
    const { win, doc, S } = setup(`<video></video>${html}`, 'http://192.0.2.20/');
    const c = clickCounter(doc.querySelector('button'));
    const t = makeEngine(win, S.sites.CUSTOM_SITE);
    t.settleAndScan();
    assert.equal(c.n, 1, html);
  }
});

test('end cards: only the button that plays the next episode', () => {
  const { win, doc, S } = setup('<up-next-lite-v1></up-next-lite-v1>', 'https://www.disneyplus.com/play/x');
  const sr = doc.querySelector('up-next-lite-v1').attachShadow({ mode: 'open' });
  sr.innerHTML = '<div class="card"><p>Episode 5: The Return</p><button>Close</button><button>Back to series</button><button>Play</button></div>';
  const [close, back, play] = [...sr.querySelectorAll('button')].map(clickCounter);
  const t = makeEngine(win, S.sites.byId('disneyplus'));
  assert.equal(t.settleAndScan()?.category, 'nextEpisode');
  assert.deepEqual([close.n, back.n, play.n], [0, 0, 1]);
});

test('end cards recommending something else are left alone', () => {
  const { win, doc, S } = setup(
    '<div class="up-next"><p>Because you watched: A Different Movie</p><button data-testid="player-ux-up-next-button">Play</button></div>',
    'https://play.hbomax.com/video/watch/x'
  );
  const c = clickCounter(doc.querySelector('button'));
  const t = makeEngine(win, S.sites.byId('hbomax'));
  t.settleAndScan();
  assert.equal(c.n, 0);
});

test('a reused element with a new label waits like a new button', () => {
  const { win, doc, S } = setup('<button class="atvwebplayersdk-skipelement-button">Skip Credits</button>');
  const btn = doc.querySelector('button');
  const clicks = clickCounter(btn);
  const t = makeEngine(win, S.sites.byId('primevideo'), { config: { delayMs: 2000 } });
  t.scan();
  t.advance(2200);
  t.scan();
  assert.equal(clicks.n, 1);
  btn.textContent = 'Skip Recap'; // still visible, new prompt
  t.advance(1300);
  t.scan();
  assert.equal(clicks.n, 1, 'not a retry: it waits the full delay again');
  t.advance(2200);
  t.scan();
  assert.equal(clicks.n, 2);
  assert.deepEqual(t.skips.map((x) => x.category), ['credits', 'recap']);
});

test('Amazon pages: only where the Prime Video player is', () => {
  {
    const { win, doc, S } = setup('<video></video><button class="skip">Skip Intro</button>', 'https://www.amazon.com/Some-Gadget/dp/B000000000');
    const c = clickCounter(doc.querySelector('button'));
    makeEngine(win, S.sites.byId('primevideo')).settleAndScan();
    assert.equal(c.n, 0, 'a product page with a video');
  }
  {
    const { win, doc, S } = setup(
      '<div class="webPlayerSDKContainer"><video></video><button class="atvwebplayersdk-skipelement-button">Skip Intro</button></div>',
      'https://www.amazon.com/gp/video/detail/B000000000'
    );
    const c = clickCounter(doc.querySelector('button'));
    makeEngine(win, S.sites.byId('primevideo')).settleAndScan();
    assert.equal(c.n, 1, 'the Prime Video player');
  }
  {
    const { win, doc, S } = setup('<button class="atvwebplayersdk-skipelement-button">Skip Intro</button>', 'https://www.primevideo.com/detail/x');
    const c = clickCounter(doc.querySelector('button'));
    makeEngine(win, S.sites.byId('primevideo')).settleAndScan();
    assert.equal(c.n, 1, 'primevideo.com needs no guard');
  }
});

// ---------- QA round 2 ----------

test('rewind protection holds when the video length changes after the press', () => {
  const { win, doc, S } = setup('<video></video><button data-uia="player-skip-intro">Skip Intro</button>');
  const video = doc.querySelector('video');
  let time = 30;
  let duration = NaN; // unknown at first, as with some streams
  Object.defineProperty(video, 'currentTime', { get: () => time });
  Object.defineProperty(video, 'duration', { get: () => duration });
  const btn = doc.querySelector('button');
  btn.addEventListener('click', () => {
    time = 95;
    btn.remove();
  });
  const t = makeEngine(win, netflix(S));
  t.settleAndScan();
  t.engine.memory.forEach((entry) => (entry.intro.after = 95));
  duration = 1432.5;
  time = 40;
  t.advance(10000);
  doc.body.insertAdjacentHTML('beforeend', '<button data-uia="player-skip-intro">Skip Intro</button>');
  const again = clickCounter(doc.querySelector('button'));
  t.settleAndScan();
  assert.equal(again.n, 0);
});

test('end cards for a film called "Episode V" or a first episode are left alone', () => {
  for (const card of ['Up next: The Long Voyage: Episode V', 'Up next: Another Show S1 E1', 'Recommended for you: Some Show S2 E4']) {
    const { win, doc, S } = setup(
      `<div class="card"><p>${card}</p><div class="atvwebplayersdk-nextupcard-button" role="button">Play</div></div>`,
      'https://www.primevideo.com/detail/x'
    );
    const c = clickCounter(doc.querySelector('[role=button]'));
    makeEngine(win, S.sites.byId('primevideo')).settleAndScan();
    assert.equal(c.n, 0, card);
  }
});

test('only mutations that can reveal a button trigger a scan', () => {
  const { win, doc, S } = setup('<div class="progress"><div class="bar"></div></div><div class="controls"><button>Pause</button></div>');
  const t = makeEngine(win, netflix(S));
  const rec = (target, type = 'attributes') => ({ type, target });
  assert.equal(t.engine.isRelevant(rec(doc.querySelector('.bar'))), false, 'progress bar class churn');
  assert.equal(t.engine.isRelevant(rec(doc.querySelector('.controls'))), true, 'a container with a button');
  assert.equal(t.engine.isRelevant(rec(doc.querySelector('button'))), true);
  assert.equal(t.engine.isRelevant(rec(doc.querySelector('.bar'), 'childList')), true, 'new nodes always count');
});

// ---------- Crunchyroll: stuck at the very end after Skip Credits ----------

/**
 * A Crunchyroll player: a 24-minute video, the Skip Credits button and the
 * player's own next-episode control. `jumpTo` is where pressing Skip
 * Credits sends the video.
 */
function crunchyroll({ jumpTo, duration = 1440, at = 1350 } = {}) {
  const { win, doc, S } = setup(
    `<video></video>
     <button data-testid="next-episode-button" aria-label="Next Episode"></button>
     <button aria-label="Skip Credits"><svg data-testid="skip-intro-icon"></svg>SKIP</button>`,
    'https://www.crunchyroll.com/watch/GTEST/episode-5'
  );
  const video = doc.querySelector('video');
  const player = { time: at, duration, ended: false };
  Object.defineProperty(video, 'currentTime', { get: () => player.time, set: (v) => (player.time = v) });
  Object.defineProperty(video, 'duration', { get: () => player.duration });
  Object.defineProperty(video, 'ended', { get: () => player.ended });
  const [next, skip] = [...doc.querySelectorAll('button')];
  const nextClicks = clickCounter(next);
  skip.addEventListener('click', () => {
    player.time = jumpTo;
    skip.remove();
  });
  const t = makeEngine(win, S.sites.byId('crunchyroll'));
  return { win, doc, t, player, nextClicks };
}

/** Let `ms` pass, looking once a second like the real timer does. */
function lookFor(t, ms) {
  const results = [];
  for (let passed = 0; passed < ms; passed += 1000) {
    t.advance(1000);
    results.push(t.engine.checkStuckEnd());
  }
  return results;
}

test('Crunchyroll: frozen at the very end after Skip Credits -> next episode, once', () => {
  const { t, nextClicks } = crunchyroll({ jumpTo: 1440 });
  assert.equal(t.settleAndScan()?.category, 'credits');
  const results = lookFor(t, 7000);
  assert.equal(nextClicks.n, 0, 'the site gets 8 s to autoplay first');
  assert.ok(!results.includes('pressed'));
  lookFor(t, 2000);
  assert.equal(nextClicks.n, 1);
  assert.deepEqual(t.skips.map((s) => [s.category, s.source]), [['credits', 'rule'], ['nextEpisode', 'stuck-at-end']]);
  lookFor(t, 30000);
  assert.equal(nextClicks.n, 1, 'only once');
  assert.equal(t.engine.checkStuckEnd(), 'idle');
});

test('Crunchyroll: also when the player reports the video ended', () => {
  const { t, player, nextClicks } = crunchyroll({ jumpTo: 1437.5 });
  t.settleAndScan();
  player.ended = true;
  lookFor(t, 10000);
  assert.equal(nextClicks.n, 1);
});

test('Crunchyroll: a skip that leaves something to watch (post-credits scene) is never followed up', () => {
  const { t, player, nextClicks } = crunchyroll({ jumpTo: 1395 }); // 45 s left
  t.settleAndScan();
  const results = lookFor(t, 5000);
  assert.ok(results.includes('the skip left something to watch'), results.join(', '));
  // Even if it later sits at the end, Saltum has stopped watching.
  player.time = 1440;
  lookFor(t, 20000);
  assert.equal(nextClicks.n, 0);
});

test('Crunchyroll: a few seconds left that play into the end are not "landed at the end"', () => {
  // Found by the end-to-end test: 3 s left after the skip; playback reaches
  // the last 2 s within a second or two and then sits at the end.
  const { t, player, nextClicks } = crunchyroll({ jumpTo: 1437 });
  t.settleAndScan();
  assert.equal(t.engine.checkStuckEnd(), 'the skip left something to watch');
  for (let i = 0; i < 20; i++) {
    t.advance(1000);
    player.time = Math.min(1440, player.time + 1);
    t.engine.checkStuckEnd();
  }
  assert.equal(nextClicks.n, 0);
});

test('Crunchyroll: a Skip Credits press that did not move the video starts nothing', () => {
  const { doc, t, nextClicks } = crunchyroll({ jumpTo: 1350 }); // "jumps" to where it already was
  t.settleAndScan();
  const results = lookFor(t, 6000);
  assert.ok(results.includes('the skip did not move the video'), results.join(', '));
  assert.equal(nextClicks.n, 0);
  assert.ok(doc);
});

test('Crunchyroll: the site autoplays the next episode itself', () => {
  const { win, t, nextClicks } = crunchyroll({ jumpTo: 1440 });
  t.settleAndScan();
  lookFor(t, 3000);
  win.history.pushState({}, '', '/watch/GTEST2/episode-6'); // the next episode loaded
  const results = lookFor(t, 10000);
  assert.ok(results.includes('the episode changed'), results.join(', '));
  assert.equal(nextClicks.n, 0);
});

test('Crunchyroll: rewinding from the end stops the watch', () => {
  const { t, player, nextClicks } = crunchyroll({ jumpTo: 1440 });
  t.settleAndScan();
  lookFor(t, 3000);
  player.time = 1300; // the viewer went back
  const results = lookFor(t, 10000);
  assert.ok(results.includes('playback moved away from the end'), results.join(', '));
  assert.equal(nextClicks.n, 0);
});

test('Crunchyroll: "Next episode" switched off means no rescue', () => {
  const { t, nextClicks } = crunchyroll({ jumpTo: 1440 });
  t.settleAndScan();
  t.cfg.categories.nextEpisode = false;
  lookFor(t, 12000);
  assert.equal(nextClicks.n, 0);
});

test('Crunchyroll: last episode (no next-episode control) does nothing', () => {
  const { doc, t } = crunchyroll({ jumpTo: 1440 });
  doc.querySelector('[data-testid="next-episode-button"]').remove();
  t.settleAndScan();
  const results = lookFor(t, 12000);
  assert.ok(results.includes('no next episode'), results.join(', '));
});

test('Crunchyroll: a still-moving video near the end is not "stuck"', () => {
  const { t, player, nextClicks } = crunchyroll({ jumpTo: 1438.5 });
  t.settleAndScan();
  for (let i = 0; i < 12; i++) {
    t.advance(1000);
    player.time += 0.1; // still playing, slowly (buffering), never reaching the end
    t.engine.checkStuckEnd();
  }
  assert.equal(nextClicks.n, 0);
});

test('the rescue is only for sites that need it (Netflix credits skip)', () => {
  const { win, doc, S } = setup('<video></video><button data-uia="player-skip-recap">Skip Recap</button>');
  const t = makeEngine(win, netflix(S));
  t.settleAndScan();
  assert.equal(t.engine.stuckWatch, null);
  assert.equal(doc.querySelectorAll('button').length, 1);
});

// ---------- the ad safeguard behind site rules with a fallback ----------

test('a fallback rule never presses "skip ad" or "watch credits", in any language', () => {
  const press = (siteId, html) => {
    const { win, doc, S } = setup(html, 'https://www.primevideo.com/detail/x');
    const c = clickCounter(doc.querySelector('button'));
    const t = makeEngine(win, S.sites.byId(siteId));
    t.settleAndScan();
    return c.n;
  };
  for (const [name, l] of Object.entries(LANGUAGES)) {
    for (const label of [...l.ad, ...l.watch]) {
      assert.equal(press('primevideo', `<button class="atvwebplayersdk-skipelement-button">${label}</button>`), 0, `${name}: ${label}`);
    }
  }
  // Labels it can't read still mean Skip Intro on the player's own skip button.
  assert.equal(press('primevideo', '<button class="atvwebplayersdk-skipelement-button">Ugrás</button>'), 1);
  assert.equal(press('primevideo', '<button class="atvwebplayersdk-skipelement-button">Passer le générique</button>'), 1);
});

test('a fallback rule reads what the button shows, not only its aria-label', () => {
  const { win, doc, S } = setup(
    '<button class="atvwebplayersdk-skipelement-button" aria-label="Skip">Skip Ad</button>',
    'https://www.primevideo.com/detail/x'
  );
  const c = clickCounter(doc.querySelector('button'));
  makeEngine(win, S.sites.byId('primevideo')).settleAndScan();
  assert.equal(c.n, 0);
});

// ---------- pages a guard rules out ----------

/** Runs `fn` with the window's timers, observers and page walks counted. */
function watchedWindow(html, url) {
  const { win, doc, S } = setup(html, url);
  const seen = { observers: 0, walks: 0 };
  const MO = win.MutationObserver;
  win.MutationObserver = class extends MO {
    observe(...args) {
      seen.observers += 1;
      return super.observe(...args);
    }
  };
  const walk = doc.createTreeWalker.bind(doc);
  doc.createTreeWalker = (...args) => {
    seen.walks += 1;
    return walk(...args);
  };
  const awake = [];
  const engine = new S.Engine({
    doc,
    site: S.sites.byId('primevideo'),
    getConfig: () => ({ enabled: true, categories: { intro: true }, delayMs: 0 }),
    onAwake: (on) => awake.push(on),
  });
  return { win, doc, engine, seen, awake };
}

test('an Amazon product page is neither walked nor observed until the player appears', () => {
  const { win, doc, engine, seen, awake } = watchedWindow(
    '<video></video><div id="shop"></div>',
    'https://www.amazon.com/Some-Gadget/dp/B000000000'
  );
  try {
    engine.start();
    for (let i = 0; i < 5; i++) engine.poll();
    doc.getElementById('shop').innerHTML = '<button>Add to basket</button>';
    engine.poll();
    assert.deepEqual(seen, { observers: 0, walks: 0 });
    assert.equal(engine.scanTimer, null, 'nothing scheduled');
    assert.deepEqual(awake, []);

    // The Prime Video player opens on the same page...
    doc.getElementById('shop').innerHTML = '<div class="webPlayerSDKContainer"></div>';
    engine.poll();
    assert.deepEqual(awake, [true]);
    assert.ok(seen.walks > 0 && seen.observers > 0);

    // ...and closes again.
    doc.getElementById('shop').innerHTML = '';
    engine.poll();
    assert.deepEqual(awake, [true, false]);
    assert.equal(engine.observers.length, 0);
    const before = { ...seen };
    for (let i = 0; i < 3; i++) engine.poll();
    assert.deepEqual(seen, before);
  } finally {
    engine.stop();
    win.close();
  }
});

test('primevideo.com and other sites are watched from the start', () => {
  const { win, engine, seen } = watchedWindow('<video></video>', 'https://www.primevideo.com/detail/x');
  try {
    engine.start();
    assert.ok(seen.walks > 0 && seen.observers > 0);
  } finally {
    engine.stop();
    win.close();
  }
});
