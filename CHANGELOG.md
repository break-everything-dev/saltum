# Changelog

## 1.1.0

* **New script: Saltum Captions.** On Crunchyroll dubs, "English" shows only
  the translated signs and "English [CC]" only the spoken lines. With this
  script installed and "English" chosen, you get both. It is a separate
  install; see the README.
* Saltum itself is unchanged.

## 1.0.2

* Never presses an ad's button or "Watch credits" in any of the languages
  Saltum reads. Before, that protection knew only some of them.
* Amazon: Saltum sleeps on pages without the Prime Video player (no
  scanning, no menu entries) and wakes when a player appears. The README
  says exactly where it runs and how to leave Amazon out altogether.
* Apple TV+: with Saltum switched off, the page is left completely alone.
* The menu entries say what they do, with an explanation when you hover
  over them. What they switch hasn't changed, and your settings are kept.
* The script carries its full licence text, and a note that Saltum isn't
  affiliated with the services it works on.
* README: what the script asks permission for and why, how updates work and
  how to turn them off, and how to uninstall.
* New versions are published together with their file, so the install and
  update link no longer fails for a few minutes around a release.

## 1.0.1

* Crunchyroll: when Skip Credits near the end of an episode leaves the
  player frozen at the very end (not paused, no autoplay), Saltum now
  presses the player's own next-episode button, once, after giving the
  site 8 seconds to autoplay. Only when Saltum itself pressed Skip Credits,
  the skip landed on the very end (so there was nothing left, post-credits
  scenes included), the video hasn't moved since, the episode hasn't
  changed, and "Next episode" is switched on. A next-episode button in the
  middle of an episode is still never pressed.

## 1.0.0

First release, as a userscript for Tampermonkey and Violentmonkey.

* Presses Skip Intro, Skip Recap and Skip Credits, and optionally the
  end-card Next episode and Netflix's "Are you still watching?", on Netflix,
  Prime Video, Disney+, HBO Max, Crunchyroll, Paramount+, Hulu, Apple TV+,
  Peacock, Plex, HIDIVE and JioHotstar.
* Reads button labels in many languages as a safety net, and on sites you
  add yourself in the manager (Emby, Jellyfin, your own Plex server…).
* Finds buttons in iframes, shadow DOM (closed too, on Apple TV+) and
  fullscreen.
* Careful: never Watch Credits, Restart, Close, ads, links to other titles,
  or a player's permanent next-episode control. Next episode at most once
  per episode, only on end cards that name an episode. Rewind into a
  skipped intro and it's left alone.
* An on-screen note readable at a distance, an optional wait before pressing,
  a time-saved counter; every switch in the manager's menu.
* Tested inside Violentmonkey and Tampermonkey in Firefox and Tampermonkey
  in Chrome.
* The earlier browser-extension version is kept on the `extension` branch.
