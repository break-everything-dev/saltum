/*
 * Saltum: userscript entry point (Tampermonkey, Violentmonkey).
 *
 * scripts/build.mjs bundles this after the shared files into
 * dist/saltum.user.js. It replaces the extension's content script, popup
 * and background: settings live in the manager's storage (GM_getValue) and
 * are changed from the manager's menu. Pages the user adds as "user
 * matches" in the manager count as custom sites.
 */
/* global GM_getValue, GM_setValue, GM_registerMenuCommand, GM_unregisterMenuCommand, GM_addValueChangeListener */
(function (root) {
  'use strict';
  const S = root.Saltum;
  const win = root.window;
  const loc = win.location;
  const isTop = win.top === win;

  const site = S.sites.forHostname(loc.hostname) || S.sites.CUSTOM_SITE;
  let settings = S.settings.normalize(GM_getValue('settings', null));
  let engine = null;
  let menuIds = [];

  const log = (...args) => {
    if (settings.debug) console.debug('[Saltum]', ...args); // eslint-disable-line no-console
  };

  function save() {
    settings = S.settings.normalize(settings);
    GM_setValue('settings', settings);
    apply();
    buildMenu();
  }

  function activeHere() {
    if (!settings.enabled) return false;
    // A custom site only runs because the user added it to the script's matches.
    return site === S.sites.CUSTOM_SITE || S.settings.siteEnabled(settings, site.id);
  }

  function getConfig() {
    return { enabled: activeHere(), categories: settings.categories, delayMs: settings.delayMs };
  }

  function addStats(category, seconds) {
    const stats = GM_getValue('stats', null) || { counts: {}, secondsSaved: 0 };
    stats.counts[category] = (stats.counts[category] || 0) + 1;
    if (seconds > 0 && seconds < 1800) stats.secondsSaved = (stats.secondsSaved || 0) + Math.round(seconds);
    GM_setValue('stats', stats);
  }

  function onSkip(info) {
    if (settings.toast) {
      S.toast.show(win.document, (S.settings.CATEGORY_INFO[info.category] || {}).toast || 'Skipped');
    }
    const v = info.video;
    if (!v || info.before == null || info.category === 'nextEpisode' || info.category === 'stillWatching') {
      addStats(info.category, 0);
      return;
    }
    const startedAt = Date.now();
    win.setTimeout(() => {
      let seconds = 0;
      try {
        const elapsed = v.paused ? 0 : ((Date.now() - startedAt) / 1000) * (v.playbackRate || 1);
        const jump = v.currentTime - info.before - elapsed;
        if (v.isConnected && Number.isFinite(jump) && jump > 1) seconds = jump;
      } catch (_) {
        /* video went away */
      }
      addStats(info.category, seconds);
    }, 1500);
  }

  function apply() {
    if (activeHere()) {
      if (!engine) engine = new S.Engine({ doc: win.document, site, getConfig, onSkip, log });
      engine.start();
    } else if (engine) {
      engine.stop();
    }
  }

  // ---------- manager menu (top frame only, so it isn't listed twice) ----------

  function buildMenu() {
    if (!isTop || typeof GM_registerMenuCommand !== 'function') return;
    if (typeof GM_unregisterMenuCommand === 'function') for (const id of menuIds) GM_unregisterMenuCommand(id);
    menuIds = [];
    const mark = (on) => (on ? '✓' : '✗');
    const add = (label, fn) => menuIds.push(GM_registerMenuCommand(label, fn));

    add(`${mark(settings.enabled)} Saltum ${settings.enabled ? 'on' : 'off'}`, () => {
      settings.enabled = !settings.enabled;
      save();
    });
    if (site !== S.sites.CUSTOM_SITE) {
      const on = S.settings.siteEnabled(settings, site.id);
      add(`${mark(on)} On ${site.name}`, () => {
        settings.sites[site.id] = !on;
        save();
      });
    }
    for (const c of S.settings.CATEGORIES) {
      add(`${mark(settings.categories[c])} ${S.settings.CATEGORY_INFO[c].label}`, () => {
        settings.categories[c] = !settings.categories[c];
        save();
      });
    }
    add(`${mark(settings.toast)} Show a confirmation`, () => {
      settings.toast = !settings.toast;
      save();
    });
    const stats = GM_getValue('stats', null);
    const n = stats ? Object.values(stats.counts || {}).reduce((a, b) => a + b, 0) : 0;
    const mins = stats ? Math.round((stats.secondsSaved || 0) / 60) : 0;
    add(`ℹ ${n} skips so far, about ${mins} min saved`, () => {});
  }

  // Changes made in another tab (or from the menu there) apply here too.
  if (typeof GM_addValueChangeListener === 'function') {
    GM_addValueChangeListener('settings', (_name, _old, value, remote) => {
      if (!remote) return;
      settings = S.settings.normalize(value);
      apply();
      buildMenu();
    });
  }

  apply();
  buildMenu();
  log('userscript watching', site.name, loc.hostname);
})(globalThis);
