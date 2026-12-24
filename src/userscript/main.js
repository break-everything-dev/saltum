/*
 * Saltum: userscript entry point (Tampermonkey, Violentmonkey).
 *
 * scripts/build.mjs bundles the core files, shadow.js and this file into
 * dist/saltum.user.js. Settings and counters live in the manager's storage
 * (GM_getValue/GM_setValue) and are changed from the manager's menu
 * (GM_registerMenuCommand). Built-in sites come from the @match lines;
 * pages the user adds as "user matches" in the manager run as custom sites.
 */
/* global GM_getValue, GM_setValue, GM_registerMenuCommand, GM_unregisterMenuCommand, GM_addValueChangeListener */
(function (root) {
  'use strict';
  const S = root.Saltum;
  const win = root.window;
  const loc = win.location;
  const isTop = (() => {
    try {
      return win.top === win;
    } catch (_) {
      return false; // cross-origin parent: we're in a frame
    }
  })();

  const builtIn = S.sites.forHostname(loc.hostname);
  const site = builtIn || S.sites.CUSTOM_SITE;
  const siteKey = S.settings.siteKey(loc.href);

  let settings = S.settings.normalize(GM_getValue('settings', null));
  let engine = null;
  let menuIds = [];

  const log = (...args) => {
    if (settings.debug) console.debug('[Saltum]', ...args); // eslint-disable-line no-console
  };

  // ---------- settings and stats ----------

  function save() {
    settings = S.settings.normalize(settings);
    GM_setValue('settings', settings);
    apply();
    buildMenu();
  }

  function siteOn() {
    return builtIn ? S.settings.siteEnabled(settings, builtIn.id) : S.settings.customEnabled(settings, siteKey);
  }

  function getConfig() {
    return { enabled: settings.enabled && siteOn(), categories: settings.categories, delayMs: settings.delayMs };
  }

  // Before the player builds its UI (document-start), for the sites that
  // hide their buttons in closed shadow DOM. This changes the page, so only
  // while Saltum is on here; switching it on later takes a reload.
  if (site.openShadowRoots && getConfig().enabled) {
    const ok = S.shadow.openClosedRoots();
    log(ok ? 'closed shadow roots will be readable' : 'could not reach closed shadow roots here');
  }

  function loadStats() {
    const raw = GM_getValue('stats', null);
    const stats = { counts: {}, secondsSaved: 0 };
    if (raw && typeof raw === 'object') {
      for (const c of S.settings.CATEGORIES) {
        const n = Number(raw.counts && raw.counts[c]);
        if (Number.isFinite(n) && n > 0) stats.counts[c] = Math.floor(n);
      }
      const sec = Number(raw.secondsSaved);
      if (Number.isFinite(sec) && sec > 0) stats.secondsSaved = Math.floor(sec);
    }
    return stats;
  }

  function addStats(category, seconds) {
    const stats = loadStats();
    stats.counts[category] = (stats.counts[category] || 0) + 1;
    if (seconds > 1 && seconds < 1800) stats.secondsSaved += Math.round(seconds);
    GM_setValue('stats', stats);
    buildMenu();
  }

  // ---------- pressing ----------

  function rectOf(el) {
    try {
      return el && el.isConnected ? el.getBoundingClientRect() : null;
    } catch (_) {
      return null;
    }
  }

  function onSkip(info) {
    if (settings.toast) {
      const text = (S.settings.CATEGORY_INFO[info.category] || {}).toast || 'Skipped';
      S.toast.show(win.document, text, { anchor: rectOf(info.video) });
    }
    // Measure the jump for the "time saved" counter. Next episode and keep
    // watching aren't time saved in the same sense.
    const v = info.video;
    if (!v || info.before == null || info.category === 'nextEpisode' || info.category === 'stillWatching') {
      addStats(info.category, 0);
      return;
    }
    const startedAt = Date.now();
    win.setTimeout(() => {
      let seconds = 0;
      try {
        // Normal playback during the wait isn't "saved"; a paused video didn't move.
        const elapsed = v.paused ? 0 : ((Date.now() - startedAt) / 1000) * (v.playbackRate || 1);
        const jump = v.currentTime - info.before - elapsed;
        if (v.isConnected && Number.isFinite(jump)) seconds = jump;
      } catch (_) {
        /* video went away */
      }
      addStats(info.category, seconds);
    }, 1500);
  }

  function apply() {
    if (getConfig().enabled) {
      if (!engine) {
        engine = new S.Engine({ doc: win.document, site, getConfig, onSkip, onAwake: buildMenu, log });
      }
      engine.start();
      log('watching', site.name, loc.hostname);
    } else if (engine) {
      engine.stop();
      log('paused on', loc.hostname);
    }
  }

  // ---------- the manager's menu (top frame only, so it isn't listed twice) ----------

  function formatDuration(seconds) {
    const m = Math.round(seconds / 60);
    if (m < 60) return `${m} min`;
    return `${Math.floor(m / 60)} h ${m % 60} min`;
  }

  function buildMenu() {
    if (!isTop || typeof GM_registerMenuCommand !== 'function') return;
    if (typeof GM_unregisterMenuCommand === 'function') for (const id of menuIds) GM_unregisterMenuCommand(id);
    menuIds = [];
    // On a page without the site's player (any Amazon product page) Saltum is
    // asleep and lists nothing. Switched off, it keeps its entries, so it can
    // be switched back on from anywhere.
    if (getConfig().enabled && !S.sites.guardOk(site, win.document)) return;
    const mark = (on) => (on ? '✅' : '⬜');
    const add = (label, fn) => menuIds.push(GM_registerMenuCommand(label, fn));

    add(`${mark(settings.enabled)} Saltum is ${settings.enabled ? 'on' : 'off'}`, () => {
      settings.enabled = !settings.enabled;
      save();
    });
    const here = builtIn ? builtIn.name : loc.hostname;
    add(`${mark(siteOn())} On ${here}`, () => {
      if (builtIn) settings.sites[builtIn.id] = !siteOn();
      else if (siteOn()) settings.disabledSites.push(siteKey);
      else settings.disabledSites = settings.disabledSites.filter((k) => k !== siteKey);
      save();
    });
    for (const c of S.settings.CATEGORIES) {
      add(`${mark(settings.categories[c])} ${S.settings.CATEGORY_INFO[c].label}`, () => {
        settings.categories[c] = !settings.categories[c];
        save();
      });
    }
    add(`${mark(settings.toast)} Show "Skipped intro" on screen`, () => {
      settings.toast = !settings.toast;
      save();
    });
    const choices = S.settings.DELAY_CHOICES;
    const current = choices.indexOf(settings.delayMs);
    const waitText = settings.delayMs ? `${settings.delayMs / 1000} s` : 'none';
    add(`⏱ Wait before pressing: ${waitText} (change)`, () => {
      settings.delayMs = choices[(current + 1) % choices.length];
      save();
    });
    add(`${mark(settings.debug)} Log to the browser console`, () => {
      settings.debug = !settings.debug;
      save();
    });
    const stats = loadStats();
    const n = Object.values(stats.counts).reduce((a, b) => a + b, 0);
    const saved = stats.secondsSaved >= 60 ? `, about ${formatDuration(stats.secondsSaved)} saved` : '';
    add(`📊 ${n} ${n === 1 ? 'skip' : 'skips'} so far${saved} (reset)`, () => {
      if (!n || win.confirm('Reset Saltum\'s counters?')) {
        GM_setValue('stats', { counts: {}, secondsSaved: 0 });
        buildMenu();
      }
    });
  }

  // Changes made in another tab apply here too.
  if (typeof GM_addValueChangeListener === 'function') {
    GM_addValueChangeListener('settings', (_name, _old, value, remote) => {
      if (!remote) return;
      settings = S.settings.normalize(value);
      apply();
      buildMenu();
    });
  }

  function boot() {
    apply();
    buildMenu();
  }

  // The script may start at document-start (for shadow.js); the engine
  // needs the document.
  if (win.document.readyState === 'loading') win.document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})(globalThis);
