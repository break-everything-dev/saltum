# Instructions for AI coding agents

You are working on **Saltum**, userscripts for Tampermonkey and
Violentmonkey. The first, called Saltum itself, presses Skip Intro, Skip
Recap and Skip Credits buttons on streaming sites. **Saltum Captions** adds
the spoken lines to Crunchyroll's translated signs on dubs. Each is built
into a file of its own and must keep working without the other.

Read `docs/dev/DESIGN.md` before changing code; it is the contract between
the parts. `CONTRIBUTING.md` has the workflow and `docs/SITES.md` explains
how to add or fix a site. (The older browser extension lives on the
`extension` branch; leave it alone unless asked.)

## Hard rules

1. **Nothing personal, ever.** No names, user names, home paths, host names,
   e-mail addresses, IP addresses of real machines, locations, or
   hardware/OS details of any real person or machine may appear in code,
   comments, docs, tests, fixtures, commit messages, issues or PR text.
   Use neutral examples, such as the documentation address
   `http://192.0.2.20:8080`. If you notice a violation, stop and report it
   before committing anything else.
2. **Safety over coverage.** Never press anything that could lose the
   viewer's place, start a different title or touch an ad. `nextEpisode`
   and `stillWatching` come only from explicit site rules, never from the
   text matcher; end cards that might recommend something else are
   `episodeOnly`. When unsure, press nothing.
3. **Private.** No analytics, remote code or remote config, and no network
   requests, with one exception: `src/captions/page.js` downloads the
   subtitle files that Crunchyroll's player lists for the episode, and
   nothing else. No `@grant` beyond the ones in `scripts/build.mjs` without
   a reason in `docs/dev/DESIGN.md`. Never `@match` every site.
4. **No dependencies at runtime.** Plain JavaScript, no bundler, no
   frameworks. Dev dependencies are for tests and lint only.
5. **Core is DOM-only.** Files in `src/core/` use DOM APIs only, so they run
   in jsdom and in any manager. `GM_*` belongs in `src/userscript/main.js`,
   and in `main.js` and `page.js` of `src/captions/`. Never edit `dist/` by
   hand; it's built.
6. **No copyrighted material.** No site logos, artwork or copied player
   code in the repo. Selectors and button labels are facts about a page;
   fixtures are minimal hand-written markup.
7. **Readable over clever.** Every file starts with a comment saying what it
   is for; someone new should be able to follow the code without asking.

## Commands

```sh
npm ci
npm run test:unit        # node:test + jsdom
npm run lint             # syntax, metadata, the checkable rules above
npm run build            # dist/*.user.js
npm run test:deps        # browsers + Tampermonkey/Violentmonkey into .cache/
npm run test:e2e         # both scripts inside real managers, on fixture players
```
