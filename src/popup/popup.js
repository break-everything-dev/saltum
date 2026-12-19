/* Saltum: toolbar popup. */
(async function () {
  'use strict';
  const S = globalThis.Saltum;
  const api = S.api;
  const ui = S.ui;
  const $ = (id) => document.getElementById(id);

  let settings = await S.settings.load();

  // ---------- master switch and categories ----------

  const enabled = $('enabled');
  enabled.checked = settings.enabled;
  enabled.addEventListener('change', async () => {
    settings = await S.settings.update((s) => {
      s.enabled = enabled.checked;
    });
    renderHere();
  });

  const catInputs = {};
  for (const c of S.settings.CATEGORIES) {
    const info = S.settings.CATEGORY_INFO[c];
    const { row, input } = ui.switchRow({
      id: `cat-${c}`,
      label: info.label,
      hint: info.hint,
      checked: settings.categories[c],
      onChange: async (on) => {
        settings = await S.settings.update((s) => {
          s.categories[c] = on;
        });
      },
    });
    catInputs[c] = input;
    $('cats').append(row);
  }

  function syncInputs() {
    enabled.checked = settings.enabled;
    for (const c of S.settings.CATEGORIES) catInputs[c].checked = settings.categories[c];
    document.body.classList.toggle('off', !settings.enabled);
  }

  // ---------- this tab ----------

  let tab = null;
  try {
    [tab] = await api.tabs.query({ active: true, currentWindow: true });
  } catch (_) {
    tab = null;
  }
  const url = tab && tab.url ? tab.url : '';
  const key = S.settings.siteKey(url);
  const hostname = key ? new URL(url).hostname : '';
  const site = key ? S.sites.forHostname(hostname) : null;

  const hereSwitchWrap = $('here-switch-wrap');
  const hereSwitch = $('here-switch');
  const action = $('here-action');

  function setHere(title, detail, opts) {
    const o = opts || {};
    $('here-title').textContent = title;
    $('here-detail').textContent = detail || '';
    hereSwitchWrap.hidden = o.switch == null;
    if (o.switch != null) hereSwitch.checked = o.switch;
    action.hidden = !o.action;
    action.textContent = o.action || '';
    $('here').dataset.state = o.state || '';
  }

  async function hasAccess(origins) {
    try {
      return await api.permissions.contains({ origins });
    } catch (_) {
      return false;
    }
  }

  let currentAccessOrigins = null; // what the action button asks for

  async function renderHere() {
    syncInputs();
    if (!key) {
      setHere('No streaming page here', 'Open a show on a streaming site and Saltum takes it from there.', { state: 'idle' });
      return;
    }
    if (site) {
      currentAccessOrigins = site.matches;
      if (!(await hasAccess(site.matches))) {
        setHere(site.name, 'Saltum needs your permission to see this site.', { action: `Allow on ${site.name}`, state: 'warn' });
        return;
      }
      const on = S.settings.siteEnabled(settings, site.id);
      const detail = !settings.enabled ? 'Saltum is switched off' : on ? 'Watching for skip buttons' : 'Off on this site';
      setHere(site.name, detail, { switch: on, state: on && settings.enabled ? 'on' : 'off' });
      return;
    }
    // Not a built-in site: Emby, Jellyfin, Plex servers, anything else.
    currentAccessOrigins = [S.settings.matchPattern(key)];
    const granted = await hasAccess(currentAccessOrigins);
    const listed = settings.customSites.includes(key);
    if (granted) {
      const detail = !settings.enabled ? 'Saltum is switched off' : listed ? 'Custom site · watching for skip buttons' : 'Custom site · off';
      setHere(hostname, detail, { switch: listed, state: listed && settings.enabled ? 'on' : 'off' });
    } else {
      setHere(hostname, 'Not a built-in site. Works with Emby, Jellyfin, Plex and other players.', {
        action: 'Enable on this site',
        state: 'idle',
      });
    }
  }

  // Must call permissions.request() straight from the click: Firefox rejects
  // the request if anything is awaited first.
  action.addEventListener('click', () => {
    if (!currentAccessOrigins) return;
    const origins = currentAccessOrigins;
    api.permissions.request({ origins }).then(
      async (granted) => {
        if (granted && !site && key) {
          // The background does this too (permissions.onAdded); doing it here
          // as well makes the popup update straight away.
          settings = await S.settings.update((s) => {
            if (!s.customSites.includes(key)) s.customSites.push(key);
          });
        }
        await renderHere();
      },
      () => renderHere()
    );
  });

  hereSwitch.addEventListener('change', async () => {
    const on = hereSwitch.checked;
    settings = await S.settings.update((s) => {
      if (site) s.sites[site.id] = on;
      else if (key) {
        s.customSites = s.customSites.filter((k) => k !== key);
        if (on) s.customSites.push(key);
      }
    });
    renderHere();
  });

  // ---------- footer ----------

  async function renderStats() {
    $('stats').textContent = ui.statsLine(await ui.loadStats());
  }

  $('open-options').addEventListener('click', () => {
    api.runtime.openOptionsPage();
    window.close();
  });

  api.storage.onChanged.addListener((changes) => {
    if (changes.stats) renderStats();
    if (changes.settings) {
      settings = S.settings.normalize(changes.settings.newValue);
      renderHere();
    }
  });

  await renderHere();
  await renderStats();
  document.body.classList.add('ready');
})();
