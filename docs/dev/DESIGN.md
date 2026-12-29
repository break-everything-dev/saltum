# Saltum design contract

Saltum is a small set of userscripts for Tampermonkey and Violentmonkey,
each built into a file of its own (`SCRIPTS` in `scripts/build.mjs`). They
share the repository, the version number, the tests and the rules in
AGENTS.md, and nothing at run time. This document is about the first one,
called Saltum itself, up to [Saltum Captions](#saltum-captions).

Saltum watches
streaming players for the **Skip Intro**, **Skip Recap** and **Skip
Credits** buttons (and, optionally, end-of-episode **Next episode** and
**Are you still watching?** prompts) and presses them for you.

This document is the contract every contributor (human or agent) works to.
If code and this document disagree, fix one of them in the same change.

(Saltum began as a browser extension; that version is kept, unmaintained,
on the `extension` branch.)

## Goals

1. Hands-free by design. Presses must happen
   without any interaction, quickly (well under a second after the button
   is usable), with feedback that can be read at a distance.
2. Safe: never press anything that could lose the viewer's place, start a
   different title, or interact with ads. When unsure, do nothing.
3. Private: no analytics, and no network requests (Saltum Captions downloads
   subtitle files from the site itself, see below). Only the sites Saltum
   supports (plus sites the user adds in the manager) are read.
4. Small and dependency-free: plain JavaScript, one generated file per
   script.
5. Easy to fix when a site changes its player: site knowledge lives in one
   data table (`src/core/sites.js`) with tests per site.

## Non-goals

* Skipping or blocking ads. Ad controls are explicitly excluded.
* Seeking by itself (e.g. guessing where an intro ends). Saltum only presses
  buttons the site itself offers.
* Mobile apps or TV apps.

## Categories

| id              | What gets pressed                                     | Default |
|-----------------|-------------------------------------------------------|---------|
| `intro`         | Skip Intro / Skip Opening                             | on      |
| `recap`         | Skip Recap / Previously on / Skip Summary             | on      |
| `credits`       | Skip Credits / Skip Ending / Skip Outro / Skip Preview| on      |
| `nextEpisode`   | End-card "Next episode" buttons shown over credits    | on      |
| `stillWatching` | "Continue watching" on "Are you still watching?"      | off     |

`nextEpisode` and `stillWatching` are **only** triggered by site-specific
rules. The generic text matcher never produces them, because players also
have a permanent "Next episode" control in the control bar that must never
be pressed automatically.

## Layout

```
src/
  core/namespace.js   the Saltum namespace (loaded first)
  core/settings.js    settings schema, defaults, normalisation
  core/sites.js       built-in site table (match patterns + rules)
  core/patterns.js    multilingual label classifier, exclusions, episode words
  core/engine.js      detection and safe pressing (DOM only; testable in jsdom)
  core/toast.js       the on-screen note (closed shadow root)
  userscript/shadow.js  closed-shadow-DOM access for sites that need it
  userscript/main.js    entry point: GM storage, the manager's menu, wiring
  captions/             Saltum Captions, see below
scripts/build.mjs     writes dist/*.user.js
```

`scripts/build.mjs` writes the metadata block (name, version, `@match` for
every built-in site from `sites.js`, `@grant`, `@run-at document-start`,
`@updateURL` pointing at the latest GitHub release) and concatenates the
script's files inside a function that gives them a private `globalThis`, so
nothing is added to the page's window. The engine and toast use only DOM
APIs; of Saltum's own files, only `userscript/main.js` touches `GM_*`.

## Detection

On every scan the engine:

1. Collects the search roots: the document plus every shadow root it can
   reach (open roots, and closed roots through `opts.domApi` when given).
   Roots are re-discovered on the poll tick and observed with their own
   `MutationObserver`.
2. Runs the **site rules** for the current site. A rule is a CSS selector,
   optionally with `>>>` steps that descend into a host's shadow root (e.g.
   `skip-overlay >>> skip-button >>> button`). A rule has a fixed category,
   or `category: "auto"` (classify by label) with a `fallback`. Rules for
   end cards that could recommend another title are `episodeOnly`: the
   button's label must point at the next episode, or be a plain Play/Next
   button on a card that does. "Points at the next episode" means a "next
   episode" phrase in one of the supported languages, or an episode word
   next to a number other than 1 ("Episode 4", "S2 E5", "第5話", "5화"), and
   no recommendation wording ("Because you watched", "Recommended"…). A
   bare "Episode V" (a film title) and episode 1 (more often another show
   than the next episode) don't count; the site's own autoplay still
   handles those.
3. If the page has a `<video>`, runs the **generic text matcher** over likely
   clickables (`button`, `[role=button]`, focusable elements, elements with
   `skip` in their class or test ids; never navigation links). A label
   matches when it is short (≤ 40 characters) and contains a *skip* word and
   an *intro/recap/credits* word in one of the supported languages. A match
   on an icon or `<span>` inside a button presses the button. Rule matches
   come first; the text matcher is the safety net.

Labels come from `aria-label`, `aria-labelledby`, text content, `title`, or
an inner icon's `aria-label`/`alt`/`title`. Text is compared lower-cased
without locale rules (a Turkish locale must not turn `SKIP INTRO` into
`skıp ıntro`).

Scans are triggered by mutations and by a poll every second (shadow DOM,
CSS-only visibility changes). Added or removed nodes always count; an
attribute change (`class`, `hidden`, `aria-*`, `disabled`, never `style`,
which players animate constantly) only counts on, or around, something that
could be a button. Mutation scans are throttled to one per 200 ms and run
when the browser is idle. Shadow roots are re-discovered every other poll,
since that means walking the whole page.

A site may have a `guard`: on those hosts Saltum sleeps until the guard's
selector is on the page. Amazon needs one, because it plays Prime Video
titles on its ordinary `/dp/` product pages, so `@match` can't be narrower
without losing them. Asleep, the engine walks and observes nothing; the
once-a-second poll only runs the guard's selector, and the menu is empty.
When the player goes away, the engine goes back to sleep.

## Pressing safely

A candidate is pressed only if all of these hold:

* Saltum, the site and the category are switched on;
* the element is connected, visible (`checkVisibility` with opacity and
  visibility checks, non-zero size, inside the viewport), not `disabled`,
  not `aria-disabled`, not inside `[inert]`, and not `pointer-events: none`;
* it is not a switch, checkbox, menu item, option, tab or form field;
* its label and attributes match no exclusion: watch credits, ads/sponsors
  (in every language Saltum reads, see `docs/SITES.md`),
  back/close/restart/start over/rewatch, "don't skip";
* it does not match the site's `never` selectors;
* it has been visible for at least the settle time (150 ms) plus the user's
  wait;
* its category is not in cooldown (3 s; 15 s for `nextEpisode`);
* it hasn't been handled for this episode already (below).

**Per-episode memory.** An episode is identified by the page path and the
video's source (not its length, which can be unknown or still growing when
Saltum presses). Saltum remembers what it pressed per
episode. Next episode is never pressed twice for the same episode within
ten minutes, so a slow page can't skip two episodes. For intro, recap and
credits, Saltum records where the skip landed; if the viewer goes back
before that point and the player shows the button again, Saltum leaves it
alone so they can watch. A later segment of the same kind, or a skip that
didn't move the video, is pressed as usual.

**Stuck at the end (`stuckAtEnd`, Crunchyroll).** Some players, when Skip
Credits is pressed near the end, jump to the very end and freeze there
without autoplaying. After Saltum presses Skip Credits on such a site, it
watches the video (every 250 ms, for up to 90 s) and presses the player's
own next-episode control, bypassing `never` for this one purpose, only if:

1. the skip moved the video, and the first look after the jump finds it
   within 2 s of the end (so nothing, a post-credits scene included, was
   left; landing earlier ends the watch for good, even if normal playback
   reaches the end later);
2. the video then doesn't move for 8 s (the site's own autoplay goes first);
3. the episode is the same (path and source unchanged) and the video is
   still at the end (rewinding ends the watch);
4. "Next episode" is switched on and wasn't already pressed for this episode.

The press counts as a next episode in the memory above, so it can't happen
twice. If there is no next-episode control (last episode), nothing happens.

The press is `element.click()`. If the same element is still there and
visible 1.2 s later, with the same label, Saltum presses again with a full
pointer/mouse event sequence; after three attempts the element is ignored.
Next episode is never retried. An element that changes label (one button
reused for "Skip Credits" then "Skip Recap") counts as a new button.

## Closed shadow DOM

A userscript can't read closed shadow roots. For sites marked
`openShadowRoots` (Apple TV+), `userscript/shadow.js` runs at
document-start, if Saltum is switched on for the site, and wraps the page's
`Element.prototype.attachShadow` so roots requested as closed are created
open. The page gets the same root object; only `element.shadowRoot` stops
being null. In Firefox, when the manager runs the script outside the page,
the wrapper is exported with `exportFunction`. Where the page can't be
reached, it does nothing.

Off means off: with Saltum off, or off for the site, `attachShadow` isn't
touched. The switches are read once, at load, so a change takes effect on
the next one.

Trade-offs, and why it's opt-in per site: those roots become readable by
every script on the page, and a page that inspects `attachShadow` can tell
it was wrapped (Saltum leaves no other marker). Shadow DOM declared in the
HTML (`<template shadowrootmode="closed">`) never goes through
`attachShadow` and stays out of reach.

## Feedback and statistics

After a press the note ("Skipped intro") appears for 3.5 s: inside the
fullscreen element when there is one (scaled to the screen height),
otherwise at the top of the video it refers to (scaled to the video). For
intro/recap/credits, Saltum compares the video's position before and 1.5 s
after the press to count the time saved. Counts and seconds saved are kept
in GM storage (`stats`).

## Settings

GM storage key `settings`:

```json
{
  "version": 1,
  "enabled": true,
  "categories": {"intro": true, "recap": true, "credits": true,
                 "nextEpisode": true, "stillWatching": false},
  "delayMs": 0,
  "toast": true,
  "sites": {"netflix": true},
  "disabledSites": ["http://192.0.2.20"],
  "debug": false
}
```

`normalize()` accepts anything and returns a valid object; unknown keys are
dropped. `disabledSites` holds sites the user added in the manager and then
switched off from the menu (scheme and host, any port).

The manager's menu (`GM_registerMenuCommand`, top frame only, rebuilt after
every change) has one entry per setting, each with a label that can be
understood without the README and a longer tooltip (`title`; the category
ones are the `hint`s in `core/settings.js`). `GM_addValueChangeListener`
applies changes made in other tabs.

## Saltum Captions

On a dub, Crunchyroll's player has the dub's language twice: as subtitles
that are only the translated signs, and as closed captions that are only the
spoken lines. Subtitles are *burned into the picture*: choosing them plays
another video. Captions are drawn over the clean video. So with "English"
chosen, the picture already has the signs, placed and styled as intended,
and all that's missing is some text. The script adds that text. The other
way round (drawing the signs over the [CC] video) would mean rendering
elaborate subtitle styles, and is not attempted.

```
src/captions/
  vtt.js        reads the captions file
  signs.js      reads where the signs are; places captions clear of them
  playback.js   works out what the player is showing (pure functions)
  page.js       reads along with the player; downloads the two files
  overlay.js    draws
  main.js       entry point: follows the player, GM storage, the menu
```

**What it knows, and from where.** When an episode opens, the page fetches
`/playback/v<n>/<episode>/…/play`. `page.js` wraps the page's `fetch` before
the player starts, passes every call on unchanged and returns the page its
own answer; for this one address it also reads a copy. `playback.js` lists
the fields used. Which of the listed videos is on screen comes from the
address of the manifest the player opened, which the browser itself reports
(`PerformanceObserver`, type `resource`). The page's address says which
episode counts, since players load the next one ahead of time.

**When captions are added.** Only if the video on screen has subtitles
burned in, in the language of the audio, and the answer lists captions in
that language. If the manifest wasn't recognised after 5 s, the script
assumes so, but draws nothing while the player shows captions of its own.
If the "signs" file turns out to have most of the spoken lines in it, as on
some older dubs, nothing is added. The menu's *This episode* entry always
says which of these it is.

**Time.** A video can start with an opener that isn't part of the episode.
Caption times count from the start of the `main` part, so that is
subtracted from the video's time. A video much shorter than the captions is
an ad and gets none.

**Place.** Captions sit 7% above the bottom edge. If a sign is there at any
moment of a caption's time, the caption goes just above it, or to the top
if that would be halfway up the picture. It's decided per caption, before it
is shown, so text never jumps. Sizes of signs are estimates from font size
and number of characters.

**Network.** The two files are downloaded with the page's own `fetch`, as
the player would; if the browser refuses, with `GM_xmlhttpRequest`, without
cookies and only from `crunchyroll.com` and `crunchyrollcdn.com`
(`@connect`). The player's requests are never repeated, and the sign-in
details in them are not read.

**Beside the page.** If a page's policy keeps extensions' scripts out,
Firefox managers run them beside the page, with separate built-in objects.
The page can't use functions or objects from there; giving it one would
break its requests. `page.js` therefore checks which it is by comparing
`Object`, and hands functions over with `exportFunction`. The end-to-end
tests cover both, and check that the page's own requests are unharmed.

**Off means off.** Switched off, `fetch` isn't touched. Switching on takes a
reload, since the player has asked by then.

Settings, GM storage key `settings`:
`{"version": 1, "enabled": true, "size": "normal"}`.

## Adding or fixing a site

See [docs/SITES.md](../SITES.md).

## Testing

* `npm run test:unit`: node:test + jsdom. Classifier, exclusions, episode
  wording, rule resolution, shadow-root search, cooldowns, per-episode
  memory, settings, the site table and metadata, and the built userscript
  with a stand-in for the manager's `GM_*` functions.
* `npm run test:e2e`: Saltum installed through the install page of real
  **Violentmonkey** and **Tampermonkey** in Firefox and of **Tampermonkey**
  in Chrome for Testing, against fixture pages served under the real site
  hostnames (request interception). In Chrome the menu is driven through
  Tampermonkey's own popup. A lighter suite runs the built script in plain
  Chrome and Firefox with a `GM_*` stand-in.
* For Saltum Captions the same: readers, placement and playback logic; the
  built script on a simulated player and clock; and in the three real
  setups, on a page that lets scripts in and one that doesn't.
* `npm run lint`: syntax, the metadata blocks, and the checkable rules in
  AGENTS.md (no extension APIs, no network outside `captions/page.js`, a
  header comment per file).
