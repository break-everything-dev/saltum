/*
 * Saltum: the shared namespace. Loaded first.
 *
 * Every file hangs its part on `globalThis.Saltum`. In the userscript build
 * `globalThis` is a private object (see scripts/build.mjs), so nothing is
 * added to the page's window; in unit tests it is the jsdom window.
 */
(function (root) {
  'use strict';
  root.Saltum = root.Saltum || {};
})(globalThis);
