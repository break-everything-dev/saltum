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
    // `title` is the tooltip in managers that show one; older ones may not
    // take options at all.
    const add = (label, hint, fn) => {
      let id;
      try {
        id = GM_registerMenuCommand(label, fn, { title: hint });
      } catch (_) {
        id = GM_registerMenuCommand(label, fn);
      }
      menuIds.push(id);
    };

    add(
      `${mark(settings.enabled)} Saltum is ${settings.enabled ? 'on' : 'off'}`,
      'Switches Saltum on or off on every site.',
      () => {
        settings.enabled = !settings.enabled;
        save();
      }
    );
    const here = builtIn ? builtIn.name : loc.hostname;
    add(`${mark(siteOn())} Saltum on ${here}`, `Switches Saltum on or off on ${here} only.`, () => {
      if (builtIn) settings.sites[builtIn.id] = !siteOn();
      else if (siteOn()) settings.disabledSites.push(siteKey);
      else settings.disabledSites = settings.disabledSites.filter((k) => k !== siteKey);
      save();
    });
    for (const c of S.settings.CATEGORIES) {
      const { label, hint } = S.settings.CATEGORY_INFO[c];
      add(`${mark(settings.categories[c])} ${label}`, hint, () => {
        settings.categories[c] = !settings.categories[c];
        save();
      });
    }
    add(
      `${mark(settings.toast)} Show "Skipped intro" on screen`,
      'Shows a note over the video for a few seconds after each press.',
      () => {
        settings.toast = !settings.toast;
        save();
      }
    );
    const choices = S.settings.DELAY_CHOICES;
    const waitText = (ms) => (ms ? `${ms / 1000} s` : 'none');
    const next = choices[(choices.indexOf(settings.delayMs) + 1) % choices.length];
    add(
      `⏱ Wait before pressing: ${waitText(settings.delayMs)} (change to ${waitText(next)})`,
      `Leaves the button on screen for a moment first. Choices: ${choices.map(waitText).join(', ')}.`,
      () => {
        settings.delayMs = next;
        save();
      }
    );
    add(
      `${mark(settings.debug)} Log what Saltum does to the browser console`,
      'For reporting a site that broke: writes what Saltum found and pressed to the console (F12). Nothing is sent anywhere.',
      () => {
        settings.debug = !settings.debug;
        save();
      }
    );
    const stats = loadStats();
    const n = Object.values(stats.counts).reduce((a, b) => a + b, 0);
    const saved = stats.secondsSaved >= 60 ? `, about ${formatDuration(stats.secondsSaved)} saved` : '';
    add(`📊 ${n} ${n === 1 ? 'skip' : 'skips'} so far${saved} (reset)`, 'Sets the counters back to zero, after asking.', () => {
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
