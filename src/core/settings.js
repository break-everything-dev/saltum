/*
 * Saltum: the settings schema and its normalisation.
 * normalize() is pure and accepts anything (missing keys, wrong types, old
 * versions); where settings are stored is up to the entry point.
 */
(function (root) {
  'use strict';
  const S = root.Saltum;

  const CATEGORIES = ['intro', 'recap', 'credits', 'nextEpisode', 'stillWatching'];

  // label: the menu entry; hint: its tooltip; toast: the on-screen note.
  const CATEGORY_INFO = {
    intro: {
      label: 'Skip intro',
      hint: 'Presses Skip Intro and Skip Opening buttons.',
      toast: 'Skipped intro',
    },
    recap: {
      label: 'Skip recap',
      hint: 'Presses Skip Recap and "Previously on" buttons.',
      toast: 'Skipped recap',
    },
    credits: {
      label: 'Skip credits',
      hint: 'Presses Skip Credits, Skip Ending and Skip Preview buttons.',
      toast: 'Skipped credits',
    },
    nextEpisode: {
      label: 'Next episode, from the end card over the credits',
      hint:
        'Presses the "Next episode" button that appears over the end credits, so scenes after the credits are missed. ' +
        "Leaves the player's permanent next-episode control alone, except when Crunchyroll freezes at the very end after Skip Credits.",
      toast: 'Playing next episode',
    },
    stillWatching: {
      label: 'Answer "Are you still watching?" (Netflix only)',
      hint: 'Presses Continue when Netflix asks whether you are still watching, so it plays on even if nobody is.',
      toast: 'Kept watching',
    },
  };

  const MAX_DELAY_MS = 10000;
  const MAX_DISABLED_SITES = 100;
  /** The waits offered in the menu, in milliseconds. */
  const DELAY_CHOICES = [0, 1000, 2000, 3000, 5000];

  const DEFAULTS = Object.freeze({
    version: 1,
    enabled: true,
    categories: Object.freeze({
      intro: true,
      recap: true,
      credits: true,
      nextEpisode: true,
      stillWatching: false,
    }),
    delayMs: 0,
    toast: true,
    sites: Object.freeze({}),
    disabledSites: Object.freeze([]),
    debug: false,
  });

  /**
   * Key for a site you added yourself: scheme and host, without the port
   * ("http://192.0.2.20"). Switching Saltum off there covers every port.
   */
  function siteKey(value) {
    if (typeof value !== 'string') return null;
    try {
      const u = new URL(value);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
      if (!u.hostname) return null;
      return `${u.protocol}//${u.hostname}`;
    } catch (_) {
      return null;
    }
  }

  function bool(value, fallback) {
    return typeof value === 'boolean' ? value : fallback;
  }

  /** Return a complete, valid settings object for any input. */
  function normalize(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    const cats = r.categories && typeof r.categories === 'object' ? r.categories : {};
    const out = {
      version: 1,
      enabled: bool(r.enabled, DEFAULTS.enabled),
      categories: {},
      delayMs: DEFAULTS.delayMs,
      toast: bool(r.toast, DEFAULTS.toast),
      sites: {},
      disabledSites: [],
      debug: bool(r.debug, DEFAULTS.debug),
    };
    for (const c of CATEGORIES) out.categories[c] = bool(cats[c], DEFAULTS.categories[c]);

    const delay = Number(r.delayMs);
    if (Number.isFinite(delay)) out.delayMs = Math.min(MAX_DELAY_MS, Math.max(0, Math.round(delay)));

    if (r.sites && typeof r.sites === 'object') {
      for (const [id, on] of Object.entries(r.sites)) {
        if (typeof on === 'boolean' && /^[a-z0-9-]{1,40}$/.test(id)) out.sites[id] = on;
      }
    }

    if (Array.isArray(r.disabledSites)) {
      const seen = new Set();
      for (const entry of r.disabledSites) {
        const key = siteKey(entry);
        if (key && !seen.has(key) && seen.size < MAX_DISABLED_SITES) {
          seen.add(key);
          out.disabledSites.push(key);
        }
      }
    }
    return out;
  }

  /** Is a built-in site enabled? Sites default to on. */
  function siteEnabled(settings, siteId) {
    return settings.sites[siteId] !== false;
  }

  /** Is a site you added yourself (by its siteKey) enabled? Default on. */
  function customEnabled(settings, key) {
    return !settings.disabledSites.includes(key);
  }

  S.settings = {
    CATEGORIES,
    CATEGORY_INFO,
    DEFAULTS,
    MAX_DELAY_MS,
    DELAY_CHOICES,
    siteKey,
    normalize,
    siteEnabled,
    customEnabled,
  };
})(globalThis);
