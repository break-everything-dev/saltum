# Changelog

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
