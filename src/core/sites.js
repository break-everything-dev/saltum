/*
 * Saltum: built-in streaming sites.
 *
 * Each site has:
 *   id        stable identifier used in settings (never rename)
 *   name      display name
 *   hosts     hostname suffixes this site covers (runtime detection)
 *   matches   the userscript's @match patterns
 *   rules     ordered selector rules; first visible, allowed match wins
 *               css:         CSS selector; ">>>" descends into a host's shadow root
 *               category:    a category id, or "auto" to classify by text
 *               fallback:    category to use when "auto" text is unrecognised
 *               episodeOnly: only press when the label says "episode" (end
 *                            cards that might recommend something else)
 *   never     selectors that must never be clicked (checked on every candidate)
 *   guard     {hosts, css}: on those hosts, stay asleep until `css` is on the
 *             page (see guardOk below)
 *   stuckAtEnd {next}: after Saltum presses Skip Credits, if the player
 *             sits frozen at the very end, press `next` (see engine.js,
 *             watchStuckEnd); only for players known to get stuck
 *   openShadowRoots  make the page's closed shadow roots readable (see
 *             userscript/shadow.js); only for sites that need it
 *   generic   run the multilingual text matcher as a safety net (default true)
 *
 * The selectors are short identifiers used by the sites' players. Many were
 * looked up in the open-source extension Streaming enhanced (GPL-3.0,
 * github.com/Dreamlinerm/Netflix-Prime-Auto-Skip); nothing else from that
 * project is used here. They change from time to time; the text matcher
 * keeps working when they do. See docs/SITES.md.
 */
(function (root) {
  'use strict';
  const S = root.Saltum;

  const AMAZON_HOSTS = ['amazon.com', 'amazon.co.uk', 'amazon.de', 'amazon.co.jp'];

  const SITES = [
    {
      id: 'netflix',
      name: 'Netflix',
      hosts: ['netflix.com'],
      matches: ['*://*.netflix.com/*'],
      rules: [
        { css: 'button[data-uia="player-skip-intro"]', category: 'intro' },
        { css: 'button[data-uia="player-skip-recap"]', category: 'recap' },
        { css: 'button[data-uia="player-skip-preplay"]', category: 'recap' },
        { css: 'button[data-uia="next-episode-seamless-button"]', category: 'nextEpisode' },
        { css: 'button[data-uia="next-episode-seamless-button-draining"]', category: 'nextEpisode' },
        { css: 'button[data-uia="interrupt-autoplay-continue"]', category: 'stillWatching' },
      ],
      never: ['[data-uia="watch-credits-seamless-button"]', '[data-uia="control-next"]'],
    },
    {
      id: 'primevideo',
      name: 'Prime Video',
      hosts: ['primevideo.com'].concat(AMAZON_HOSTS),
      matches: ['*://*.primevideo.com/*'].concat(
        ...AMAZON_HOSTS.map((h) => [`*://*.${h}/gp/video/*`, `*://*.${h}/*/dp/*`, `*://*.${h}/dp/*`])
      ),
      rules: [
        { css: '[class*="atvwebplayersdk-skipelement-button"]', category: 'auto', fallback: 'intro' },
        { css: 'button[class*="skipelement"]', category: 'auto', fallback: 'intro' },
        { css: '[class*="atvwebplayersdk-nextupcard-button"]', category: 'nextEpisode', episodeOnly: true },
      ],
      // Amazon plays Prime Video titles on its ordinary /dp/ pages, the same
      // addresses every product uses, so @match can't be narrower. Until the
      // Prime Video player is there, Saltum leaves those pages alone.
      guard: {
        hosts: AMAZON_HOSTS,
        css: '[class*="atvwebplayersdk"], .webPlayerSDKContainer, #dv-web-player',
      },
      never: [
        '[class*="nextupcardhide-button"]',
        '[class*="adtimeindicator"]',
        '[class*="ad-skip"]',
        '#atvwebplayersdk-next-episode-button',
      ],
    },
    {
      id: 'disneyplus',
      name: 'Disney+',
      hosts: ['disneyplus.com'],
      matches: ['*://*.disneyplus.com/*'],
      rules: [
        { css: 'skip-overlay >>> skip-button >>> button', category: 'auto', fallback: 'intro' },
        { css: 'button.skip__button', category: 'auto', fallback: 'intro' },
        { css: 'up-next-lite-v1 >>> button', category: 'nextEpisode', episodeOnly: true },
        { css: 'button[data-testid="up-next-play-button"]', category: 'nextEpisode', episodeOnly: true },
      ],
      never: ['[data-testid="icon-restart"]'],
    },
    {
      id: 'hbomax',
      name: 'HBO Max',
      hosts: ['max.com', 'hbomax.com'],
      matches: ['*://*.max.com/*', '*://*.hbomax.com/*'],
      rules: [
        { css: '[data-testid="player-ux-skip-button"]', category: 'auto', fallback: 'intro' },
        { css: 'button[class*="SkipButton-"]', category: 'auto', fallback: 'intro' },
        { css: '[data-testid="player-ux-up-next-button"]', category: 'nextEpisode', episodeOnly: true },
        { css: 'button[class*="UpNextButton-"]', category: 'nextEpisode', episodeOnly: true },
      ],
      never: ['button[class*="DismissButton-"]'],
    },
    {
      id: 'crunchyroll',
      name: 'Crunchyroll',
      hosts: ['crunchyroll.com'],
      matches: ['*://*.crunchyroll.com/*'],
      rules: [
        { css: 'button:has(svg[data-testid="skip-intro-icon"])', category: 'auto', fallback: 'intro' },
        { css: '[data-testid="skipButton"] [role="button"]', category: 'auto', fallback: 'intro' },
        { css: '[data-testid="skipButton"]', category: 'auto', fallback: 'intro' },
      ],
      // The player's own "next episode" control is permanent: never press it
      // as a skip button...
      never: ['[data-testid="next-episode-button"]'],
      // ...except when Skip Credits near the end leaves the player frozen at
      // the very end, without its usual autoplay.
      stuckAtEnd: { next: '[data-testid="next-episode-button"]' },
    },
    {
      id: 'paramountplus',
      name: 'Paramount+',
      hosts: ['paramountplus.com'],
      matches: ['*://*.paramountplus.com/*'],
      rules: [
        { css: 'button.skip-button', category: 'auto', fallback: 'intro' },
        { css: 'div[class*="end-card-panel-"] button.play-button', category: 'nextEpisode', episodeOnly: true },
      ],
      never: ['div[class*="end-card-panel-"] button#close-btn'],
    },
    {
      id: 'hulu',
      name: 'Hulu',
      hosts: ['hulu.com'],
      matches: ['*://*.hulu.com/*'],
      rules: [],
      never: [],
    },
    {
      id: 'appletv',
      name: 'Apple TV+',
      hosts: ['tv.apple.com'],
      matches: ['*://tv.apple.com/*'],
      rules: [],
      never: [],
      // Its player is built from web components; reach closed ones too.
      openShadowRoots: true,
    },
    {
      id: 'peacock',
      name: 'Peacock',
      hosts: ['peacocktv.com'],
      matches: ['*://*.peacocktv.com/*'],
      rules: [],
      never: [],
    },
    {
      id: 'plex',
      name: 'Plex',
      hosts: ['app.plex.tv'],
      matches: ['*://app.plex.tv/*'],
      rules: [],
      never: [],
    },
    {
      id: 'hidive',
      name: 'HIDIVE',
      hosts: ['hidive.com'],
      matches: ['*://*.hidive.com/*'],
      rules: [],
      never: [],
    },
    {
      id: 'hotstar',
      name: 'JioHotstar',
      hosts: ['hotstar.com'],
      matches: ['*://*.hotstar.com/*'],
      rules: [],
      never: [],
    },
  ];

  /** Pseudo-site used on origins the user enabled themselves. */
  const CUSTOM_SITE = { id: 'custom', name: 'This site', hosts: [], matches: [], rules: [], never: [] };

  function hostMatches(hostname, suffix) {
    return hostname === suffix || hostname.endsWith('.' + suffix);
  }

  /** The built-in site for a hostname, or null. */
  function forHostname(hostname) {
    const h = String(hostname || '').toLowerCase();
    if (!h) return null;
    for (const site of SITES) {
      if (site.hosts.some((suffix) => hostMatches(h, suffix))) return site;
    }
    return null;
  }

  function byId(id) {
    return SITES.find((s) => s.id === id) || null;
  }

  /**
   * Can this page have the site's player? Always, unless the site has a
   * `guard` for this host; then only while its selector matches. One look,
   * no walking or observing of the page.
   */
  function guardOk(site, doc) {
    const g = site.guard;
    if (!g) return true;
    const loc = doc.defaultView && doc.defaultView.location;
    const host = (loc && loc.hostname) || '';
    if (!g.hosts.some((h) => hostMatches(host, h))) return true;
    return !!doc.querySelector(g.css);
  }

  /** All @match patterns for built-in sites. */
  function allMatches() {
    return [...new Set(SITES.flatMap((s) => s.matches))];
  }

  S.sites = { SITES, CUSTOM_SITE, forHostname, byId, allMatches, hostMatches, guardOk };
})(globalThis);
