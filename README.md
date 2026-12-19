# Saltum | Hands-free Skip Intro, Recap and Credits

*saltum: from the Latin* per saltum, *"by a leap": getting somewhere without
going through every step in between.*

The streaming sites put a perfectly good **Skip Intro** button on screen, and
then leave you to press it, episode after episode after episode. Saltum
presses it for you, hands-free: Skip Intro, Skip Recap,
Skip Credits, and if you want, the end-of-episode **Next episode** and the
**Are you still watching?** prompt. A short note on screen tells you what it
did, so you know it wasn't a ghost.

* **Firefox and Chrome** (and Chromium, Edge, Brave, Vivaldi…) from one
  codebase, as an extension or as a userscript for Tampermonkey and
  Violentmonkey.
* **Works where the button lives:** in iframes, inside web components and
  shadow DOM, and in fullscreen.
* **Careful.** It never presses Watch Credits, Restart, ad buttons, or a
  player's own permanent "next episode" control. Next episode is pressed at
  most once per end card, so a slow page can never skip two episodes.
* **Reads the button in many languages** (English, Spanish, Portuguese,
  French, German, Italian, Dutch, Polish, Turkish, Russian, Arabic, Hindi,
  Japanese, Korean, Chinese and more), so it keeps working when a site
  renames its buttons.
* **Your own servers too:** Emby, Jellyfin or Plex at home, or any other
  site with skip buttons, one click from the toolbar.
* **Private.** No network requests, no analytics, no account. Settings sync
  through your browser if you have sync on; that's it.

## Supported sites

| Site | How Saltum finds the buttons |
|---|---|
| Netflix | site rules (intro, recap, next episode, still watching) + text |
| Prime Video (primevideo.com and Amazon video pages) | site rules + text |
| Disney+ | site rules (shadow DOM) + text |
| HBO Max | site rules + text |
| Crunchyroll | site rules (player iframe) + text |
| Paramount+ | site rules + text |
| Hulu, Apple TV+, Peacock, Plex (app.plex.tv), HIDIVE, JioHotstar | text |
| Anything you add (Emby, Jellyfin, self-hosted Plex…) | text |

"Text" means Saltum reads the label of buttons near the video and presses
the ones that say Skip Intro, Skip Recap or Skip Credits in any of the
languages above. Next episode and still watching need site rules, so they
only work on Netflix, Prime Video, Disney+, HBO Max and Paramount+.

Streaming sites change their players now and then. If Saltum stops pressing
something, please [open an issue](https://github.com/break-everything-dev/saltum/issues)
(see [docs/SITES.md](docs/SITES.md) for what helps).

## Install

Saltum comes two ways, from the same code:

* **the extension**, with a toolbar popup, a settings page, a demo player
  and your own sites one click away; or
* **the userscript**, if you already use Tampermonkey or Violentmonkey, or
  want the quickest permanent install in Firefox.

Download from [Releases](https://github.com/break-everything-dev/saltum/releases),
or build them yourself (`npm ci && node scripts/build.mjs --zip`, which
writes `dist/`).

### Firefox

* **Signed release** (`saltum-<version>-firefox-signed.xpi`, when the
  release has one): open the file in Firefox, or drag it onto a Firefox
  window, and confirm. It stays installed and updates when you install a
  newer one.
* **Unsigned package** (`saltum-<version>-firefox.zip`): Firefox only
  installs signed add-ons permanently. To try it, open
  `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on…**
  and pick the zip (or `dist/firefox/manifest.json`). It stays until Firefox
  restarts. Firefox Developer Edition and Nightly can install it permanently
  after setting `xpinstall.signatures.required` to `false` in
  `about:config`.

Firefox 140 or newer (desktop) is required. On first run Firefox may ask you
to allow Saltum on the streaming sites; the settings page opens and shows a
button for it if anything is missing.

### Chrome, Chromium, Edge, Brave, Vivaldi

1. Unzip `saltum-<version>-chrome.zip` into a folder you'll keep.
2. Open `chrome://extensions` (Edge: `edge://extensions`) and switch on
   **Developer mode**.
3. Choose **Load unpacked** and select the folder.

Chrome 121 or newer is required. Pin the Saltum icon to the toolbar if you
want quick access to the switches.

### Userscript (Tampermonkey or Violentmonkey)

1. Install [Violentmonkey](https://violentmonkey.github.io/) (open source)
   or [Tampermonkey](https://www.tampermonkey.net/) in your browser.
2. Open
   [saltum.user.js from the latest release](https://github.com/break-everything-dev/saltum/releases/latest/download/saltum.user.js).
   The manager shows an install page; choose **Install**. It updates itself
   from the same address. (If the file just downloads instead, open the
   manager's dashboard and use its *Install from URL* option with that
   link.)
3. In recent Chrome and Edge, the manager needs **Allow user scripts**
   switched on in its details on `chrome://extensions`; the manager's own
   help explains it.

The switches live in the manager's menu (click its toolbar icon on a
streaming page): Saltum on/off, on this site, each kind of button, and the
confirmation note. To use it on your own server, open Saltum's settings in
the manager and add the address under *User matches*, for example
`http://192.0.2.20:8080/*`.

Compared with the extension, the userscript can't reach buttons hidden in
*closed* shadow DOM (a few players, such as Apple TV+, may use it) and has
no settings page or demo player. Everything else is the same engine.

## Using it

There's nothing to do: start an episode and watch. Every
press shows a short note on screen ("Skipped intro"). The rest of this
section is about the extension; the userscript's switches are in its
manager's menu.

* **The toolbar popup** has the main switch, one switch per kind of button,
  and a switch for the site you're on. On a site that isn't built in it
  offers **Enable on this site**: that's how you add an Emby, Jellyfin
  or Plex server, or anything else with skip buttons.
* **Settings** (from the popup) add a wait before pressing (if you like to
  see the button first), switch the on-screen note off, manage your own
  sites, and show how much time you've saved.
* **Demo player:** Settings → *Open the demo player* runs Saltum's real
  engine against a pretend episode, so you can check it's working without
  starting a show.

What's on by default: Skip intro, Skip recap, Skip credits and Next episode.
"Keep watching" (answering *Are you still watching?*) is off; turn it on if
the prompt keeps stopping playback. If you like
post-credits scenes, switch Next episode off.

## Privacy

Saltum reads the pages of the sites it supports (and the sites you add)
only to find skip buttons. It makes no network requests at all and stores
only your settings and its own counters, in your browser. The source is
all here, about two thousand lines of plain JavaScript with no runtime
dependencies.

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md). The short version:

```sh
npm ci
npm run test:unit
npm run lint
npm run test:e2e   # real Chrome for Testing and Firefox, fixture pages
```

How the detection works is written down in
[docs/dev/DESIGN.md](docs/dev/DESIGN.md); adding or fixing a site is in
[docs/SITES.md](docs/SITES.md).

## Licence

[MIT](LICENSE). Saltum is not affiliated with any streaming service; their
names are used only to say which sites it works with.

Many of the player selectors in the site table were looked up in the
open-source extension
[Streaming enhanced](https://github.com/Dreamlinerm/Netflix-Prime-Auto-Skip)
(GPL-3.0). Nothing else from that project is used here.
