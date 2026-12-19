# Saltum design contract

Saltum is a Manifest V3 browser extension for Firefox and Chromium-based
browsers. It watches streaming players for the **Skip Intro**, **Skip Recap**
and **Skip Credits** buttons (and, optionally, end-of-episode **Next episode**
and **Are you still watching?** prompts) and clicks them for you.

This document is the contract every contributor (human or agent) works to.
If code and this document disagree, fix one of them in the same change.

## Goals

1. Hands-free by design. Clicks must happen without
   any interaction, quickly (well under a second after the button is usable),
   and with visible feedback (a short on-screen toast).
2. Safe: never click anything that could lose the viewer's place, start a
   different title, or interact with ads. When unsure, do nothing.
3. Private: no network requests, no analytics, no data leaves the browser.
   Only the sites the extension supports (plus sites the user adds) are read.
4. One codebase for Firefox and Chromium. Plain JavaScript, no bundler, no
   runtime dependencies.
5. Easy to fix when a site changes its player: site knowledge lives in one
   data table (`src/common/sites.js`) with tests per site.

## Non-goals

* Skipping or blocking ads. Ad controls are explicitly excluded.
* Seeking by itself (e.g. guessing where an intro ends). Saltum only presses
  buttons the site itself offers.
* Mobile apps or TV apps.

## Categories

| id              | What gets clicked                                     | Default |
|-----------------|-------------------------------------------------------|---------|
| `intro`         | Skip Intro / Skip Opening                             | on      |
| `recap`         | Skip Recap / Previously on / Skip Summary             | on      |
| `credits`       | Skip Credits / Skip Ending / Skip Outro / Skip Preview| on      |
| `nextEpisode`   | End-card "Next episode" buttons shown over credits    | on      |
| `stillWatching` | "Continue watching" on the "Are you still watching?" prompt | off |

`nextEpisode` and `stillWatching` are **only** triggered by site-specific
rules. The generic text matcher never produces them, because players also
have a permanent "Next episode" control in the control bar that must never
be pressed automatically.

## Architecture

```
src/
  common/api.js        namespace (globalThis.Saltum) + browser/chrome shim
  common/settings.js   defaults, normalisation, load/save/onChange
  common/sites.js      built-in site table (match patterns + rules)
  common/patterns.js   multilingual text classifier + exclusion rules
  content/engine.js    detection + safe clicking (no extension APIs; testable)
  content/toast.js     in-page "Skipped intro" toast (closed shadow root)
  content/main.js      wires engine to settings, stats and the toast
  background/background.js
                       install/upgrade, custom-site registration, stats store
  popup/               toolbar popup
  options/             full settings page (also the welcome page)
  demo/                self-test player page that runs the real engine
  userscript/main.js   entry point of the userscript build (replaces
                       content/main.js, background, popup and options)
```

The **userscript** (`dist/saltum.user.js`, for Tampermonkey and
Violentmonkey) is a third build of the same code: `scripts/build.mjs`
concatenates the shared files, the engine, the toast and
`userscript/main.js` inside a function that gives them a private
`globalThis`, so nothing is added to the page. Settings and counters live in
the manager's storage (`GM_getValue`/`GM_setValue`) and are changed from
its menu (`GM_registerMenuCommand`, top frame only). Built-in sites come
from the metadata block's `@match` lines; pages the user adds as *user
matches* in the manager run as custom sites. Without extension APIs it
cannot reach closed shadow roots.

Content scripts are classic scripts loaded in the order above; they share the
`Saltum` namespace inside the extension's isolated world (never the page's).
The background is a service worker in Chromium (it `importScripts` the
common files) and an event page in Firefox (the manifest lists the files).

### Detection

On every scan the engine:

1. Collects the search roots: the document plus every shadow root it can
   reach (open roots, and closed roots via `chrome.dom.openOrClosedShadowRoot`
   in Chromium or `element.openOrClosedShadowRoot` in Firefox). Roots are
   re-discovered on the poll tick and observed with their own
   `MutationObserver`.
2. Runs the **site rules** for the current site, in order. A rule is a CSS
   selector, optionally with `>>>` steps that descend into a host's shadow
   root (e.g. `skip-overlay >>> skip-button >>> button`). A rule has a fixed
   category, or `category: "auto"` (classify by text) with a `fallback`.
3. If no rule matched and a `<video>` exists, runs the **generic text
   matcher** over likely clickables (`button`, `[role=button]`, elements with
   `skip` in class/test ids, …). An element matches when its accessible text
   (aria-label, else text content) is short (≤ 40 characters) and contains a
   *skip* word and an *intro/recap/credits* word in one of the supported
   languages.

Scans are triggered by mutations (throttled to one per 150 ms) and by a poll
every second (needed for shadow DOM and CSS-only visibility changes).

### Clicking safely

A candidate is clicked only if all of these hold:

* the extension, the site and the category are enabled;
* the element is connected, visible (`checkVisibility` with opacity and
  visibility checks, non-zero size), not `disabled`, not `aria-disabled`,
  and does not have `pointer-events: none`;
* it is not a switch, checkbox, menu item, option, tab or form field;
* neither it nor its own attributes match an exclusion: watch credits,
  ads/sponsors, back/restart/start over/rewatch, "don't skip";
* it does not match the site's `never` selectors;
* it has been visible for at least the settle time (150 ms) plus the user's
  extra delay;
* its category is not in cooldown (3 s; 15 s for `nextEpisode`, so a
  re-rendered button can never skip two episodes).

The click is `element.click()`. If the same element is still connected and
visible 1.2 s later, Saltum retries once with a full pointer/mouse event
sequence; after three attempts the element is ignored.

### Feedback and stats

After a click the content script shows a toast ("Skipped intro") inside the
fullscreen element (or the body), unless toasts are off. It measures the
seconds saved for intro/recap/credits by comparing the main video's
`currentTime` before and ~1.5 s after the click, and sends
`{type: "skipped", category, seconds, site}` to the background, which is the
only writer of `stats` in `storage.local`.

### Settings

`storage.sync` key `settings` (falls back to `storage.local`):

```json
{
  "version": 1,
  "enabled": true,
  "categories": {"intro": true, "recap": true, "credits": true,
                 "nextEpisode": true, "stillWatching": false},
  "delayMs": 0,
  "toast": true,
  "sites": {"netflix": true},
  "customSites": ["https://media.example:8080"],
  "debug": false
}
```

`normalize()` accepts anything (missing keys, wrong types, old versions) and
returns a valid object; unknown keys are dropped.

### Permissions

* Built-in sites are required `host_permissions`, matched by the manifest's
  content scripts with `all_frames: true` (some players live in iframes).
* Custom sites (Emby, Jellyfin, Plex servers, anything else) use
  `optional_host_permissions` (`*://*/*`). Granting an origin from the popup
  is what enables a custom site: the background listens to
  `permissions.onAdded/onRemoved`, keeps `customSites` in sync, registers one
  dynamic content script for all custom origins, and injects into already
  open tabs. This works even when Firefox closes the popup during the
  permission prompt.
* `storage`, `scripting` (custom-site registration and injection),
  `activeTab` is not needed.

Firefox: host permissions can be withheld by the user. The popup and the
options page show a "Grant access" button when a built-in site's permission
is missing; on install, the options page opens as a welcome page if any are.

## Adding or fixing a site

1. Edit the site's entry in `src/common/sites.js`. Prefer stable attributes
   (`data-uia`, `data-testid`) over generated class names.
2. Add or update its fixture in `test/e2e/fixtures/` (a minimal copy of the
   player markup) and its unit test in `test/unit/sites.test.mjs`.
3. Run `npm test`.

## Testing

* `npm run test:unit` — node:test + jsdom: classifier, exclusions, rule
  resolution, shadow-root search, cooldowns, settings normalisation.
* `npm run test:e2e` — loads the built extension into Chrome for Testing and
  Firefox, serves fixture pages under the real site hostnames through request
  interception, and checks what gets clicked (and what must not be). The
  userscript runs against the same fixtures with a stand-in for the
  manager's `GM_*` functions.
* `npm run lint` — `addons-linter` on the Firefox build, plus a syntax check.
