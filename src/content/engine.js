/*
 * Saltum: the detection and clicking engine.
 *
 * Pure DOM code with no extension APIs, so it runs unchanged in content
 * scripts, in the demo page and under jsdom in unit tests. Everything it
 * needs from the outside comes in through the constructor options.
 */
(function (root) {
  'use strict';
  const S = root.Saltum;

  const CLICKABLE = 'button, [role="button"], a[href], input[type="button"], input[type="submit"]';

  // Likely clickables for the generic text matcher.
  const GENERIC_SELECTOR = [
    'button',
    '[role="button"]',
    'a[href]',
    '[tabindex]:not([tabindex="-1"])',
    '[class*="skip" i]',
    '[id*="skip" i]',
    '[data-testid*="skip" i]',
    '[data-uia*="skip" i]',
    '[aria-label*="skip" i]',
  ].join(',');

  // Roles and elements that are settings, not player buttons.
  const BAD_ROLES = new Set(['switch', 'checkbox', 'radio', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'option', 'tab', 'slider', 'textbox', 'combobox', 'listbox']);
  const BAD_TAGS = new Set(['INPUT', 'SELECT', 'TEXTAREA', 'OPTION', 'LABEL', 'VIDEO', 'BODY', 'HTML']);

  const GENERIC_CATEGORIES = new Set(['intro', 'recap', 'credits']);
  const GENERIC_MAX_TEXT = 40;
  const RULE_MAX_TEXT = 120;

  const DEFAULT_TIMING = {
    settleMs: 150, // a button must be usable this long before we click it
    throttleMs: 150, // at most one mutation-driven scan per this interval
    pollMs: 1000, // periodic scan (shadow DOM, CSS-only visibility changes)
    retryMs: 1200, // re-click an element that is still there after this long
    maxAttempts: 3,
    cooldownMs: { intro: 3000, recap: 3000, credits: 3000, nextEpisode: 15000, stillWatching: 5000 },
  };

  // Single-shot categories: never press the same button twice.
  const NO_RETRY = new Set(['nextEpisode']);

  class Engine {
    /**
     * @param {object} opts
     * @param {Document} opts.doc
     * @param {object}   opts.site        entry from Saltum.sites (or CUSTOM_SITE)
     * @param {function} opts.getConfig   () => {enabled, categories, delayMs}
     * @param {function} [opts.onSkip]    called once per pressed button
     * @param {function} [opts.log]       debug logger
     * @param {function} [opts.now]       clock (ms)
     * @param {object}   [opts.domApi]    chrome.dom, for closed shadow roots
     * @param {function} [opts.measure]   el => DOMRect-like (tests)
     * @param {object}   [opts.timing]    overrides for DEFAULT_TIMING
     */
    constructor(opts) {
      this.doc = opts.doc;
      this.win = this.doc.defaultView;
      this.site = opts.site;
      this.getConfig = opts.getConfig;
      this.onSkip = opts.onSkip || (() => {});
      this.log = opts.log || (() => {});
      this.now = opts.now || (() => Date.now());
      this.domApi = opts.domApi || null;
      this.measure = opts.measure || ((el) => el.getBoundingClientRect());
      this.timing = Object.assign({}, DEFAULT_TIMING, opts.timing || {});
      this.timing.cooldownMs = Object.assign({}, DEFAULT_TIMING.cooldownMs, (opts.timing || {}).cooldownMs || {});

      this.roots = [this.doc];
      this.observed = new WeakSet();
      this.observers = [];
      this.state = new WeakMap(); // element -> {firstSeen, attempts, lastAttempt}
      this.cooldownUntil = {};
      this.badSelectors = new Set();
      this.running = false;
      this.lastScan = 0;
      this.scanTimer = null;
      this.pollTimer = null;
      this.wakeTimer = null;
      this.hasVideo = false;
      this.onMutations = () => this.requestScan();
    }

    // ---------- lifecycle ----------

    start() {
      if (this.running) return;
      this.running = true;
      this.refreshRoots();
      this.pollTimer = this.win.setInterval(() => {
        this.refreshRoots();
        this.scan();
      }, this.timing.pollMs);
      this.requestScan();
    }

    stop() {
      this.running = false;
      for (const o of this.observers) o.disconnect();
      this.observers = [];
      this.observed = new WeakSet();
      for (const t of ['scanTimer', 'wakeTimer']) {
        if (this[t]) this.win.clearTimeout(this[t]);
        this[t] = null;
      }
      if (this.pollTimer) this.win.clearInterval(this.pollTimer);
      this.pollTimer = null;
    }

    /** Throttled scan: immediately if idle long enough, else once at the end. */
    requestScan() {
      if (!this.running || this.scanTimer) return;
      const wait = Math.max(0, this.lastScan + this.timing.throttleMs - this.now());
      this.scanTimer = this.win.setTimeout(() => {
        this.scanTimer = null;
        this.scan();
      }, wait);
    }

    /** Make sure a scan happens at (about) time `at`. */
    wakeAt(at) {
      if (!this.running) return;
      const delay = Math.max(0, at - this.now()) + 5;
      if (this.wakeTimer) this.win.clearTimeout(this.wakeTimer);
      this.wakeTimer = this.win.setTimeout(() => {
        this.wakeTimer = null;
        this.scan();
      }, delay);
    }

    // ---------- shadow DOM ----------

    shadowOf(el) {
      if (el.shadowRoot) return el.shadowRoot;
      // Closed roots: only custom elements are worth the API call.
      if (!el.localName || el.localName.indexOf('-') === -1) return null;
      try {
        if (this.domApi && this.domApi.openOrClosedShadowRoot) return this.domApi.openOrClosedShadowRoot(el) || null;
        if ('openOrClosedShadowRoot' in el) return el.openOrClosedShadowRoot || null; // Firefox
      } catch (_) {
        /* not allowed here */
      }
      return null;
    }

    /** Re-discover every reachable shadow root and observe new ones. */
    refreshRoots() {
      const roots = [this.doc];
      const seen = new Set();
      const NodeFilter = this.win.NodeFilter;
      const visit = (rootNode) => {
        const walker = this.doc.createTreeWalker(rootNode, NodeFilter.SHOW_ELEMENT);
        let node;
        while ((node = walker.nextNode())) {
          if (node.hasAttribute('data-saltum')) continue; // our own toast
          const sr = this.shadowOf(node);
          if (sr && !seen.has(sr)) {
            seen.add(sr);
            roots.push(sr);
            visit(sr);
          }
        }
      };
      visit(this.doc);
      this.roots = roots;
      if (this.running) for (const r of roots) this.observe(r);
      this.hasVideo = roots.some((r) => r.querySelector('video'));
    }

    observe(rootNode) {
      if (this.observed.has(rootNode)) return;
      this.observed.add(rootNode);
      const target = rootNode.nodeType === 9 ? rootNode.documentElement || rootNode : rootNode;
      const mo = new this.win.MutationObserver(this.onMutations);
      mo.observe(target, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['class', 'style', 'hidden', 'aria-hidden', 'disabled', 'aria-disabled', 'aria-label'],
      });
      this.observers.push(mo);
    }

    // ---------- querying ----------

    queryAll(rootNode, css) {
      if (this.badSelectors.has(css)) return [];
      try {
        return Array.from(rootNode.querySelectorAll(css));
      } catch (e) {
        this.badSelectors.add(css);
        this.log('selector not supported here:', css);
        return [];
      }
    }

    /** Query every root; ">>>" steps descend into shadow roots. */
    deepQuery(css) {
      const steps = css.split('>>>').map((s) => s.trim()).filter(Boolean);
      let found = [];
      for (const r of this.roots) found.push(...this.queryAll(r, steps[0]));
      for (let i = 1; i < steps.length; i++) {
        const next = [];
        for (const host of found) {
          const sr = this.shadowOf(host);
          if (sr) next.push(...this.queryAll(sr, steps[i]));
        }
        found = next;
      }
      return found;
    }

    /** Accessible-ish label: aria-label, else title, else text content. */
    labelOf(el) {
      const aria = el.getAttribute && el.getAttribute('aria-label');
      if (aria && aria.trim()) return aria;
      const text = (el.textContent || '').trim();
      if (text) return text;
      const title = el.getAttribute && el.getAttribute('title');
      return title || '';
    }

    /** If a rule matched a wrapper, click the button inside it. */
    clickTarget(el) {
      if (el.matches && el.matches(CLICKABLE)) return el;
      const inner = el.querySelector && el.querySelector(CLICKABLE);
      return inner || el;
    }

    collectCandidates() {
      const out = [];
      const seen = new Set();
      const add = (el, category, source, label) => {
        if (!el || seen.has(el)) return;
        seen.add(el);
        out.push({ el, category, source, label });
      };

      for (const rule of this.site.rules || []) {
        for (const matched of this.deepQuery(rule.css)) {
          const el = this.clickTarget(matched);
          let category = rule.category;
          const label = this.labelOf(el) || this.labelOf(matched);
          if (category === 'auto') {
            category = label.length <= RULE_MAX_TEXT ? S.patterns.classify(label) : null;
            if (!category) category = rule.fallback || null;
          }
          if (category) add(el, category, 'rule', label);
        }
      }

      if (this.site.generic !== false && this.hasVideo) {
        const matches = [];
        for (const r of this.roots) {
          for (const el of this.queryAll(r, GENERIC_SELECTOR)) {
            if (seen.has(el)) continue;
            const label = this.labelOf(el);
            if (!label || label.length > GENERIC_MAX_TEXT * 2) continue;
            if (S.patterns.normalizeText(label).length > GENERIC_MAX_TEXT) continue;
            const category = S.patterns.classify(label);
            if (category && GENERIC_CATEGORIES.has(category)) matches.push({ el, category, label });
          }
        }
        // Prefer the innermost element: clicking a wrapper misses the button's handler.
        for (const m of matches) {
          const hasInner = matches.some((o) => o !== m && m.el.contains(o.el));
          if (!hasInner) add(m.el, m.category, 'text', m.label);
        }
      }
      return out;
    }

    // ---------- safety ----------

    isNever(el) {
      for (const css of this.site.never || []) {
        try {
          if (el.matches(css) || el.closest(css)) return true;
        } catch (_) {
          /* unsupported selector */
        }
      }
      return false;
    }

    hasBadRole(el) {
      if (BAD_TAGS.has(el.tagName) && !(el.tagName === 'INPUT' && /^(button|submit)$/i.test(el.type))) return true;
      const role = (el.getAttribute('role') || '').toLowerCase();
      return BAD_ROLES.has(role) || el.hasAttribute('aria-checked') || el.hasAttribute('aria-pressed');
    }

    isExcluded(el, label) {
      const get = (a) => el.getAttribute(a);
      if (S.patterns.isExcludedText(label, get('aria-label'), get('title'))) return true;
      const cls = typeof el.className === 'string' ? el.className : get('class');
      return S.patterns.isExcludedAttr(cls, get('id'), get('data-uia'), get('data-testid'));
    }

    /** Visible, enabled, in the viewport and able to receive clicks. */
    isUsable(el) {
      if (!el.isConnected) return false;
      if (el.disabled || el.getAttribute('aria-disabled') === 'true' || el.closest('[inert]')) return false;
      if (typeof el.checkVisibility === 'function') {
        if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true, checkOpacity: true, checkVisibilityCSS: true })) return false;
      } else if (!this.visibleByStyle(el)) {
        return false;
      }
      const style = this.win.getComputedStyle(el);
      if (style.pointerEvents === 'none' || style.visibility === 'hidden') return false;
      const r = this.measure(el);
      if (!r || r.width < 1 || r.height < 1) return false;
      const vw = this.win.innerWidth || this.doc.documentElement.clientWidth;
      const vh = this.win.innerHeight || this.doc.documentElement.clientHeight;
      if (vw && vh && (r.right <= 0 || r.bottom <= 0 || r.left >= vw || r.top >= vh)) return false;
      return true;
    }

    /** Fallback when checkVisibility() is missing: walk up through hosts. */
    visibleByStyle(el) {
      for (let n = el; n && n.nodeType === 1; ) {
        const s = this.win.getComputedStyle(n);
        if (s.display === 'none' || s.visibility === 'hidden' || parseFloat(s.opacity) === 0) return false;
        if (n.hidden) return false;
        const parent = n.parentNode;
        n = parent && parent.nodeType === 11 ? parent.host : parent;
      }
      return true;
    }

    // ---------- scanning ----------

    scan() {
      if (!this.running) return null;
      this.lastScan = this.now();
      const cfg = this.getConfig() || {};
      if (!cfg.enabled) return null;

      const now = this.now();
      const wait = this.timing.settleMs + Math.max(0, cfg.delayMs || 0);
      let earliestWake = Infinity;

      for (const cand of this.collectCandidates()) {
        const { el, category, label } = cand;
        if (!cfg.categories || !cfg.categories[category]) continue;
        if (this.isNever(el) || this.hasBadRole(el) || this.isExcluded(el, label)) continue;

        let st = this.state.get(el);
        if (!this.isUsable(el)) {
          // Gone or hidden: forget it. Players reuse one element for several
          // prompts (intro now, recap later), so the next showing is new.
          if (st) this.state.delete(el);
          continue;
        }
        if (!st) {
          st = { firstSeen: now, attempts: 0, lastAttempt: 0 };
          this.state.set(el, st);
        }

        if (st.attempts === 0) {
          if ((this.cooldownUntil[category] || 0) > now) continue;
          if (now - st.firstSeen < wait) {
            earliestWake = Math.min(earliestWake, st.firstSeen + wait);
            continue;
          }
        } else {
          if (st.attempts >= this.timing.maxAttempts || NO_RETRY.has(category)) continue;
          if (now - st.lastAttempt < this.timing.retryMs) {
            earliestWake = Math.min(earliestWake, st.lastAttempt + this.timing.retryMs);
            continue;
          }
        }

        this.press(cand, st, now);
        return cand;
      }
      if (earliestWake !== Infinity) this.wakeAt(earliestWake);
      return null;
    }

    press(cand, st, now) {
      const { el, category } = cand;
      st.attempts += 1;
      st.lastAttempt = now;
      const first = st.attempts === 1;
      const video = first ? this.mainVideo() : null;
      const before = video ? video.currentTime : null;

      if (first) {
        this.cooldownUntil[category] = now + (this.timing.cooldownMs[category] || 3000);
        this.log('pressing', category, 'via', cand.source, JSON.stringify(cand.label));
        el.click();
        this.onSkip({ category, source: cand.source, label: cand.label, element: el, video, before, at: now });
      } else {
        this.log('still there, pressing again', category, 'attempt', st.attempts);
        this.dispatchPointerClick(el);
      }
      // Check back in case the button survives the click.
      if (!NO_RETRY.has(category) && st.attempts < this.timing.maxAttempts) this.wakeAt(now + this.timing.retryMs);
    }

    /** Full pointer + mouse sequence for players that ignore a bare click(). */
    dispatchPointerClick(el) {
      const r = this.measure(el);
      const base = {
        bubbles: true,
        cancelable: true,
        composed: true,
        clientX: r.left + r.width / 2,
        clientY: r.top + r.height / 2,
        button: 0,
        view: this.win,
      };
      const W = this.win;
      const fire = (Ctor, type, extra) => {
        try {
          el.dispatchEvent(new Ctor(type, Object.assign({}, base, extra || {})));
        } catch (_) {
          /* constructor unsupported */
        }
      };
      const pointer = { pointerId: 1, pointerType: 'mouse', isPrimary: true };
      if (W.PointerEvent) fire(W.PointerEvent, 'pointerdown', pointer);
      fire(W.MouseEvent, 'mousedown', { buttons: 1 });
      if (W.PointerEvent) fire(W.PointerEvent, 'pointerup', pointer);
      fire(W.MouseEvent, 'mouseup');
      fire(W.MouseEvent, 'click');
    }

    /** The video most likely being watched: playing first, then largest. */
    mainVideo() {
      let best = null;
      let bestScore = -1;
      for (const r of this.roots) {
        for (const v of r.querySelectorAll('video')) {
          let area = 0;
          try {
            const rect = this.measure(v);
            area = rect.width * rect.height;
          } catch (_) {
            /* detached */
          }
          const score = (v.paused ? 0 : 1e9) + area;
          if (score > bestScore) {
            best = v;
            bestScore = score;
          }
        }
      }
      return best;
    }
  }

  S.Engine = Engine;
  S.Engine.DEFAULT_TIMING = DEFAULT_TIMING;
  S.Engine.GENERIC_SELECTOR = GENERIC_SELECTOR;
})(globalThis);
