# Changelog

## 1.0.0

First release.

* Presses Skip Intro, Skip Recap and Skip Credits, and optionally the
  end-card Next episode and "Are you still watching?" Continue, on Netflix,
  Prime Video, Disney+, HBO Max, Crunchyroll, Paramount+, Hulu, Apple TV+,
  Peacock, Plex, HIDIVE and JioHotstar.
* Text matching in many languages as a safety net, and for sites you add
  yourself (Emby, Jellyfin, self-hosted Plex…).
* Finds buttons in iframes, shadow DOM (open and closed) and fullscreen.
* Never presses Watch Credits, Restart, ads or a player's permanent
  next-episode control; next episode at most once per end card.
* On-screen confirmation, optional wait before pressing, time-saved
  counter, demo player.
* Firefox 140+ and Chrome 121+ from one codebase; no network access.
* Also built as a userscript (`saltum.user.js`) for Tampermonkey and
  Violentmonkey, with its switches in the manager's menu.
