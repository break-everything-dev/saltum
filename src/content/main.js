/*
 * Saltum: content-script entry point. Connects the engine to settings,
 * the toast and the background's stats.
 */
(function (root) {
  'use strict';
  const S = root.Saltum;
  if (!S || !S.api || S.running) return; // already running in this frame
  S.running = true;

  const loc = root.location;
  const builtIn = S.sites.forHostname(loc.hostname);
  const site = builtIn || S.sites.CUSTOM_SITE;
  const siteKey = S.settings.siteKey(loc.href);

  let settings = S.settings.normalize(null);
  let engine = null;

  const log = (...args) => {
    if (settings.debug) console.debug('[Saltum]', ...args); // eslint-disable-line no-console
  };

  function activeHere() {
    if (!settings.enabled) return false;
    if (builtIn) return S.settings.siteEnabled(settings, builtIn.id);
    return settings.customSites.includes(siteKey);
  }

  function getConfig() {
    return { enabled: activeHere(), categories: settings.categories, delayMs: settings.delayMs };
  }

  function report(category, seconds) {
    try {
      const p = S.api.runtime.sendMessage({ type: 'skipped', category, seconds, site: site.id });
      if (p && p.catch) p.catch(() => {});
    } catch (_) {
      /* extension reloaded; nothing to report to */
    }
  }

  function onSkip(info) {
    if (settings.toast) {
      const text = (S.settings.CATEGORY_INFO[info.category] || {}).toast || 'Skipped';
      S.toast.show(root.document, text, { domApi: S.domApi });
    }
    // Measure the jump for the "time saved" counter. Next-episode and
    // still-watching jumps aren't time saved in the same sense.
    const v = info.video;
    if (!v || info.before == null || info.category === 'nextEpisode' || info.category === 'stillWatching') {
      report(info.category, 0);
      return;
    }
    const startedAt = Date.now();
    root.setTimeout(() => {
      let seconds = 0;
      try {
        // Normal playback during the wait isn't "saved"; a paused video didn't move.
        const elapsed = v.paused ? 0 : ((Date.now() - startedAt) / 1000) * (v.playbackRate || 1);
        const jump = v.currentTime - info.before - elapsed;
        if (v.isConnected && Number.isFinite(jump) && jump > 1 && jump < 60 * 30) seconds = Math.round(jump);
      } catch (_) {
        /* video went away */
      }
      report(info.category, seconds);
    }, 1500);
  }

  function apply() {
    if (activeHere()) {
      if (!engine) {
        engine = new S.Engine({
          doc: root.document,
          site,
          getConfig,
          onSkip,
          log,
          domApi: S.domApi,
        });
      }
      engine.start();
      log('watching', site.name, loc.hostname);
    } else if (engine) {
      engine.stop();
      log('paused on', loc.hostname);
    }
  }

  S.settings
    .load()
    .then((s) => {
      settings = s;
      apply();
      S.settings.onChange((next) => {
        settings = next;
        apply();
      });
    })
    .catch((e) => console.warn('[Saltum] could not load settings', e)); // eslint-disable-line no-console
})(globalThis);
