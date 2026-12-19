/*
 * Saltum: a small on-screen confirmation ("Skipped intro").
 * Lives in a closed shadow root so the page's CSS can't touch it, and goes
 * inside the fullscreen element when there is one, so it shows in fullscreen.
 */
(function (root) {
  'use strict';
  const S = root.Saltum;

  const CSS = `
    :host { all: initial; }
    .toast {
      position: fixed; top: 7vh; left: 50%; transform: translate(-50%, -8px);
      z-index: 2147483647; pointer-events: none;
      display: flex; align-items: center; gap: 0.55em;
      padding: 0.55em 1.1em 0.55em 0.85em; border-radius: 999px;
      background: rgba(17, 17, 27, 0.82); color: #fff;
      font: 600 clamp(16px, 1.6vw, 26px)/1.2 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      letter-spacing: 0.01em; box-shadow: 0 6px 24px rgba(0, 0, 0, 0.35);
      opacity: 0; transition: opacity 180ms ease, transform 180ms ease;
    }
    .toast.show { opacity: 1; transform: translate(-50%, 0); }
    svg { width: 1.15em; height: 1.15em; flex: none; }
    @media (prefers-reduced-motion: reduce) { .toast { transition: none; } }
  `;

  const SVG_NS = 'http://www.w3.org/2000/svg';

  function icon(doc) {
    const svg = doc.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = doc.createElementNS(SVG_NS, 'path');
    // Same shape as the skip glyph in the app icon.
    path.setAttribute('d', 'M3 7l9 5-9 5zM12 7l9 5-9 5z');
    path.setAttribute('fill', '#c4f04d');
    svg.appendChild(path);
    return svg;
  }

  let current = null;

  function shadowOf(el, domApi) {
    if (!el) return null;
    if (el.shadowRoot) return el.shadowRoot;
    try {
      if (domApi && domApi.openOrClosedShadowRoot) return domApi.openOrClosedShadowRoot(el) || null;
      if ('openOrClosedShadowRoot' in el) return el.openOrClosedShadowRoot || null;
    } catch (_) {
      /* not allowed */
    }
    return null;
  }

  /** Where the toast can be seen: inside the fullscreen element if any. */
  function container(doc, domApi) {
    const fs = doc.fullscreenElement || doc.webkitFullscreenElement || null;
    if (fs && !/^(VIDEO|IFRAME|CANVAS|IMG|EMBED|OBJECT)$/.test(fs.tagName)) {
      return shadowOf(fs, domApi) || fs;
    }
    return doc.body || doc.documentElement;
  }

  /** Show `text` for `ms` milliseconds. Replaces any toast still showing. */
  function show(doc, text, opts) {
    const o = opts || {};
    const ms = o.ms || 2200;
    try {
      if (current) current.remove();
      const host = doc.createElement('saltum-toast');
      host.setAttribute('data-saltum', '');
      const sr = host.attachShadow({ mode: 'closed' });
      const style = doc.createElement('style');
      style.textContent = CSS;
      const box = doc.createElement('div');
      box.className = 'toast';
      box.setAttribute('role', 'status');
      box.appendChild(icon(doc));
      const label = doc.createElement('span');
      label.textContent = text;
      box.appendChild(label);
      sr.append(style, box);
      container(doc, o.domApi).appendChild(host);
      current = host;
      const win = doc.defaultView;
      win.requestAnimationFrame(() => win.requestAnimationFrame(() => box.classList.add('show')));
      win.setTimeout(() => box.classList.remove('show'), ms);
      win.setTimeout(() => {
        host.remove();
        if (current === host) current = null;
      }, ms + 250);
      return host;
    } catch (_) {
      return null; // never let feedback break skipping
    }
  }

  S.toast = { show };
})(globalThis);
