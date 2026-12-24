# Saltum | Hands-free Skip Intro, Recap and Credits

*saltum: from the Latin* per saltum, *"by a leap": getting somewhere without
going through every step in between.*

The streaming sites put a perfectly good **Skip Intro** button on screen, and
then leave you to press it, episode after episode after episode. Saltum
presses it for you, hands-free: Skip Intro, Skip Recap,
Skip Credits, and if you want, the end-of-episode **Next episode** and
Netflix's **Are you still watching?** A note over the video tells you what
it did, large enough to read at a distance.

![The on-screen note: "Skipped intro"](docs/images/note.jpg)

Saltum is a **userscript**: a small script that runs inside a userscript
manager such as [Tampermonkey](https://www.tampermonkey.net/) or
[Violentmonkey](https://violentmonkey.github.io/), in Firefox, Chrome, Edge,
Brave, Opera and the rest.

* **Careful.** It never presses Watch Credits, Restart, ad buttons ([in more
  than 40 languages](docs/SITES.md#ads-and-watch-credits)), links to other titles,
  or a player's own permanent "next episode" control. Next
  episode is pressed at most once per episode, and only on end cards that
  say it's the next episode. Go back into an intro you skipped and Saltum
  lets you watch it.
* **Works where the button lives:** in iframes, inside web components and
  shadow DOM, and in fullscreen.
* **Reads the button in many languages** (English, Spanish, Portuguese,
  French, German, Italian, Dutch, Polish, Turkish, Russian, Arabic, Hindi,
  Japanese, Korean, Chinese and more), so it keeps working when a site
  renames its buttons.
* **Your own servers too:** Emby, Jellyfin or Plex at home, or any other
  site with skip buttons.
* **Private.** No network requests, no analytics, no account. Settings stay
  in your userscript manager.

## Install

1. Install a userscript manager:
   [Violentmonkey](https://violentmonkey.github.io/get-it/) (open source) or
   [Tampermonkey](https://www.tampermonkey.net/), from your browser's
   add-on store.
2. Open
   **[saltum.user.js](https://github.com/break-everything-dev/saltum/releases/latest/download/saltum.user.js)**.
   The manager shows an install page; press **Install**.
3. **Chrome, Edge and other Chromium browsers only:** the manager needs
   permission to run userscripts. Open `chrome://extensions` (Edge:
   `edge://extensions`), choose **Details** under the manager, and switch on
   **Allow User Scripts**. (Older versions ask for **Developer mode** at the
   top right instead.) Firefox needs nothing extra.

That's it: start an episode and leave the skipping to Saltum. It updates itself
through the manager when a new version is released.

If step 2 just downloads the file, open the manager's dashboard and use its
*Install from URL* (Tampermonkey: *Utilities*) with that same link.

## Supported sites

| Site | |
|---|---|
| Netflix | tuned: intro, recap, credits, next episode, still watching |
| Prime Video (primevideo.com, and amazon.com, .co.uk, .de and .co.jp: see below) | tuned: skips, next episode |
| Disney+ | tuned: skips, next episode |
| HBO Max | tuned: skips, next episode |
| Crunchyroll | tuned: skips, and next episode when the player freezes at the end (below) |
| Paramount+ | tuned: skips, next episode |
| Hulu, Apple TV+, Peacock, Plex (app.plex.tv), HIDIVE, JioHotstar | reads button labels: skips |
| Anything you add (Emby, Jellyfin, your own Plex server…) | reads button labels: skips |

*Tuned* sites have rules for their own player; Saltum also reads button
labels there as a safety net. *Reads button labels* means Saltum presses
buttons near the video that say Skip Intro, Skip Recap or Skip Credits in
any of the languages above. Next episode and "Are you still watching?"
need tuned rules, so they only work where the table says.

**Prime Video on Amazon.** Amazon plays videos on the same kind of page it
sells everything else on (addresses with `/dp/` in them), so your manager
loads Saltum on every product page of those four shops, as well as on
`/gp/video/` pages. There it stays asleep: it doesn't read or watch the
page and lists nothing in the manager's menu. All it does is check, once a
second, whether the Prime Video player has been opened. If you only watch
on primevideo.com, you can keep Saltum off the shops altogether: add
`*://*.amazon.com/*` (or your shop's address) to its excludes in the manager
(Tampermonkey: *Settings* tab → *User excludes*; Violentmonkey: *Settings*
tab → *@exclude-match rules*).

**Apple TV+.** This is the one site where Saltum changes the page instead of
only reading it. Its player is built from components that can be sealed off
from the rest of the page (*closed* shadow DOM), and a sealed Skip button
can't be found. So when a `tv.apple.com` page loads, Saltum asks the browser
to create those components unsealed. The player works as before, but any
other script on that page could then look inside them too. It only happens
while Saltum is on and **Saltum on Apple TV+** is on; after changing either
switch, reload the page.

**Crunchyroll's frozen ending.** Pressing Skip Credits near the very end
of a Crunchyroll episode can leave the player sitting at the end, neither
paused nor moving on. When Saltum pressed that Skip Credits and the video
landed on the very end, it waits 8 seconds for Crunchyroll's own autoplay
and, if nothing happens, presses the player's next-episode button once. If
the skip leaves anything to watch (a post-credits scene), or you rewind,
Saltum leaves it alone; it never presses next episode in the middle of an
episode. Switching **Next episode** off turns this off too.

Streaming sites change their players now and then. If Saltum stops
pressing something, please
[report it](https://github.com/break-everything-dev/saltum/issues/new?template=site-broken.yml);
[docs/SITES.md](docs/SITES.md#reporting-a-site-that-broke) says what helps.

## Settings

Click the manager's toolbar icon while a streaming page is open. Saltum's
switches are listed under its name:

| Entry | What it does |
|---|---|
| ✅ Saltum is on | everything on or off, on every site |
| ✅ Saltum on Netflix | on or off for the site you're on |
| ✅ Skip intro · Skip recap · Skip credits | each kind of button |
| ✅ Next episode, from the end card over the credits | presses the "Next episode" button that appears over the credits; you'll miss scenes after them |
| ⬜ Answer "Are you still watching?" (Netflix only) | presses Continue when Netflix asks |
| ✅ Show "Skipped intro" on screen | the note over the video |
| ⏱ Wait before pressing | none, 1, 2, 3 or 5 s, if you like to see the button first |
| ⬜ Log what Saltum does to the browser console | for reporting a site that broke; nothing is sent anywhere |
| 📊 skips so far | how many, and the time saved; click to reset |

Point at an entry for a longer explanation, in managers that show tooltips.

Everything is on at first except the "Are you still watching?" answer.
Switch that on if the prompt keeps stopping playback. If you like
post-credits scenes, switch **Next episode** off. Settings apply to every
tab straight away.

### Your own sites (Emby, Jellyfin, Plex…)

Saltum only runs on the sites in the table. To add yours, open the
manager's dashboard, open Saltum, and add the address under its settings:

* **Tampermonkey:** *Settings* tab → *Includes/Excludes* → *User matches*
  → *Add…*, for example `http://192.0.2.20:8080/*`.
* **Violentmonkey:** *Settings* tab → *@match rules* (keep "Keep original"
  ticked), add a line such as `http://192.0.2.20:8080/*`, and save.

Reload the player's tab. On your own sites Saltum reads button labels, so
any player that shows a real Skip Intro / Skip Credits button works.

## Privacy

Saltum runs only on the sites listed above and the ones you add, and only
looks for skip buttons there. It makes no network requests at all and keeps
only your settings and its counters, in the userscript manager's storage.
The source is all here: about sixteen hundred lines of plain JavaScript
with no dependencies.

## The browser extension

Saltum started as a browser extension (toolbar popup, settings page, demo
player). That version is kept, unmaintained, on the
[`extension` branch](https://github.com/break-everything-dev/saltum/tree/extension).

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md). The short version:

```sh
npm ci
npm run test:unit
npm run lint
npm run test:deps   # Chrome for Testing, Firefox, Tampermonkey, Violentmonkey into .cache/
npm run test:e2e    # Saltum installed into real managers, on fixture players
```

How detection works is in [docs/dev/DESIGN.md](docs/dev/DESIGN.md); adding
or fixing a site is in [docs/SITES.md](docs/SITES.md).

## Licence

[MIT](LICENSE). Saltum is not affiliated with any streaming service or
userscript manager; their names are used only to say what it works with.

Many of the player selectors in the site table were looked up in the
open-source extension
[Streaming enhanced](https://github.com/Dreamlinerm/Netflix-Prime-Auto-Skip)
(GPL-3.0). Nothing else from that project is used here.
