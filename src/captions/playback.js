/*
 * Saltum Captions: understanding what the player is showing.
 *
 * When an episode opens, the player asks its own site how to play it. The
 * answer (JSON) lists, for one audio version of the episode:
 *
 *   audioLocale        "en-US"
 *   hardSubs           videos with subtitles in the picture, per language;
 *                      on a dub, the dub's own language has only the signs.
 *                      "none" is the video without any
 *   subtitles          the same subtitles as files (.ass)
 *   captions           the [CC] tracks as files (.vtt)
 *   stitchedElements   the parts the video is made of. An opener can come
 *                      before "main", the episode itself; caption times
 *                      count from the start of "main"
 *   versions           the episode's other audio versions
 *
 * Which of the videos is on screen shows in the address of the video's
 * manifest. This file only works these things out; it touches nothing.
 */
(function (root) {
  'use strict';
  const S = root.Saltum;

  const PLAY = /\/playback\/v\d+\/([^/]+)\/[^?#]*\/play$/;
  const MANIFEST = /\/manifest\/.*\.(?:mpd|m3u8)$/;
  /** The video without subtitles in the picture. */
  const CLEAN = '';

  const letters = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, ''); // "en-US" and "enus" are the same
  const language = (locale) => String(locale).toLowerCase().split(/[-_]/)[0];

  function path(url, base) {
    try {
      return new URL(String(url), base || undefined).pathname;
    } catch (_) {
      return '';
    }
  }

  /** The episode's id if `url` is the player asking how to play it, else null. */
  function playId(url, base) {
    const m = PLAY.exec(path(url, base));
    return m ? m[1] : null;
  }

  const isManifest = (url) => MANIFEST.test(path(url));

  /** The episode's id in the page's own address, else null. */
  function watchId(pathname) {
    const m = /\/watch\/([^/]+)/.exec(pathname);
    return m ? m[1] : null;
  }

  function files(map) {
    if (!map || typeof map !== 'object') return [];
    return Object.entries(map)
      .filter(([locale, f]) => locale !== 'none' && f && typeof f.url === 'string' && /^https:/.test(f.url))
      .map(([locale, f]) => ({ locale: f.language || locale, url: f.url }));
  }

  /** The parts of the player's answer that matter here, or null if it isn't one. */
  function read(id, json) {
    if (!json || typeof json !== 'object' || !(json.captions || json.subtitles || json.hardSubs)) return null;
    const main = (Array.isArray(json.stitchedElements) ? json.stitchedElements : []).find((e) => e && e.type === 'main');
    const versions = (Array.isArray(json.versions) ? json.versions : []).map((v) => v && v.guid).filter(Boolean);
    return {
      id,
      ids: [id, ...versions],
      audio: String(json.audioLocale || ''),
      start: main && main.start > 0 ? Number(main.start) : 0,
      videos: Object.entries(json.hardSubs || {})
        .filter(([, v]) => v && v.url)
        .map(([locale, v]) => ({ burned: locale === 'none' ? CLEAN : locale, path: path(v.url) })),
      captions: files(json.captions),
      signs: files(json.subtitles),
    };
  }

  /** The language burned into the video behind `manifest`, CLEAN, or null if unknown. */
  function burnedIn(play, manifest) {
    const p = path(manifest);
    const listed = play.videos.filter((v) => v.path === p);
    if (listed.length) return listed.every((v) => v.burned === listed[0].burned) ? listed[0].burned : null;
    if (!p.includes(`/${play.id}/`)) return null;
    // Not listed as such: the address still names the language, or "clean".
    const parts = p.split('/').map(letters);
    if (parts.includes('clean')) return CLEAN;
    const known = [...play.videos.map((v) => v.burned), ...play.signs.map((s) => s.locale), play.audio].filter(Boolean);
    return known.find((locale) => parts.includes(letters(locale))) || null;
  }

  /**
   * What is on screen, from the answers and manifests seen so far (oldest
   * first): { play, burned }, or null when nothing fits this page. `burned`
   * is null if the episode is known but not which of its videos is playing.
   */
  function onScreen(plays, manifests, pageId) {
    const here = plays.filter((p) => !pageId || p.ids.includes(pageId));
    for (let i = manifests.length - 1; i >= 0; i--) {
      for (let k = here.length - 1; k >= 0; k--) {
        const burned = burnedIn(here[k], manifests[i]);
        if (burned !== null) return { play: here[k], burned };
      }
    }
    return here.length ? { play: here[here.length - 1], burned: null } : null;
  }

  /**
   * The files to use, or why there's nothing to add:
   *   { captions, signs }   addresses (signs may be missing)
   *   { reason }            'clean', 'not-dub' or 'no-captions'
   */
  function choose(play, burned) {
    const wanted = burned === null ? play.audio : burned;
    const sameLanguage = (list) =>
      list.find((f) => letters(f.locale) === letters(wanted)) || list.find((f) => language(f.locale) === language(wanted));
    if (burned === CLEAN) return { reason: play.captions.length ? 'clean' : 'no-captions' };
    // Another language than the audio's: full subtitles, not just signs.
    if (language(wanted) !== language(play.audio)) return { reason: 'not-dub' };
    const captions = sameLanguage(play.captions);
    if (!captions) return { reason: 'no-captions' };
    const signs = sameLanguage(play.signs);
    return { captions: captions.url, signs: signs && signs.url };
  }

  S.playback = { CLEAN, playId, isManifest, watchId, read, burnedIn, onScreen, choose };
})(globalThis);
