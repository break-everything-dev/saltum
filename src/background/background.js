/*
 * Saltum: background. A service worker in Chromium, an event page in Firefox.
 *
 * Jobs:
 *   - fill in default settings on install/upgrade;
 *   - keep custom sites (granted origins) registered as content scripts;
 *   - inject into already-open tabs when access is granted;
 *   - be the single writer of the skip statistics.
 */
/* global importScripts */
if (typeof importScripts === 'function' && !(globalThis.Saltum && globalThis.Saltum.sites)) {
  importScripts('/common/api.js', '/common/settings.js', '/common/sites.js');
}

(function (root) {
  'use strict';
  const S = root.Saltum;
  const api = S.api;

  // Keep in sync with scripts/build.mjs (a unit test checks this).
  const CONTENT_JS = [
    'common/api.js',
    'common/settings.js',
    'common/sites.js',
    'common/patterns.js',
    'content/engine.js',
    'content/toast.js',
    'content/main.js',
  ];
  const CUSTOM_SCRIPT_ID = 'saltum-custom';

  // Serialise async jobs that read-modify-write shared state.
  let chain = Promise.resolve();
  function queue(job) {
    const run = chain.then(job, job);
    chain = run.catch((e) => console.warn('[Saltum]', e)); // eslint-disable-line no-console
    return run;
  }

  // ---------- permissions ----------

  function builtInPatterns() {
    return S.sites.allMatches();
  }

  function isBuiltInPattern(pattern) {
    return builtInPatterns().includes(pattern);
  }

  /** Site key for an origin pattern like "http://host/*" or "*://*.x.com/*". */
  function keyFromPattern(pattern) {
    const m = /^(https?):\/\/([^/*]+)\/\*$/.exec(pattern);
    return m ? `${m[1]}://${m[2]}` : null;
  }

  async function grantedCustomKeys(keys) {
    const out = [];
    for (const key of keys) {
      try {
        if (await api.permissions.contains({ origins: [S.settings.matchPattern(key)] })) out.push(key);
      } catch (_) {
        /* malformed pattern: skip */
      }
    }
    return out;
  }

  async function missingBuiltInSites() {
    const missing = [];
    for (const site of S.sites.SITES) {
      try {
        if (!(await api.permissions.contains({ origins: site.matches }))) missing.push(site.id);
      } catch (_) {
        missing.push(site.id);
      }
    }
    return missing;
  }

  // ---------- custom-site content script ----------

  async function syncCustomScripts() {
    const settings = await S.settings.load();
    const keys = await grantedCustomKeys(settings.customSites);
    const matches = keys.map(S.settings.matchPattern);
    try {
      await api.scripting.unregisterContentScripts({ ids: [CUSTOM_SCRIPT_ID] });
    } catch (_) {
      /* wasn't registered */
    }
    if (!matches.length) return [];
    await api.scripting.registerContentScripts([
      {
        id: CUSTOM_SCRIPT_ID,
        matches,
        js: CONTENT_JS,
        allFrames: true,
        runAt: 'document_idle',
        persistAcrossSessions: true,
      },
    ]);
    return matches;
  }

  /** Start Saltum in tabs that are already open on newly allowed origins. */
  async function injectIntoOpenTabs(patterns) {
    if (!patterns.length) return;
    let tabs = [];
    try {
      tabs = await api.tabs.query({ url: patterns });
    } catch (_) {
      return;
    }
    for (const tab of tabs) {
      try {
        await api.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: CONTENT_JS });
      } catch (_) {
        /* restricted page or tab closed */
      }
    }
  }

  // ---------- statistics ----------

  function emptyStats() {
    const counts = {};
    for (const c of S.settings.CATEGORIES) counts[c] = 0;
    return { counts, secondsSaved: 0, perSite: {}, since: new Date().toISOString() };
  }

  function normalizeStats(raw) {
    const s = emptyStats();
    if (!raw || typeof raw !== 'object') return s;
    for (const c of S.settings.CATEGORIES) {
      const n = Number(raw.counts && raw.counts[c]);
      if (Number.isFinite(n) && n > 0) s.counts[c] = Math.floor(n);
    }
    const sec = Number(raw.secondsSaved);
    if (Number.isFinite(sec) && sec > 0) s.secondsSaved = Math.floor(sec);
    if (raw.perSite && typeof raw.perSite === 'object') {
      for (const [k, v] of Object.entries(raw.perSite)) {
        const n = Number(v);
        if (/^[a-z0-9-]{1,40}$/.test(k) && Number.isFinite(n) && n > 0) s.perSite[k] = Math.floor(n);
      }
    }
    if (typeof raw.since === 'string') s.since = raw.since;
    return s;
  }

  function recordSkip(msg) {
    return queue(async () => {
      if (!S.settings.CATEGORIES.includes(msg.category)) return;
      const stats = normalizeStats((await api.storage.local.get('stats')).stats);
      stats.counts[msg.category] += 1;
      const sec = Number(msg.seconds);
      if (Number.isFinite(sec) && sec > 0 && sec < 1800) stats.secondsSaved += Math.round(sec);
      const site = typeof msg.site === 'string' && /^[a-z0-9-]{1,40}$/.test(msg.site) ? msg.site : 'custom';
      stats.perSite[site] = (stats.perSite[site] || 0) + 1;
      await api.storage.local.set({ stats });
    });
  }

  // ---------- events (registered synchronously, as MV3 requires) ----------

  api.runtime.onInstalled.addListener((details) => {
    queue(async () => {
      // Write back normalised settings so every context sees a full object.
      await S.settings.saveAll(await S.settings.load());
      await syncCustomScripts();
      if (details.reason === 'install') {
        const missing = await missingBuiltInSites();
        const url = api.runtime.getURL('options/options.html') + (missing.length ? '#welcome' : '#installed');
        await api.tabs.create({ url });
      }
    });
  });

  if (api.runtime.onStartup) api.runtime.onStartup.addListener(() => queue(syncCustomScripts));

  api.permissions.onAdded.addListener((perms) => {
    queue(async () => {
      const origins = (perms && perms.origins) || [];
      const custom = origins.filter((p) => !isBuiltInPattern(p)).map(keyFromPattern).filter(Boolean);
      if (custom.length) {
        // Granting a site from the popup is what enables it. Doing this here
        // also covers Firefox closing the popup during the prompt.
        await S.settings.update((s) => {
          for (const key of custom) if (!s.customSites.includes(key)) s.customSites.push(key);
        });
      }
      await syncCustomScripts();
      await injectIntoOpenTabs(origins);
    });
  });

  api.permissions.onRemoved.addListener((perms) => {
    queue(async () => {
      const removed = ((perms && perms.origins) || []).map(keyFromPattern).filter(Boolean);
      if (removed.length) {
        await S.settings.update((s) => {
          s.customSites = s.customSites.filter((k) => !removed.includes(k));
        });
      }
      await syncCustomScripts();
    });
  });

  api.storage.onChanged.addListener((changes) => {
    if (!changes.settings) return;
    const before = JSON.stringify(S.settings.normalize(changes.settings.oldValue).customSites);
    const after = JSON.stringify(S.settings.normalize(changes.settings.newValue).customSites);
    if (before !== after) queue(syncCustomScripts);
  });

  // sendResponse + `return true` works in both Chromium and Firefox.
  api.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || typeof msg !== 'object') return false;
    // Only our own extension (content scripts and pages) can reach this
    // listener, but check anyway.
    if (sender && sender.id && sender.id !== api.runtime.id) return false;
    let job = null;
    if (msg.type === 'skipped') job = recordSkip(msg).then(() => true);
    else if (msg.type === 'resetStats') job = queue(() => api.storage.local.set({ stats: emptyStats() })).then(() => true);
    else if (msg.type === 'missingSites') job = missingBuiltInSites();
    if (!job) return false;
    job.then(sendResponse, () => sendResponse(null));
    return true;
  });

  // Exposed for tests and the options page via getBackgroundPage-free messaging.
  S.background = { CONTENT_JS, syncCustomScripts, normalizeStats, keyFromPattern };
})(globalThis);
