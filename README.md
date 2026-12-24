# Saltum | Hands-free Skip Intro, Recap and Credits

> **Archived. Please don't install this version.**
>
> This branch is the browser extension Saltum started as, kept as part of
> the project's history. It isn't maintained, there are no packages of it to
> download, and it has known problems that were fixed only in the
> [userscript on `main`](https://github.com/break-everything-dev/saltum),
> which is the version to use:
>
> * It can press a link that says "skip intro" and leads to a different title.
> * It presses Skip Intro, Recap or Credits again when you go back to watch
>   that part.
> * It can press Next episode a second time if the button hides and comes
>   back.
> * On end cards it can press Close or Back, or play a recommended title
>   instead of the next episode.
> * Its protection against pressing an ad's button knows only a few languages.
> * It reads and watches every Amazon product page it is loaded on, not only
>   the ones with the Prime Video player.
>
> The rest of this page is as it was when the extension was current.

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

No packages are published. To look at the extension, build it from source:
`npm ci && node scripts/build.mjs --zip` writes `dist/chrome`,
`dist/firefox` and a zip of each.

### Firefox

Firefox only installs signed add-ons permanently, and this one isn't signed.
To try it, open `about:debugging#/runtime/this-firefox`, choose **Load
Temporary Add-on…** and pick `dist/firefox/manifest.json`. It stays until
Firefox restarts.

Firefox 140 or newer (desktop) is required. On first run Firefox may ask you
to allow Saltum on the streaming sites; the settings page opens and shows a
button for it if anything is missing.

### Chrome, Chromium, Edge, Brave, Vivaldi

1. Open `chrome://extensions` (Edge: `edge://extensions`) and switch on
   **Developer mode**.
2. Choose **Load unpacked** and select `dist/chrome`.

Chrome 121 or newer is required. Pin the Saltum icon to the toolbar if you
want quick access to the switches.

### Userscript (Tampermonkey or Violentmonkey)

The current version. See the
[README on `main`](https://github.com/break-everything-dev/saltum#install).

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
