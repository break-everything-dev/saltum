/*
 * Saltum Captions: where the translated signs are.
 *
 * The signs are already part of the picture. This reads the same signs from
 * their subtitle file (.ass) to learn when and roughly where they appear,
 * so that captions can keep clear of them. Nothing here is drawn.
 *
 * Places are fractions of the picture: 0 is the top or left edge, 1 the
 * bottom or right one. Text sizes are estimates, which is all this needs.
 */
(function (root) {
  'use strict';
  const S = root.Saltum;

  /** Width of a character and height of a row, relative to the font size. */
  const CHAR = 0.5;
  const ROW = 1.2;

  /** "Format: A, B, C" and "Key: 1, 2, 3" as an object; the last field keeps its commas. */
  function fields(format, line) {
    const values = line.slice(line.indexOf(':') + 1).split(',');
    const out = {};
    format.forEach((name, i) => {
      out[name] = (i === format.length - 1 ? values.slice(i).join(',') : values[i] || '').trim();
    });
    return out;
  }

  const numberOr = (value, fallback) => (Number.isFinite(parseFloat(value)) ? parseFloat(value) : fallback);

  /** One line of the file as { start, end, left, right, top, bottom, placed }, or null. */
  function box(event, styles, screen) {
    const text = event.Text || '';
    if (/\\p[1-9]/.test(text)) return null; // a drawing, not text
    const rows = text.replace(/\{[^}]*\}/g, '').split(/\\N/i).map((r) => r.replace(/\\h/g, ' ').trim()).filter(Boolean);
    if (!rows.length) return null;
    const style = styles[event.Style] || styles.Default || {};
    const size = numberOr((/\\fs(\d+(?:\.\d+)?)/.exec(text) || [])[1], numberOr(style.Fontsize, 48));
    const align = numberOr((/\\an([1-9])/.exec(text) || [])[1], numberOr(style.Alignment, 2));
    const own = (name) => numberOr(event[name], 0) || numberOr(style[name], 0);

    const longest = Math.max(...rows.map((r) => r.length)) * size * CHAR;
    const room = Math.max(size, screen.width - own('MarginL') - own('MarginR'));
    const place = /\\(?:pos|move)\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)/.exec(text);
    const width = place ? longest : Math.min(longest, room);
    const height = (place ? rows.length : rows.reduce((n, r) => n + Math.ceil((r.length * size * CHAR) / room), 0)) * size * ROW;

    // Alignment is laid out like a number pad: 1-3 bottom, 4-6 middle, 7-9 top.
    const column = (align - 1) % 3; // 0 left, 1 centre, 2 right
    const level = Math.floor((align - 1) / 3); // 0 bottom, 1 middle, 2 top
    let x;
    let y;
    if (place) {
      x = Number(place[1]) - (width * column) / 2;
      y = Number(place[2]) - (height * (2 - level)) / 2;
    } else {
      x = [own('MarginL'), (screen.width - width) / 2, screen.width - own('MarginR') - width][column];
      y = [screen.height - own('MarginV') - height, (screen.height - height) / 2, own('MarginV')][level];
    }
    return {
      start: S.vtt.seconds(event.Start || '0'),
      end: S.vtt.seconds(event.End || '0'),
      left: x / screen.width,
      right: (x + width) / screen.width,
      top: y / screen.height,
      bottom: (y + height) / screen.height,
      placed: !!place,
    };
  }

  /** Every text in the file, sorted by start time. */
  function parse(text) {
    const screen = { width: 384, height: 288 }; // the format's own defaults
    const styles = {};
    const out = [];
    let format = [];
    let section = '';
    for (const line of String(text).replace(/^\ufeff/, '').split(/\r\n?|\n/)) {
      const head = /^\s*\[(.+)\]\s*$/.exec(line);
      if (head) {
        section = head[1].toLowerCase();
        format = [];
      } else if (/^PlayRes[XY]\s*:/i.test(line)) {
        const n = numberOr(line.split(':')[1], 0);
        if (n > 0) screen[/^PlayResX/i.test(line) ? 'width' : 'height'] = n;
      } else if (/^Format\s*:/i.test(line)) {
        format = line.slice(line.indexOf(':') + 1).split(',').map((f) => f.trim());
      } else if (/^Style\s*:/i.test(line) && /styles/.test(section)) {
        const style = fields(format, line);
        styles[style.Name] = style;
      } else if (/^Dialogue\s*:/i.test(line) && section === 'events') {
        const b = box(fields(format, line), styles, screen);
        if (b && b.end > b.start) out.push(b);
      }
    }
    return out.sort((a, b) => a.start - b.start);
  }

  // ---------- keeping captions clear of signs ----------

  /** How far captions stay from the edge, and the gap to a sign. */
  const EDGE = 0.07;
  const GAP = 0.012;

  /**
   * Where to put a caption: { from: 'bottom' | 'top', at } with `at` as the
   * distance from that edge. It is decided once for the caption's whole
   * time on screen, so it never jumps while somebody is reading it.
   * `size` is the height of the caption's text as a fraction of the picture.
   */
  function place(caption, signs, size) {
    const chars = Math.max(...caption.lines.map((runs) => runs.reduce((n, r) => n + r.text.length, 0)));
    const height = caption.lines.length * size * 1.35;
    const half = Math.min(0.45, (chars * size * CHAR * 9) / 16 / 2 + 0.02);
    const near = signs.filter(
      (s) => s.start < caption.end && s.end > caption.start && s.right > 0.5 - half && s.left < 0.5 + half
    );
    const inTheWay = (top) => near.filter((s) => s.top < top + height && s.bottom > top);

    const atTop = { from: 'top', at: EDGE };
    if (caption.top) return atTop;
    let top = 1 - EDGE - height;
    for (let hits = inTheWay(top), tries = 0; hits.length && tries < 20; hits = inTheWay(top), tries++) {
      top = Math.min(...hits.map((s) => s.top)) - GAP - height;
      // Halfway up the picture is no place for a caption: use the top edge
      // if it is free, and otherwise stay at the bottom, on top of the sign.
      if (top < 0.45) return inTheWay(EDGE).length ? { from: 'bottom', at: EDGE } : atTop;
    }
    return { from: 'bottom', at: Math.max(0, 1 - top - height) };
  }

  /**
   * True when the "signs" already include the spoken lines, as on some older
   * dubs. Then captions would only show everything twice.
   */
  function carryDialogue(signs, captions) {
    const spoken = captions.filter((c) => !/^\s*[[(♪]/.test(c.lines[0][0].text));
    if (spoken.length < 20) return false;
    const subtitles = signs.filter((s) => !s.placed && s.top > 0.5);
    let from = 0;
    const covered = spoken.filter((c) => {
      while (from < subtitles.length && subtitles[from].end < c.start - 30) from++;
      for (let i = from; i < subtitles.length && subtitles[i].start < c.end; i++) {
        const shared = Math.min(c.end, subtitles[i].end) - Math.max(c.start, subtitles[i].start);
        if (shared > (c.end - c.start) / 2) return true;
      }
      return false;
    });
    return covered.length > spoken.length * 0.6;
  }

  S.signs = { parse, place, carryDialogue };
})(globalThis);
