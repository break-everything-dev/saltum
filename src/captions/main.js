/*
 * Saltum Captions: userscript entry point (Tampermonkey, Violentmonkey).
 *
 * On a dub, Crunchyroll's "English" subtitles are only the translated signs,
 * drawn into the picture, and "English [CC]" is only the spoken lines. The
 * player shows one or the other. With "English" chosen, this adds the
 * spoken lines on top, so both are there. (Any language works that has both.)
 *
 * What is what is worked out in playback.js; the network is in page.js.
 */
/* global GM_getValue, GM_setValue, GM_registerMenuCommand, GM_unregisterMenuCommand, GM_addValueChangeListener */
(function (root) {
  'use strict';
  const S = root.Saltum;
  const win = root.window;
  const doc = win.document;

  const SIZES = { small: 0.042, normal: 0.052, large: 0.068 }; // of the picture's height
  const LOOK_MS = 500; // how often to check what's playing
  const DRAW_MS = 50; // how often to check the time while it plays
  const RETRY_MS = 5000;
  const SETTLE_MS = 5000; // how long to wait to see which video is opened
  const MAX_TRIES = 3;

  // ---------- settings ----------

  function normalize(raw) {
    const s = raw && typeof raw === 'object' ? raw : {};
    return { version: 1, enabled: s.enabled !== false, size: Object.hasOwn(SIZES, s.size) ? s.size : 'normal' };
  }
  let settings = normalize(GM_getValue('settings', null));

  function save() {
    GM_setValue('settings', settings);
    apply();
  }

  // ---------- what the player told us ----------

  const plays = []; // newest last
  const manifests = [];
  const remember = (list, item) => {
    list.push(item);
    if (list.length > 20) list.shift();
  };
  let listening = false;
  let missed = false;

  function startListening() {
    if (listening) return;
    listening = S.page.listen({
      onPlay(id, json) {
        const play = S.playback.read(id, json);
        if (play) remember(plays, { ...play, seenAt: Date.now() });
      },
      onManifest: (url) => remember(manifests, url),
      onMissed() {
        missed = true;
      },
    });
  }

  // ---------- the episode's captions ----------

  /** The current pair of files: { key, state, captions, signs, tries, problem }. */
  let episode = null;
  let video = null;
  let timers = [];
  const overlay = new S.Overlay(doc);

  /** The files from `choice`, ready to draw. */
  async function prepare(target, choice) {
    target.state = 'loading';
    target.tries++;
    try {
      const [text, signsText] = await Promise.all([
        S.page.load(choice.captions),
        // Captions work without knowing where the signs are.
        choice.signs ? S.page.load(choice.signs).catch(() => '') : '',
      ]);
      const captions = S.vtt.parse(text);
      if (!captions.length) throw new Error('the file has no captions in it');
      const signs = S.signs.parse(signsText);
      target.captions = captions.map((c, id) => ({ ...c, id }));
      target.signs = signs;
      target.state = S.signs.carryDialogue(signs, captions) ? 'dialogue' : 'ready';
      placeAll(target);
    } catch (e) {
      target.state = 'failed';
      target.problem = String((e && e.message) || e);
      target.retryAt = Date.now() + RETRY_MS;
    }
    buildMenu();
  }

  function placeAll(target) {
    const size = SIZES[settings.size];
    for (const c of target.captions || []) c.place = S.signs.place(c, target.signs, size);
  }

  /** The biggest video on the page: the player, not a preview. */
  function findVideo() {
    let best = null;
    let area = 0;
    for (const v of doc.querySelectorAll('video')) {
      const r = v.getBoundingClientRect();
      if (r.width * r.height > area) {
        best = v;
        area = r.width * r.height;
      }
    }
    return best;
  }

  /** Is this the episode, going by its length, and not an ad? */
  function isEpisode(v) {
    const last = episode.captions[episode.captions.length - 1].end;
    return v.duration > (episode.start + last) / 2;
  }

  /**
   * Is the player writing captions itself, as with "English [CC]"? Only asked
   * when it isn't clear which video is playing; it writes them in a list.
   */
  function playerHasCaptions() {
    return [...video.parentElement.querySelectorAll('ul')].some((list) => list.textContent.trim());
  }

  /** What to add right now: the choice from playback.js, or a reason not to. */
  function decide(now) {
    if (!now) return { reason: 'none' };
    if (now.burned === null && Date.now() - now.play.seenAt < SETTLE_MS) return { reason: 'none' };
    return S.playback.choose(now.play, now.burned);
  }

  /** Every LOOK_MS: follow the player from episode to episode. */
  function look() {
    const now = S.playback.onScreen(plays, manifests, S.playback.watchId(win.location.pathname));
    const choice = decide(now);
    // The files' addresses are signed anew for each answer; compare without that.
    const key = choice.reason || `${choice.captions.split('?')[0]} ${now.play.start}`;
    if (!episode || episode.key !== key) {
      episode = { key, state: choice.reason || 'new', tries: 0, start: now ? now.play.start : 0 };
      overlay.draw([]);
    }
    episode.burned = now ? now.burned : null;
    episode.language = now ? now.play.audio : '';
    if (episode.state === 'new' || (episode.state === 'failed' && episode.tries < MAX_TRIES && Date.now() > episode.retryAt)) {
      prepare(episode, choice);
    }
    buildMenu();
    video = episode.state === 'ready' ? findVideo() : null;
    if (video && isEpisode(video)) overlay.attach(video, SIZES[settings.size]);
    else {
      video = null;
      overlay.remove();
    }
  }

  /** Every DRAW_MS: the captions for this moment. */
  function draw() {
    if (!video || !episode || episode.state !== 'ready') return;
    const t = video.currentTime - episode.start;
    const due = episode.captions.filter((c) => c.start <= t && t < c.end);
    overlay.draw(due.length && episode.burned === null && playerHasCaptions() ? [] : due);
  }

  function apply() {
    for (const t of timers) win.clearInterval(t);
    timers = [];
    if (settings.enabled) {
      startListening();
      if (episode) placeAll(episode);
      overlay.draw([]); // redrawn in the new size
      timers = [win.setInterval(look, LOOK_MS), win.setInterval(draw, DRAW_MS)];
    } else {
      episode = null;
      video = null;
      overlay.remove();
    }
    buildMenu();
  }

  // ---------- the manager's menu ----------

  function languageName(locale) {
    try {
      return new Intl.DisplayNames(['en'], { type: 'language' }).of(locale.split('-')[0]);
    } catch (_) {
      return locale;
    }
  }

  /** What is happening with this episode, in a few words. */
  function status() {
    const name = episode && episode.language ? languageName(episode.language) : 'English';
    if (!listening) return "can't read this player; reload the page";
    switch (episode ? episode.state : 'none') {
      case 'ready':
        return 'captions added';
      case 'new':
      case 'loading':
        return 'loading the captions…';
      case 'failed':
        return `couldn't load the captions (${episode.problem})`;
      case 'clean':
        return `choose "${name}" in the player, without [CC]`;
      case 'dialogue':
      case 'not-dub':
        return 'its subtitles already have the spoken lines';
      case 'no-captions':
        return `Crunchyroll has no ${name} [CC] for it`;
      default:
        return missed ? 'started after the player; reload the page' : 'none is playing here yet';
    }
  }

  /** For a bug report: what was found, without addresses or names. */
  function details() {
    const e = episode || {};
    return [
      `This episode: ${status()}`,
      '',
      `Audio: ${e.language || 'unknown'}`,
      `Subtitles in the picture: ${e.burned === '' ? 'none' : e.burned || 'unknown'}`,
      `Captions: ${e.captions ? e.captions.length : 0}, signs: ${e.signs ? e.signs.length : 0}`,
      `Episode starts at: ${e.start || 0} s`,
      `Player: ${plays.length} answers, ${manifests.length} videos seen, video ${video ? 'found' : 'not found'}`,
    ].join('\n');
  }

  let menuIds = [];
  let menuText = '';
  function buildMenu() {
    if (typeof GM_registerMenuCommand !== 'function') return;
    const sizes = Object.keys(SIZES);
    const next = sizes[(sizes.indexOf(settings.size) + 1) % sizes.length];
    const entries = [
      [
        `${settings.enabled ? '✅' : '⬜'} Add captions to the translated signs`,
        'With the dub\'s own language chosen as subtitles (not [CC]), adds the spoken lines from the [CC] track. After switching on, reload the page.',
        () => {
          settings.enabled = !settings.enabled;
          save();
        },
      ],
      [
        `🔠 Text size: ${settings.size} (change to ${next})`,
        `Size of the added captions. Choices: ${sizes.join(', ')}.`,
        () => {
          settings.size = next;
          save();
        },
      ],
    ];
    if (settings.enabled) {
      entries.push([
        `ℹ️ This episode: ${status()}`,
        'Shows more about what was found, for reporting a problem. Nothing is sent anywhere.',
        () => win.alert(details()),
      ]);
    }
    const text = entries.map((e) => e[0]).join('\n');
    if (text === menuText) return;
    menuText = text;
    if (typeof GM_unregisterMenuCommand === 'function') for (const id of menuIds) GM_unregisterMenuCommand(id);
    menuIds = entries.map(([label, title, fn]) => {
      try {
        return GM_registerMenuCommand(label, fn, { title });
      } catch (_) {
        return GM_registerMenuCommand(label, fn); // an older manager without options
      }
    });
  }

  // Changes made in another tab apply here too.
  if (typeof GM_addValueChangeListener === 'function') {
    GM_addValueChangeListener('settings', (_name, _old, value, remote) => {
      if (!remote) return;
      settings = normalize(value);
      apply();
    });
  }

  apply();
})(globalThis);
