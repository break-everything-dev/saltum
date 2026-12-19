/*
 * Saltum: shared namespace and browser API shim.
 * Loaded first in every context (content scripts, background, pages).
 * In content scripts this lives in the extension's isolated world, so the
 * page never sees `Saltum`.
 */
(function (root) {
  'use strict';
  const S = (root.Saltum = root.Saltum || {});

  // Firefox exposes the promise-based `browser`; Chromium's MV3 `chrome`
  // returns promises too. Undefined in unit tests, which is fine: the
  // engine itself never touches extension APIs.
  const browserNs = root.browser && root.browser.runtime ? root.browser : null;
  const chromeNs = root.chrome && root.chrome.runtime ? root.chrome : null;
  S.api = browserNs || chromeNs || null;

  // Chromium exposes chrome.dom.openOrClosedShadowRoot to content scripts;
  // Firefox exposes element.openOrClosedShadowRoot. Keep a reference to the
  // Chromium one even when `browser` is the main namespace (polyfills).
  S.domApi = (chromeNs && chromeNs.dom) || (browserNs && browserNs.dom) || null;
})(globalThis);
