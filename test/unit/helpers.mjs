// Test helpers: load Saltum's source files into a jsdom window or a VM.
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { JSDOM } from 'jsdom';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const SRC = join(ROOT, 'src');

const DEFAULT_SCRIPTS = ['core/namespace.js', 'core/settings.js', 'core/sites.js', 'core/patterns.js', 'core/engine.js', 'core/toast.js'];

/** A jsdom window with Saltum's scripts loaded. */
export function makeWindow(html = '<!doctype html><html><body></body></html>', { url = 'https://www.netflix.com/watch/1', scripts = DEFAULT_SCRIPTS } = {}) {
  const dom = new JSDOM(html, { url, runScripts: 'outside-only', pretendToBeVisual: true });
  const win = dom.window;
  for (const s of scripts) win.eval(readFileSync(join(SRC, s), 'utf8') + `\n//# sourceURL=${s}`);
  return win;
}

/** Load scripts into a bare VM context (no DOM) and return its Saltum. */
export function loadPure(scripts = ['core/namespace.js', 'core/settings.js', 'core/sites.js', 'core/patterns.js']) {
  const ctx = vm.createContext({ URL });
  for (const s of scripts) vm.runInContext(readFileSync(join(SRC, s), 'utf8'), ctx, { filename: s });
  return ctx.Saltum;
}

export const ALL_ON = { intro: true, recap: true, credits: true, nextEpisode: true, stillWatching: true };

/**
 * An engine with a fake clock and no timers: tests drive it with
 * `t.advance(ms)` and `t.scan()`.
 */
export function makeEngine(win, site, { config = {}, domApi = null, hidden = () => false } = {}) {
  const S = win.Saltum;
  let now = 1_000_000;
  const skips = [];
  const cfg = { enabled: true, categories: { ...ALL_ON }, delayMs: 0, ...config };
  const engine = new S.Engine({
    doc: win.document,
    site,
    getConfig: () => cfg,
    onSkip: (info) => skips.push(info),
    now: () => now,
    domApi,
    measure: (el) =>
      hidden(el) || el.hasAttribute('data-zero')
        ? { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }
        : el.hasAttribute('data-offscreen')
          ? { left: -500, top: 10, right: -400, bottom: 50, width: 100, height: 40 }
          : { left: 10, top: 10, right: 110, bottom: 50, width: 100, height: 40 },
  });
  // Deterministic: no real timers.
  engine.wakeAt = () => {};
  engine.requestScan = () => {};
  engine.startStuckTimer = () => {}; // tests call checkStuckEnd() themselves
  engine.running = true;
  return {
    engine,
    skips,
    cfg,
    advance(ms) {
      now += ms;
    },
    scan() {
      engine.refreshRoots();
      return engine.scan();
    },
    /** Scan, wait past the settle time, scan again. */
    settleAndScan() {
      this.scan();
      this.advance(engine.timing.settleMs + cfg.delayMs + 1);
      return this.scan();
    },
  };
}

/** Count clicks on an element. */
export function clickCounter(el) {
  const c = { n: 0, events: [] };
  for (const type of ['click', 'mousedown', 'pointerdown']) {
    el.addEventListener(type, () => {
      c.events.push(type);
      if (type === 'click') c.n += 1;
    });
  }
  return c;
}
