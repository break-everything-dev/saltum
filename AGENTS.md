# Instructions for AI coding agents

You are working on **Saltum**, a Manifest V3 browser extension for Firefox
and Chromium (also built as a userscript for Tampermonkey/Violentmonkey)
that presses Skip Intro, Skip Recap and Skip Credits buttons on streaming
sites. Read `docs/dev/DESIGN.md` before changing code; it is the
contract between the parts. `CONTRIBUTING.md` has the workflow and
`docs/SITES.md` explains how to add or fix a site.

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
   text matcher. When unsure, press nothing.
3. **Private.** No network requests, analytics, remote code or remote
   config. No new permissions without a reason in `docs/dev/DESIGN.md`.
4. **No dependencies at runtime.** Plain JavaScript, no bundler, no
   frameworks. Dev dependencies are for tests and lint only.
5. **One codebase.** Firefox and Chromium differ only in `manifest.json`,
   which `scripts/build.mjs` writes; the userscript differs only in its
   entry point. Use `Saltum.api` (never `chrome.*` or `browser.*` directly in
   shared code), and keep `content/engine.js` and `content/toast.js` free
   of extension APIs so the userscript can use them.
6. **No copyrighted material.** No site logos, artwork or copied player
   code in the repo. Selectors and button labels are facts about a page;
   fixtures are minimal hand-written markup.
7. **Readable over clever.** Every file starts with a comment saying what it
   is for; someone new should be able to follow the code without asking.

## Commands

```sh
npm ci
npm run test:unit        # node:test + jsdom
npm run build            # dist/chrome, dist/firefox, dist/saltum.user.js
npm run test:e2e         # real Chrome and Firefox (see CONTRIBUTING.md)
npm run lint             # addons-linter on the Firefox build + syntax check
```
