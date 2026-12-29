/*
 * Saltum Captions: draws the captions over the video.
 *
 * The text lives in a shadow root, so the page's CSS can't touch it.
 * It goes next to the video, inside the player, so it shows in fullscreen
 * and stays below the player's controls. It never reacts to the mouse.
 */
(function (root) {
  'use strict';
  const S = root.Saltum;

  const CSS = `
    :host { all: initial; position: absolute; left: 0; top: 0; pointer-events: none; }
    .picture { position: absolute; overflow: hidden; }
    .group {
      position: absolute; left: 0; right: 0; text-align: center;
      color: #fff; font: 500 1em/1.35 system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", sans-serif;
    }
    .row { display: block; }
    .row > span {
      padding: 0.08em 0.4em; white-space: pre-wrap;
      background: rgba(0, 0, 0, 0.72); -webkit-box-decoration-break: clone; box-decoration-break: clone;
    }
    i { font-style: italic; }
  `;

  class Overlay {
    constructor(doc) {
      this.doc = doc;
      this.host = doc.createElement('saltum-captions');
      this.shadow = this.host.attachShadow({ mode: 'open' });
      const style = doc.createElement('style');
      style.textContent = CSS;
      this.picture = doc.createElement('div');
      this.picture.className = 'picture';
      this.shadow.append(style, this.picture);
      this.shown = '';
    }

    /** Put the overlay on `video`'s picture; `size` is the text height as a fraction of it. */
    attach(video, size) {
      const parent = video.parentElement;
      if (this.host.parentElement !== parent) parent.appendChild(this.host);
      const v = video.getBoundingClientRect();
      const o = this.host.getBoundingClientRect(); // where "left: 0; top: 0" is in this player
      // The picture inside the video's box, without the black bars.
      const ratio = video.videoWidth && video.videoHeight ? video.videoWidth / video.videoHeight : v.width / v.height || 16 / 9;
      const width = Math.min(v.width, v.height * ratio);
      const height = width / ratio;
      const css = this.picture.style;
      css.left = `${Math.round(v.left - o.left + (v.width - width) / 2)}px`;
      css.top = `${Math.round(v.top - o.top + (v.height - height) / 2)}px`;
      css.width = `${Math.round(width)}px`;
      css.height = `${Math.round(height)}px`;
      css.fontSize = `${Math.max(12, height * size).toFixed(1)}px`;
    }

    /** Show these captions (each with its `place`), replacing what's there. */
    draw(captions) {
      const key = captions.map((c) => c.id).join(' ');
      if (key === this.shown) return;
      this.shown = key;
      // Captions for the same spot are stacked, not drawn over each other.
      const groups = new Map();
      for (const c of captions) {
        const spot = `${c.place.from}: ${(c.place.at * 100).toFixed(1)}%`;
        groups.set(spot, [...(groups.get(spot) || []), c]);
      }
      const nodes = [];
      for (const [spot, list] of groups) {
        const group = this.doc.createElement('div');
        group.className = 'group';
        group.style.cssText = spot;
        for (const c of list.sort((a, b) => a.line - b.line || a.start - b.start)) {
          for (const runs of c.lines) group.append(this.row(runs));
        }
        nodes.push(group);
      }
      this.picture.replaceChildren(...nodes);
    }

    row(runs) {
      const row = this.doc.createElement('div');
      row.className = 'row';
      const box = this.doc.createElement('span');
      for (const run of runs) {
        const el = this.doc.createElement(run.italic ? 'i' : 'span');
        el.textContent = run.text;
        box.append(el);
      }
      row.append(box);
      return row;
    }

    remove() {
      this.draw([]);
      this.host.remove();
    }
  }

  S.Overlay = Overlay;
})(globalThis);
