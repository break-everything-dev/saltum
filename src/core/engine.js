/*
 * Saltum: the detection and clicking engine.
 *
 * Pure DOM code with no browser-extension or userscript APIs, so it runs
 * unchanged in the userscript and under jsdom in unit tests. Everything it
 * needs from the outside comes in through the constructor options.
 */
(function (root) {
  'use strict';
  const S = root.Saltum;

  const CLICKABLE = 'button, [role="button"], a[href], input[type="button"], input[type="submit"]';

  // Likely clickables for the generic text matcher. No plain links: a link
  // that happens to say "skip intro" could open a different title.
  const GENERIC_SELECTOR = [
    'button',
    '[role="button"]',
    '[tabindex]:not([tabindex="-1"])',
    '[class*="skip" i]',
    '[id*="skip" i]',
    '[data-testid*="skip" i]',
    '[data-uia*="skip" i]',
    '[aria-label*="skip" i]',
  ].join(',');

  // Elements whose attribute changes can reveal a button.
  const RELEVANT = 'button, [role="button"], [tabindex], [class*="skip" i], [data-uia], [data-testid]';

  // Roles and elements that are settings, not player buttons.
  const BAD_ROLES = new Set(['switch', 'checkbox', 'radio', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'option', 'tab', 'slider', 'textbox', 'combobox', 'listbox']);
  const BAD_TAGS = new Set(['INPUT', 'SELECT', 'TEXTAREA', 'OPTION', 'LABEL', 'VIDEO', 'BODY', 'HTML']);

  const GENERIC_CATEGORIES = new Set(['intro', 'recap', 'credits']);
  const GENERIC_MAX_TEXT = 40;
  const RULE_MAX_TEXT = 120;

  const DEFAULT_TIMING = {
    settleMs: 150, // a button must be usable this long before we click it
    throttleMs: 200, // at most one mutation-driven scan per this interval
    pollMs: 1000, // periodic scan (shadow DOM, CSS-only visibility changes)
    retryMs: 1200, // re-click an element that is still there after this long
    maxAttempts: 3,
    cooldownMs: { intro: 3000, recap: 3000, credits: 3000, nextEpisode: 15000, stillWatching: 5000 },
    // After Skip Credits on a site with `stuckAtEnd` (see watchStuckEnd).
    stuckEnd: {
      tickMs: 250, // how often to look (often, to see where the skip landed before playback moves on)
      landWithinMs: 4000, // the skip must move the video within this long
      endSlackS: 2, // "the very end": within this many seconds of the video's length
      stallMs: 8000, // and sit there, unmoving, this long (the site's own autoplay goes first)
      watchForMs: 90000, // give up after this long
    },
  };

  // Single-shot categories: never press the same button twice, and at most
  // once per episode (see `memory`).
  const NO_RETRY = new Set(['nextEpisode']);
  // Categories that are pressed once per position in an episode: if the
  // viewer goes back into a segment Saltum already skipped, they want to
  // watch it, so Saltum leaves that button alone.
  const ONCE_PER_POSITION = new Set(['intro', 'recap', 'credits']);
  const MEMORY_LIMIT = 30;
  // Next episode can't be pressed again on the same episode within this
  // long; episodes are longer than this, so the next end card is fine.
  const NEXT_EPISODE_MEMORY_MS = 10 * 60 * 1000;

  class Engine {
    /**
     * @param {object} opts
     * @param {Document} opts.doc
     * @param {object}   opts.site        entry from Saltum.sites (or CUSTOM_SITE)
     * @param {function} opts.getConfig   () => {enabled, categories, delayMs}
     * @param {function} [opts.onSkip]    called once per pressed button
     * @param {function} [opts.onAwake]   (awake) => {}, when a guarded page gains or loses its player
     * @param {function} [opts.log]       debug logger
     * @param {function} [opts.now]       clock (ms)
     * @param {object}   [opts.domApi]    {openOrClosedShadowRoot(el)}, for closed shadow roots
     * @param {function} [opts.measure]   el => DOMRect-like (tests)
     * @param {object}   [opts.timing]    overrides for DEFAULT_TIMING
     */
    constructor(opts) {
      this.doc = opts.doc;
      this.win = this.doc.defaultView;
      this.site = opts.site;
      this.getConfig = opts.getConfig;
      this.onSkip = opts.onSkip || (() => {});
      this.onAwake = opts.onAwake || (() => {});
      this.log = opts.log || (() => {});
      this.now = opts.now || (() => Date.now());
      this.domApi = opts.domApi || null;
      this.measure = opts.measure || ((el) => el.getBoundingClientRect());
      this.timing = Object.assign({}, DEFAULT_TIMING, opts.timing || {});
      this.timing.cooldownMs = Object.assign({}, DEFAULT_TIMING.cooldownMs, (opts.timing || {}).cooldownMs || {});
      this.timing.stuckEnd = Object.assign({}, DEFAULT_TIMING.stuckEnd, (opts.timing || {}).stuckEnd || {});

      this.roots = [this.doc];
      this.observed = new WeakSet();
      this.observers = [];
      this.state = new WeakMap(); // element -> {firstSeen, attempts, lastAttempt, label}
      this.cooldownUntil = {};
      this.memory = new Map(); // episode key -> {category: {before, after}}
      this.badSelectors = new Set();
      this.running = false;
      this.awake = false;
      this.lastScan = 0;
      this.scanTimer = null;
      this.pollTimer = null;
      this.wakeTimer = null;
      this.hasVideo = false;
      this.polls = 0;
      this.stuckWatch = null;
      this.stuckTimer = null;
      this.onMutations = (records) => {
        if (records.some((r) => this.isRelevant(r))) this.requestScan();
      };
    }

    // ---------- lifecycle ----------

    start() {
      if (this.running) return;
      this.running = true;
      if (this.guardOk()) this.wake();
      this.pollTimer = this.win.setInterval(() => this.poll(), this.timing.pollMs);
    }

    stop() {
      this.running = false;
      this.sleep();
      if (this.pollTimer) this.win.clearInterval(this.pollTimer);
      this.pollTimer = null;
    }

    /** Start looking at the page: only once the guard, if any, allows it. */
    wake() {
      this.awake = true;
      this.refreshRoots();
      this.requestScan();
    }

    /** Stop looking at the page: nothing observed, nothing scheduled. */
    sleep() {
      this.awake = false;
      for (const o of this.observers) o.disconnect();
      this.observers = [];
      this.observed = new WeakSet();
      this.roots = [this.doc];
      this.hasVideo = false;
      for (const t of ['scanTimer', 'wakeTimer']) {
        if (this[t]) this.win.clearTimeout(this[t]);
        this[t] = null;
      }
      this.endStuckWatch();
    }

    /**
     * Throttled scan: at most one per throttle interval, and when the
     * browser is idle (within 250 ms) so busy pages don't stutter.
     */
    requestScan() {
      if (!this.running || this.scanTimer) return;
      const wait = Math.max(0, this.lastScan + this.timing.throttleMs - this.now());
      this.scanTimer = this.win.setTimeout(() => {
        const run = () => {
          this.scanTimer = null;
          this.scan();
        };
        if (typeof this.win.requestIdleCallback === 'function') this.win.requestIdleCallback(run, { timeout: 250 });
        else run();
      }, wait);
    }

    /**
     * The once-a-second tick: re-discover shadow roots every other tick
     * (walking a big page isn't free), then scan when the browser is idle.
     * On a page the site's guard rules out it only looks whether the player
     * has appeared.
     */
    poll() {
      if (!this.running) return;
      const ok = this.guardOk();
      if (ok !== this.awake) {
        if (ok) this.wake();
        else this.sleep();
        this.log(ok ? 'the player is here' : 'no player here, sleeping');
        this.onAwake(ok);
        return;
      }
      if (!ok) return;
      this.polls += 1;
      if (this.polls % 2 === 1) this.refreshRoots();
      this.requestScan();
    }

    /**
     * Is a mutation worth a scan? New or removed nodes always are. An
     * attribute change only when it's on, or around, something that could
     * be a button: players animate unrelated elements all the time.
     */
    isRelevant(record) {
      if (record.type !== 'attributes') return true;
      const t = record.target;
      if (!t || t.nodeType !== 1) return false;
      try {
        return t.matches(RELEVANT) || !!t.querySelector(RELEVANT);
      } catch (_) {
        return true;
      }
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
        // Not 'style': players animate it constantly (progress bars). Style-only
        // changes are picked up by the once-a-second poll instead.
        attributeFilter: ['class', 'hidden', 'aria-hidden', 'disabled', 'aria-disabled', 'aria-label'],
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

    /**
     * Accessible-ish label: aria-label, aria-labelledby, text content, title,
     * then the label of an icon inside (aria-label, alt or title).
     */
    labelOf(el) {
      if (!el.getAttribute) return '';
      const aria = el.getAttribute('aria-label');
      if (aria && aria.trim()) return aria;
      const by = el.getAttribute('aria-labelledby');
      if (by) {
        const rootNode = el.getRootNode();
        const text = by
          .split(/\s+/)
          .map((id) => {
            const ref = rootNode.getElementById ? rootNode.getElementById(id) : null;
            return ref ? ref.textContent : '';
          })
          .join(' ')
          .trim();
        if (text) return text;
      }
      const text = (el.textContent || '').trim();
      if (text) return text;
      const title = el.getAttribute('title');
      if (title && title.trim()) return title;
      const inner = el.querySelector && el.querySelector('[aria-label], img[alt], [title]');
      if (inner) return inner.getAttribute('aria-label') || inner.getAttribute('alt') || inner.getAttribute('title') || '';
      return '';
    }

    /**
     * The button's label mentions an episode, or it's a plain "Play"/"Next"
     * button on a card that does. Never a Close or Back button on that card.
     */
    saysEpisode(el, label) {
      if (S.patterns.isEpisodeLabel(label)) return true;
      if (!S.patterns.isPlayLabel(label)) return false;
      const card = el.parentElement;
      const text = card ? (card.textContent || '').slice(0, 200) : '';
      return !!text && S.patterns.mentionsEpisode(text);
    }

    /** An element's own text, if it's short enough to be a button's. */
    shortText(el) {
      const text = (el.textContent || '').trim();
      return text.length <= RULE_MAX_TEXT ? text : '';
    }

    /** A link that navigates somewhere (not "#" or "javascript:"). */
    isNavigationLink(el) {
      const a = el.closest && el.closest('a[href]');
      if (!a) return false;
      const href = (a.getAttribute('href') || '').trim();
      return !(href === '' || href.startsWith('#') || /^javascript:/i.test(href));
    }

    /** Only run on pages that can have a player (see `guard` in sites.js). */
    guardOk() {
      return S.sites.guardOk(this.site, this.doc);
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
            // A label Saltum can't read is taken for the rule's fallback, but
            // not if anything the button shows mentions advertising (its
            // aria-label may only say "Skip").
            if (!category && !S.patterns.isAdText(label, this.shortText(el), this.shortText(matched))) {
              category = rule.fallback || null;
            }
          }
          // End cards that could also recommend something else: only press
          // when the label says it's the next episode.
          if (rule.episodeOnly && !this.saysEpisode(el, label)) continue;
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
            if (!category || !GENERIC_CATEGORIES.has(category)) continue;
            if (this.isNavigationLink(el)) continue;
            // A matching label inside a button (an icon, a <span>) means the
            // button itself is what to press.
            const target = el.closest('button, [role="button"]') || el;
            if (target !== el && this.isNavigationLink(target)) continue;
            matches.push({ el: target, category, label });
          }
        }
        // Prefer the innermost usable element: clicking a wrapper misses the
        // button's handler, but an unusable inner element shouldn't hide a
        // usable outer one.
        const usable = matches.filter((m) => this.isUsable(m.el));
        const pool = usable.length ? usable : matches;
        for (const m of pool) {
          const hasInner = pool.some((o) => o.el !== m.el && m.el.contains(o.el));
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
      if (!cfg.enabled || !this.guardOk()) return null;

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
          // Single-shot buttons stay remembered.
          if (st && !(st.attempts > 0 && NO_RETRY.has(category))) this.state.delete(el);
          continue;
        }
        // Same element, new prompt (e.g. "Skip Credits" became "Skip Recap"):
        // treat it as a new button, with the usual wait.
        if (st && st.attempts > 0 && st.label !== label && !NO_RETRY.has(category)) {
          this.state.delete(el);
          st = null;
        }
        if (!st) {
          st = { firstSeen: now, attempts: 0, lastAttempt: 0, label };
          this.state.set(el, st);
        }

        if (st.attempts === 0) {
          if ((this.cooldownUntil[category] || 0) > now) continue;
          if (this.alreadyHandled(category)) continue;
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
        this.remember(category, video, before);
        this.log('pressing', category, 'via', cand.source, JSON.stringify(cand.label));
        el.click();
        this.onSkip({ category, source: cand.source, label: cand.label, element: el, video, before, at: now });
        if (category === 'credits' && this.site.stuckAtEnd && video) this.watchStuckEnd(video, before, now);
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

    // ---------- stuck at the end after Skip Credits ----------

    /**
     * Some players (Crunchyroll) jump to the very end when Skip Credits is
     * pressed near the end of an episode, then sit there: not paused, no
     * autoplay. For sites with `stuckAtEnd`, after Saltum presses Skip
     * Credits it watches for exactly that and only then presses the
     * player's own next-episode control:
     *   - the skip must land at the very end (so nothing, including a
     *     post-credits scene, is left to watch). Where it landed is read on
     *     the first look after the video jumps; if that's earlier than the
     *     end, Saltum stops watching for good, even when normal playback
     *     reaches the end later;
     *   - the video must then not move for `stallMs` (the site's own
     *     autoplay gets that long to work);
     *   - the episode must still be the same (no autoplay happened), and
     *     "Next episode" must be switched on;
     *   - and next episode wasn't already pressed for this episode.
     * Rewinding, or anything moving the video away from the end, stops it.
     */
    watchStuckEnd(video, before, now) {
      this.stuckWatch = { video, before, key: this.episodeKey(video), startedAt: now, landed: false, lastTime: null, lastMoveAt: now };
      this.log('watching for the player getting stuck at the end');
      this.startStuckTimer();
    }

    startStuckTimer() {
      if (this.stuckTimer) return;
      this.stuckTimer = this.win.setInterval(() => this.checkStuckEnd(), this.timing.stuckEnd.tickMs);
    }

    endStuckWatch(reason) {
      if (this.stuckTimer) this.win.clearInterval(this.stuckTimer);
      this.stuckTimer = null;
      if (this.stuckWatch && reason) this.log('stopped watching the end:', reason);
      this.stuckWatch = null;
      return reason || 'idle';
    }

    /** One look; returns what it decided (for logs and tests). */
    checkStuckEnd() {
      const w = this.stuckWatch;
      if (!w) return 'idle';
      const T = this.timing.stuckEnd;
      const now = this.now();
      const cfg = this.getConfig() || {};
      if (!this.running || !cfg.enabled || !cfg.categories || !cfg.categories.nextEpisode) return this.endStuckWatch('switched off');
      const v = w.video;
      if (!v.isConnected || this.episodeKey(v) !== w.key) return this.endStuckWatch('the episode changed');
      if (now - w.startedAt > T.watchForMs) return this.endStuckWatch('gave up waiting');
      const duration = v.duration;
      const time = v.currentTime;
      if (!Number.isFinite(duration) || duration <= 0) return 'waiting';
      const atEnd = v.ended || time >= duration - T.endSlackS;

      if (!w.landed) {
        const jumped = v.ended || w.before == null || Math.abs(time - w.before) > 1;
        if (!jumped) {
          if (now - w.startedAt >= T.landWithinMs) return this.endStuckWatch('the skip did not move the video');
          return 'waiting';
        }
        // The first look after the jump decides: did it land on the very end?
        if (!atEnd) return this.endStuckWatch('the skip left something to watch');
        w.landed = true;
        w.lastTime = time;
        w.lastMoveAt = now;
        return 'at the end';
      }
      if (!atEnd) return this.endStuckWatch('playback moved away from the end');
      if (Math.abs(time - w.lastTime) > 0.25) {
        w.lastTime = time;
        w.lastMoveAt = now;
        return 'moving';
      }
      if (now - w.lastMoveAt < T.stallMs) return 'waiting';

      // Stuck. Press the player's next-episode control, once. It's on the
      // site's `never` list for every other purpose, and may be hidden with
      // the rest of the controls, so it's looked up directly.
      this.endStuckWatch();
      if (this.alreadyHandled('nextEpisode')) return 'already handled';
      const next = this.deepQuery(this.site.stuckAtEnd.next).find(
        (el) => el.isConnected && !el.disabled && el.getAttribute('aria-disabled') !== 'true'
      );
      if (!next) {
        this.log('stuck at the end, but there is no next episode');
        return 'no next episode';
      }
      this.remember('nextEpisode', v, time);
      this.cooldownUntil.nextEpisode = now + this.timing.cooldownMs.nextEpisode;
      this.log('stuck at the end after Skip Credits: pressing next episode');
      next.click();
      this.onSkip({ category: 'nextEpisode', source: 'stuck-at-end', label: this.labelOf(next), element: next, video: v, before: time, at: now });
      return 'pressed';
    }

    // ---------- per-episode memory ----------

    /**
     * Identifies the episode playing: page path + media source. (Not the
     * length: it can be unknown or still growing when Saltum presses.)
     */
    episodeKey(video) {
      const path = (this.win.location && this.win.location.pathname) || '';
      return video ? `${path}|${video.currentSrc || ''}` : path;
    }

    remember(category, video, before) {
      const key = this.episodeKey(video);
      let entry = this.memory.get(key);
      if (!entry) {
        entry = {};
        this.memory.set(key, entry);
        if (this.memory.size > MEMORY_LIMIT) this.memory.delete(this.memory.keys().next().value);
      }
      const mark = { before, after: null, video, at: this.now() };
      entry[category] = mark;
      // Where the skip landed, once the player has jumped.
      if (video && ONCE_PER_POSITION.has(category)) {
        this.win.setTimeout(() => {
          try {
            mark.after = video.currentTime;
          } catch (_) {
            /* gone */
          }
        }, 1500);
      }
    }

    /**
     * Was this already done for the episode playing now? Next episode: not
     * again for the same episode within NEXT_EPISODE_MEMORY_MS (a slow page
     * can never skip two episodes). Intro/recap/credits: not again while the
     * viewer is back before the point Saltum skipped to (they rewound to
     * watch it); a later segment of the same kind is fine, and so is a
     * second try when the first press didn't move the video.
     */
    alreadyHandled(category) {
      const video = this.mainVideo();
      const entry = this.memory.get(this.episodeKey(video));
      const mark = entry && entry[category];
      if (!mark) return false;
      if (NO_RETRY.has(category)) return this.now() - mark.at < NEXT_EPISODE_MEMORY_MS;
      if (!ONCE_PER_POSITION.has(category) || !video || mark.video !== video) return false;
      if (mark.before == null) return false;
      if (mark.after != null && mark.after - mark.before < 2) return false; // the press didn't take
      const landed = mark.after != null ? mark.after : mark.before;
      if (video.currentTime <= landed + 5) {
        this.log('left', category, 'alone: you went back to watch it');
        return true;
      }
      return false;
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
