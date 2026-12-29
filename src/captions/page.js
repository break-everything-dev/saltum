/*
 * Saltum Captions: the only file that deals with the network.
 *
 *   listen()  reads along when the player asks its site how to play an
 *             episode, and notices which video it then opens. The player's
 *             own requests and answers pass through untouched.
 *   load()    downloads a caption or signs file that this answer lists,
 *             from the address given there. Nothing else is requested.
 */
/* global unsafeWindow, exportFunction, GM_xmlhttpRequest */
(function (root) {
  'use strict';
  const S = root.Saltum;
  const win = root.window;

  const given = typeof unsafeWindow !== 'undefined' ? unsafeWindow : win;
  /** The page's window itself (Firefox can hand out a protected view of it). */
  const page = given.wrappedJSObject || given;

  /**
   * Managers usually run a script inside the page. When a page forbids that,
   * they run it beside the page (Firefox), with built-in objects of its own;
   * the page can't use plain functions or objects from there.
   */
  const beside = page.Object !== Object;
  /** The page's own object, not a protected view of it. */
  const own = (x) => (beside && x && x.wrappedJSObject) || x;
  /** A function of ours that the page can call. */
  const lend = (fn) => (beside ? exportFunction(fn, page) : fn);
  const originalFetch = page.fetch;

  /**
   * Call onPlay(id, json) for each answer about an episode and
   * onManifest(url) for each video opened. Has to run before the player
   * starts; onMissed() says that it didn't. Returns false if the page can't
   * be reached.
   */
  function listen({ onPlay, onManifest, onMissed }) {
    if (typeof originalFetch !== 'function') return false;
    if (beside && typeof exportFunction !== 'function') return false; // nothing the page could use
    const asked = new Set();

    function readAlong(input, answer) {
      const url = typeof input === 'string' ? input : (input && (input.url || input.href)) || '';
      const id = S.playback.playId(url, win.location.href);
      if (!id) return;
      asked.add(id);
      const ignore = lend(() => {}); // failures are the page's business
      const read = lend((text) => {
        try {
          onPlay(id, JSON.parse(text));
        } catch (_) {
          /* not the answer we know */
        }
      });
      const copy = lend((response) => {
        if (response.ok) response.clone().text().then(read, ignore);
      });
      answer.then(copy, ignore);
    }

    // Passes everything on, so the page gets back exactly what its own fetch
    // returned.
    function fetch(input, init) {
      const answer = originalFetch.call(page, own(input), own(init));
      try {
        readAlong(input, answer);
      } catch (_) {
        /* never get between the page and its own request */
      }
      return answer;
    }

    try {
      if (beside) exportFunction(fetch, page, { defineAs: 'fetch' });
      else page.fetch = fetch;
    } catch (_) {
      return false;
    }

    // The browser keeps a list of what the page has loaded; that shows which
    // video was opened without touching any more of the page.
    try {
      new win.PerformanceObserver((list) => {
        for (const { name } of list.getEntries()) {
          if (S.playback.isManifest(name)) onManifest(name);
          const id = S.playback.playId(name);
          if (id && !asked.has(id)) onMissed();
        }
      }).observe({ type: 'resource', buffered: true });
    } catch (_) {
      /* without it, main.js falls back to what it knows */
    }
    return true;
  }

  /** The page's own fetch, as the player would use it; other sites get no cookies. */
  function loadAsPage(url) {
    return new Promise((resolve, reject) => {
      const failed = lend(() => reject(new Error('blocked, or no connection')));
      const answered = lend((response) => {
        if (response.ok) response.text().then(lend(resolve), failed);
        else reject(new Error(`HTTP ${response.status}`));
      });
      originalFetch.call(page, url).then(answered, failed);
    });
  }

  /** The manager's download, allowed only for the @connect hosts. */
  function loadAsManager(url) {
    return new Promise((resolve, reject) => {
      GM_xmlhttpRequest({
        method: 'GET',
        url,
        anonymous: true, // no cookies
        timeout: 15000,
        onload: (r) => (r.status === 200 ? resolve(r.responseText) : reject(new Error(`HTTP ${r.status}`))),
        onerror: () => reject(new Error('no connection')),
        ontimeout: () => reject(new Error('no answer')),
      });
    });
  }

  /** Text of a caption or signs file. */
  function load(url) {
    return loadAsPage(url).catch((e) => {
      // Some of these files are closed to web pages.
      const allowed = /(^|\.)crunchyroll(cdn)?\.com$/.test(new URL(url).hostname);
      if (!allowed || typeof GM_xmlhttpRequest !== 'function') throw e;
      return loadAsManager(url);
    });
  }

  S.page = { listen, load };
})(globalThis);
