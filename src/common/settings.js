/*
 * Saltum: settings schema, normalisation and storage helpers.
 * normalize() is pure and accepts anything; everything else needs S.api.
 */
(function (root) {
  'use strict';
  const S = root.Saltum;

  const CATEGORIES = ['intro', 'recap', 'credits', 'nextEpisode', 'stillWatching'];

  const CATEGORY_INFO = {
    intro: { label: 'Skip intro', hint: 'Skip Intro and Skip Opening buttons', toast: 'Skipped intro' },
    recap: { label: 'Skip recap', hint: 'Skip Recap and "Previously on" buttons', toast: 'Skipped recap' },
    credits: { label: 'Skip credits', hint: 'Skip Credits, Skip Ending and Skip Preview buttons', toast: 'Skipped credits' },
    nextEpisode: {
      label: 'Next episode',
      hint: 'The "Next episode" button shown over the end credits',
      toast: 'Playing next episode',
    },
    stillWatching: {
      label: 'Keep watching',
      hint: 'Answer "Are you still watching?" with Continue',
      toast: 'Kept watching',
    },
  };

  const MAX_DELAY_MS = 10000;
  const MAX_CUSTOM_SITES = 50;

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
    customSites: Object.freeze([]),
    debug: false,
  });

  /**
   * Key for a custom site: scheme and host, without the port
   * ("http://192.0.2.20"). Browser match patterns can't name a port in
   * Firefox, so a custom site covers every port on that host.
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

  /** Match pattern for a site key ("http://192.0.2.20/*"). */
  function matchPattern(key) {
    return `${key}/*`;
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
      customSites: [],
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

    if (Array.isArray(r.customSites)) {
      const seen = new Set();
      for (const entry of r.customSites) {
        const key = siteKey(entry);
        if (key && !seen.has(key) && seen.size < MAX_CUSTOM_SITES) {
          seen.add(key);
          out.customSites.push(key);
        }
      }
    }
    return out;
  }

  /** Is a built-in site enabled? Sites default to on. */
  function siteEnabled(settings, siteId) {
    return settings.sites[siteId] !== false;
  }

  // ---- storage (needs extension APIs) ----

  function area() {
    const storage = S.api && S.api.storage;
    if (!storage) throw new Error('Saltum: storage API unavailable');
    return storage.sync || storage.local;
  }

  async function load() {
    let raw;
    try {
      raw = (await area().get('settings')).settings;
    } catch (_) {
      // storage.sync can be disabled by policy; fall back to local.
      raw = (await S.api.storage.local.get('settings')).settings;
    }
    return normalize(raw);
  }

  async function saveAll(settings) {
    const value = normalize(settings);
    try {
      await area().set({ settings: value });
    } catch (_) {
      await S.api.storage.local.set({ settings: value });
    }
    return value;
  }

  /** Read-modify-write. `mutate` gets a copy and may change it in place. */
  async function update(mutate) {
    const current = await load();
    const copy = JSON.parse(JSON.stringify(current));
    const result = mutate(copy);
    return saveAll(result && typeof result === 'object' ? result : copy);
  }

  /** Call `cb(settings)` whenever the stored settings change. */
  function onChange(cb) {
    S.api.storage.onChanged.addListener((changes, areaName) => {
      if (!changes.settings) return;
      if (areaName !== 'sync' && areaName !== 'local') return;
      cb(normalize(changes.settings.newValue));
    });
  }

  S.settings = {
    CATEGORIES,
    CATEGORY_INFO,
    DEFAULTS,
    MAX_DELAY_MS,
    siteKey,
    matchPattern,
    normalize,
    siteEnabled,
    load,
    saveAll,
    update,
    onChange,
  };
})(globalThis);
