/* Saltum: small helpers shared by the popup and the options page. */
(function (root) {
  'use strict';
  const S = root.Saltum;

  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'text') node.textContent = v;
      else if (k === 'class') node.className = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v === true ? '' : v);
    }
    for (const c of children) if (c != null) node.append(c);
    return node;
  }

  /** A labelled switch row. Returns {row, input}. */
  function switchRow({ id, label, hint, checked, onChange }) {
    const input = el('input', { type: 'checkbox', id });
    input.checked = !!checked;
    input.addEventListener('change', () => onChange(input.checked));
    const row = el(
      'label',
      { class: 'row', for: id },
      el('span', { class: 'text' }, el('strong', { text: label }), hint ? el('small', { text: hint }) : null),
      el('span', { class: 'switch' }, input, el('span', { class: 'track', 'aria-hidden': 'true' }))
    );
    return { row, input };
  }

  /** "1 h 5 min", "12 min", "40 s". */
  function formatDuration(seconds) {
    const s = Math.max(0, Math.round(Number(seconds) || 0));
    if (s < 60) return `${s} s`;
    const m = Math.round(s / 60);
    if (m < 60) return `${m} min`;
    const h = Math.floor(m / 60);
    const rest = m % 60;
    return rest ? `${h} h ${rest} min` : `${h} h`;
  }

  function totalSkips(stats) {
    if (!stats || !stats.counts) return 0;
    return Object.values(stats.counts).reduce((a, b) => a + (Number(b) || 0), 0);
  }

  function statsLine(stats) {
    const n = totalSkips(stats);
    if (!n) return 'Nothing skipped yet';
    const saved = stats.secondsSaved ? ` · ${formatDuration(stats.secondsSaved)} saved` : '';
    return `${n} ${n === 1 ? 'skip' : 'skips'}${saved}`;
  }

  async function loadStats() {
    try {
      return (await S.api.storage.local.get('stats')).stats || null;
    } catch (_) {
      return null;
    }
  }

  /** Ask the background something; resolves null if it can't answer. */
  async function ask(message) {
    try {
      const r = await S.api.runtime.sendMessage(message);
      return r === undefined ? null : r;
    } catch (_) {
      return null;
    }
  }

  S.ui = { el, switchRow, formatDuration, totalSkips, statsLine, loadStats, ask };
})(globalThis);
