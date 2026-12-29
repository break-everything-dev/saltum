/*
 * Saltum Captions: reads a WebVTT caption file (or its older cousin, SRT)
 * into a list of captions sorted by start time:
 *
 *   { start, end, top, line, lines: [[{ text, italic }, ...], ...] }
 *
 * `top` is true for a caption the file itself puts at the top of the
 * picture; `line` is its height in the file (percent), used to keep rows
 * that arrive as separate captions in order. Only italics are kept from the
 * formatting; colours and positions from left to right aren't used.
 */
(function (root) {
  'use strict';
  const S = root.Saltum;

  const CLOCK = '((?:\\d+:)?\\d{1,2}:\\d{2}[.,]\\d{1,3})';
  const TIMING = new RegExp(`^\\s*${CLOCK}\\s+-->\\s+${CLOCK}(.*)$`);
  const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', lrm: '\u200e', rlm: '\u200f' };

  function seconds(clock) {
    return clock.replace(',', '.').split(':').reduce((total, part) => total * 60 + Number(part), 0);
  }

  function decode(text) {
    return text.replace(/&(?:#(\d+)|#x([\da-f]+)|([a-z]+));/gi, (all, dec, hex, name) => {
      if (name) return ENTITIES[name.toLowerCase()] || all;
      const code = dec ? parseInt(dec, 10) : parseInt(hex, 16);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
    });
  }

  /** Lines of text with tags such as <i>, <c.white> and <v Name> resolved. */
  function readLines(rows) {
    let italic = 0;
    const lines = [];
    for (const row of rows) {
      const runs = [];
      for (const part of row.replace(/\{\\[^}]*\}/g, '').split(/(<[^>]*>)/)) {
        if (/^<i[.\s>]/i.test(part)) italic++;
        else if (/^<\/i>/i.test(part)) italic = Math.max(0, italic - 1);
        else if (!/^<[^>]*>$/.test(part) && part) runs.push({ text: decode(part), italic: italic > 0 });
      }
      if (runs.some((r) => r.text.trim())) lines.push(runs);
    }
    return lines;
  }

  /** "line:10%" (percent from the top) or "line:0" (rows; negative ones count from the bottom). */
  function height(settings) {
    const m = /(?:^|\s)line:(-?\d+(?:\.\d+)?)(%?)/.exec(settings);
    if (!m) return null;
    const n = Number(m[1]);
    if (m[2]) return n;
    return n < 0 ? 100 + n * 6 : Math.min(100, n * 6);
  }

  function parse(text) {
    const captions = [];
    const blocks = String(text).replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').split(/\n[ \t]*\n+/);
    for (const block of blocks) {
      const rows = block.split('\n');
      const at = rows.findIndex((r) => TIMING.test(r));
      if (at < 0) continue; // the header, notes, styles
      const m = TIMING.exec(rows[at]);
      const start = seconds(m[1]);
      const end = seconds(m[2]);
      const lines = readLines(rows.slice(at + 1));
      if (!(end > start) || !lines.length) continue;
      const line = height(m[3]);
      const top = (line != null && line < 45) || /\{\\an[789]\}/.test(block);
      captions.push({ start, end, top, line: line == null ? 100 : line, lines });
    }
    // Array.sort is stable: captions with the same start stay in file order.
    return captions.sort((a, b) => a.start - b.start || a.line - b.line);
  }

  S.vtt = { parse, seconds };
})(globalThis);
