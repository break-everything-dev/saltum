/*
 * Saltum: reaching buttons inside *closed* shadow DOM, for the sites that
 * need it (`openShadowRoots: true` in sites.js).
 *
 * A browser extension can read closed shadow roots through its own APIs; a
 * userscript can't. Instead, at document-start, before the player builds
 * its UI, Saltum asks the page to create those roots as open ones. The page
 * still gets the same root object back, so the player works as before; the
 * only difference is that `element.shadowRoot` is no longer null, which is
 * what lets Saltum see the Skip button inside.
 *
 * It works when the userscript manager runs the script in the page (or, in
 * Firefox, with access to it through `unsafeWindow`); elsewhere it quietly
 * does nothing and Saltum carries on without those buttons.
 *
 * Limits: those roots become open to every script on the page, not only
 * Saltum, which is why this is only for sites that need it; and shadow DOM
 * written into the HTML itself (<template shadowrootmode="closed">) never
 * goes through attachShadow, so it stays out of reach.
 */
/* global unsafeWindow, exportFunction, cloneInto */
(function (root) {
  'use strict';
  const S = root.Saltum;
  // Kept here, not on the page's prototype, so the page can't see a marker.
  let done = false;

  /** Returns true if the page's attachShadow now opens closed roots. */
  function openClosedRoots() {
    let pageWin;
    try {
      pageWin = typeof unsafeWindow !== 'undefined' ? unsafeWindow : root.window;
    } catch (_) {
      pageWin = root.window;
    }
    try {
      const proto = pageWin.Element && pageWin.Element.prototype;
      const original = proto && proto.attachShadow;
      if (typeof original !== 'function') return false;
      if (done) return true;

      // Firefox, script outside the page: export the wrapper into the page.
      const exporting = typeof exportFunction === 'function' && pageWin !== root.window;
      const asPageObject = (obj) => (exporting && typeof cloneInto === 'function' ? cloneInto(obj, pageWin) : obj);

      function attachShadow(init) {
        const options = init && init.mode === 'closed' ? asPageObject(Object.assign({}, init, { mode: 'open' })) : init;
        return original.call(this, options);
      }
      if (exporting) exportFunction(attachShadow, proto, { defineAs: 'attachShadow' });
      else proto.attachShadow = attachShadow;
      done = true;
      return true;
    } catch (_) {
      return false;
    }
  }

  S.shadow = { openClosedRoots };
})(globalThis);
