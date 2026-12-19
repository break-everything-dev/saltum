/* Saltum: settings page (also the welcome page after install). */
(async function () {
  'use strict';
  const S = globalThis.Saltum;
  const api = S.api;
  const ui = S.ui;
  const { el } = ui;
  const $ = (id) => document.getElementById(id);

  let settings = await S.settings.load();

  async function set(mutate) {
    settings = await S.settings.update(mutate);
    return settings;
  }

  async function hasAccess(origins) {
    try {
      return await api.permissions.contains({ origins });
    } catch (_) {
      return false;
    }
  }

  // ---------- general ----------

  const general = [
    { id: 'opt-enabled', label: 'Saltum on', hint: 'Switch everything off without uninstalling.', get: () => settings.enabled, set: (v) => (s) => { s.enabled = v; } },
    { id: 'opt-toast', label: 'Show a confirmation', hint: 'A small "Skipped intro" note on screen, also in fullscreen.', get: () => settings.toast, set: (v) => (s) => { s.toast = v; } },
  ];
  const generalInputs = {};
  for (const g of general) {
    const { row, input } = ui.switchRow({ id: g.id, label: g.label, hint: g.hint, checked: g.get(), onChange: (v) => set(g.set(v)) });
    generalInputs[g.id] = input;
    $('general').append(row);
  }

  const delay = $('delay');
  function syncDelay() {
    const values = [...delay.options].map((o) => Number(o.value));
    const nearest = values.reduce((a, b) => (Math.abs(b - settings.delayMs) < Math.abs(a - settings.delayMs) ? b : a));
    delay.value = String(nearest);
  }
  delay.addEventListener('change', () => set((s) => { s.delayMs = Number(delay.value); }));

  // ---------- categories ----------

  const catInputs = {};
  for (const c of S.settings.CATEGORIES) {
    const info = S.settings.CATEGORY_INFO[c];
    const { row, input } = ui.switchRow({
      id: `opt-cat-${c}`,
      label: info.label,
      hint: info.hint,
      checked: settings.categories[c],
      onChange: (v) => set((s) => { s.categories[c] = v; }),
    });
    catInputs[c] = input;
    $('categories').append(row);
  }

  // ---------- built-in sites ----------

  async function renderSites() {
    const box = $('sites');
    const rows = [];
    for (const site of S.sites.SITES) {
      const access = await hasAccess(site.matches);
      const method = site.rules.length ? 'Site rules + text matching' : 'Text matching';
      const input = el('input', { type: 'checkbox', id: `site-${site.id}` });
      input.checked = S.settings.siteEnabled(settings, site.id);
      input.addEventListener('change', () => set((s) => { s.sites[site.id] = input.checked; }));
      let status;
      if (access) {
        status = el('small', { text: method });
      } else {
        const btn = el('button', { class: 'link', type: 'button', text: 'Allow access' });
        // permissions.request must be the first thing the click does (Firefox).
        btn.addEventListener('click', () => api.permissions.request({ origins: site.matches }).then(renderAll, renderAll));
        status = el('small', {}, el('span', { class: 'status warn', text: 'Needs access · ' }), btn);
      }
      rows.push(
        el(
          'div',
          { class: 'row' },
          el('span', { class: 'text' }, el('strong', { text: site.name }), status),
          el('label', { class: 'switch', title: `Saltum on ${site.name}` }, input, el('span', { class: 'track', 'aria-hidden': 'true' }), el('span', { class: 'sr', text: `Saltum on ${site.name}` }))
        )
      );
    }
    box.replaceChildren(...rows);
  }

  // ---------- custom sites ----------

  async function grantedCustomKeys() {
    const out = [];
    // Keys that have access but were switched off are still worth listing.
    let all = [];
    try {
      all = ((await api.permissions.getAll()).origins || [])
        .map((p) => /^(https?):\/\/([^/*]+)\/\*$/.exec(p))
        .filter(Boolean)
        .map((m) => `${m[1]}://${m[2]}`);
    } catch (_) {
      all = [];
    }
    for (const key of new Set([...settings.customSites, ...all])) {
      if (S.sites.forHostname(new URL(key).hostname)) continue; // built-in
      out.push(key);
    }
    return out;
  }

  async function renderCustom() {
    const box = $('custom');
    const keys = await grantedCustomKeys();
    if (!keys.length) {
      box.replaceChildren(el('p', { class: 'empty', text: 'No sites added yet.' }));
      return;
    }
    const rows = [];
    for (const key of keys) {
      const access = await hasAccess([S.settings.matchPattern(key)]);
      const on = settings.customSites.includes(key);
      const input = el('input', { type: 'checkbox', id: `custom-${key}` });
      input.checked = on && access;
      input.disabled = !access;
      input.addEventListener('change', () =>
        set((s) => {
          s.customSites = s.customSites.filter((k) => k !== key);
          if (input.checked) s.customSites.push(key);
        })
      );
      const remove = el('button', { class: 'link', type: 'button', text: 'Remove' });
      remove.addEventListener('click', async () => {
        try {
          await api.permissions.remove({ origins: [S.settings.matchPattern(key)] });
        } catch (_) {
          /* already gone */
        }
        await set((s) => { s.customSites = s.customSites.filter((k) => k !== key); });
        renderAll();
      });
      const detail = access ? 'Any port on this host · ' : 'Access was removed · ';
      rows.push(
        el(
          'div',
          { class: 'row' },
          el('span', { class: 'text' }, el('strong', { text: key }), el('small', {}, detail, remove)),
          el('label', { class: 'switch' }, input, el('span', { class: 'track', 'aria-hidden': 'true' }), el('span', { class: 'sr', text: `Saltum on ${key}` }))
        )
      );
    }
    box.replaceChildren(...rows);
  }

  $('add-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const raw = $('add-url').value.trim();
    const key = S.settings.siteKey(/^https?:\/\//i.test(raw) ? raw : `http://${raw}`);
    const msg = $('add-msg');
    if (!key) {
      msg.textContent = 'That does not look like a web address.';
      return;
    }
    if (S.sites.forHostname(new URL(key).hostname)) {
      msg.textContent = 'That one is already built in; see Streaming sites above.';
      return;
    }
    api.permissions.request({ origins: [S.settings.matchPattern(key)] }).then(
      async (granted) => {
        if (granted) {
          await set((s) => { if (!s.customSites.includes(key)) s.customSites.push(key); });
          $('add-url').value = '';
          msg.textContent = `Added ${key}. Reload its tab if it was already open.`;
        } else {
          msg.textContent = 'Saltum needs that permission to work on the site.';
        }
        renderAll();
      },
      () => { msg.textContent = 'The browser refused that address.'; }
    );
  });

  // ---------- stats ----------

  async function renderStats() {
    const stats = await ui.loadStats();
    const counts = (stats && stats.counts) || {};
    const tiles = [
      ['Intros', counts.intro],
      ['Recaps', counts.recap],
      ['Credits', counts.credits],
      ['Next episodes', counts.nextEpisode],
      ['Still watching', counts.stillWatching],
      ['Time saved', null, ui.formatDuration((stats && stats.secondsSaved) || 0)],
    ];
    $('stats').replaceChildren(
      el('div', { class: 'stats-grid' }, ...tiles.map(([label, n, text]) => el('div', { class: 'stat' }, el('b', { text: text != null ? text : String(n || 0) }), el('span', { text: label }))))
    );
  }
  $('reset-stats').addEventListener('click', async () => {
    await ui.ask({ type: 'resetStats' });
    renderStats();
  });

  // ---------- troubleshooting ----------

  const debug = ui.switchRow({
    id: 'opt-debug',
    label: 'Log to the browser console',
    hint: 'Shows what Saltum found and pressed, prefixed with [Saltum]. Useful when reporting a site.',
    checked: settings.debug,
    onChange: (v) => set((s) => { s.debug = v; }),
  });
  $('advanced').append(debug.row);

  // ---------- welcome ----------

  async function renderWelcome() {
    const missing = [];
    for (const site of S.sites.SITES) if (!(await hasAccess(site.matches))) missing.push(site);
    const hash = location.hash.replace('#', '');
    const box = $('welcome');
    if (missing.length) {
      box.hidden = false;
      box.classList.add('warn');
      $('welcome-title').textContent = 'One more step';
      $('welcome-text').textContent = `Your browser hasn't given Saltum access to ${missing.map((s) => s.name).join(', ')}. Saltum only reads those sites, and only to find skip buttons.`;
      const btn = $('grant-all');
      btn.hidden = false;
      btn.onclick = () => api.permissions.request({ origins: S.sites.allMatches() }).then(renderAll, renderAll);
    } else if (hash === 'welcome' || hash === 'installed') {
      box.hidden = false;
      box.classList.remove('warn');
      $('welcome-title').textContent = 'Saltum is ready';
      $('welcome-text').textContent = 'Start a show on a supported site and Saltum does the rest. Want to see it work first? The demo player shows a few skip buttons and lets Saltum press them.';
      $('grant-all').hidden = true;
    } else {
      box.hidden = true;
    }
  }

  // ---------- render ----------

  function syncInputs() {
    generalInputs['opt-enabled'].checked = settings.enabled;
    generalInputs['opt-toast'].checked = settings.toast;
    debug.input.checked = settings.debug;
    for (const c of S.settings.CATEGORIES) catInputs[c].checked = settings.categories[c];
    syncDelay();
  }

  async function renderAll() {
    syncInputs();
    await Promise.all([renderSites(), renderCustom(), renderStats(), renderWelcome()]);
  }

  api.storage.onChanged.addListener((changes) => {
    if (changes.settings) {
      settings = S.settings.normalize(changes.settings.newValue);
      syncInputs();
      renderCustom();
    }
    if (changes.stats) renderStats();
  });
  if (api.permissions.onAdded) api.permissions.onAdded.addListener(() => renderAll());
  if (api.permissions.onRemoved) api.permissions.onRemoved.addListener(() => renderAll());

  $('version').textContent = `Saltum ${api.runtime.getManifest().version}`;
  await renderAll();
  document.body.classList.add('ready');
})();
