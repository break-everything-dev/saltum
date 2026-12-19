/*
 * Saltum: the on-screen confirmation ("Skipped intro").
 * Lives in a closed shadow root so the page's CSS can't touch it, and goes
 * inside the fullscreen element when there is one, so it shows in fullscreen.
 * It is sized to be readable at a distance: in fullscreen it scales
 * with the screen; otherwise it sits at the top of the video it refers to,
 * scaled to that video.
 */
(function (root) {
  'use strict';
  const S = root.Saltum;

  const CSS = `
    :host { all: initial; }
    .toast {
      position: fixed; top: var(--y, 7vh); left: var(--x, 50%); transform: translate(-50%, -8px);
      z-index: 2147483647; pointer-events: none;
      display: flex; align-items: center; gap: 0.55em;
      padding: 0.55em 1.1em 0.55em 0.85em; border-radius: 999px;
      background: rgba(17, 17, 27, 0.82); color: #fff;
      font: 600 var(--size, clamp(20px, 3.8vh, 56px))/1.2 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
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

  function fullscreenOf(doc) {
    return doc.fullscreenElement || doc.webkitFullscreenElement || null;
  }

  /** Where the toast can be seen: inside the fullscreen element if any. */
  function container(doc, domApi) {
    const fs = fullscreenOf(doc);
    if (fs && !/^(VIDEO|IFRAME|CANVAS|IMG|EMBED|OBJECT)$/.test(fs.tagName)) {
      return shadowOf(fs, domApi) || fs;
    }
    return doc.body || doc.documentElement;
  }

  /**
   * Position and size. Fullscreen: top centre, scaled to the screen height.
   * Windowed with a video big enough to matter: top centre of that video,
   * scaled to it. Otherwise the defaults in CSS.
   */
  function placement(doc, anchor) {
    if (fullscreenOf(doc) || !anchor || anchor.width < 240 || anchor.height < 135) return null;
    return {
      x: `${Math.round(anchor.left + anchor.width / 2)}px`,
      y: `${Math.round(Math.max(8, anchor.top + Math.max(12, anchor.height * 0.07)))}px`,
      size: `${Math.round(Math.min(48, Math.max(16, anchor.height * 0.05)))}px`,
    };
  }

  /**
   * Show `text`. Options: ms (how long, default 3500), anchor (the video's
   * DOMRect), domApi (for closed shadow roots). Replaces any toast showing.
   */
  function show(doc, text, opts) {
    const o = opts || {};
    const ms = o.ms || 3500;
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
      const place = placement(doc, o.anchor);
      if (place) {
        box.style.setProperty('--x', place.x);
        box.style.setProperty('--y', place.y);
        box.style.setProperty('--size', place.size);
      }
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

  S.toast = { show, placement };
})(globalThis);
