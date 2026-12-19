# Contributing to Saltum

Thanks for helping. Most contributions are site fixes: see
[docs/SITES.md](docs/SITES.md). For anything bigger, read
[docs/dev/DESIGN.md](docs/dev/DESIGN.md) first; it's the contract the code
follows.

## Setup

Node.js 20 or newer.

```sh
npm ci
```

## Tests

```sh
npm run test:unit   # fast: classifier, settings, site table, engine under jsdom
npm run lint        # builds, syntax-checks, runs Mozilla's addons-linter
npm run test:e2e    # builds first via `npm test`; real browsers
```

The end-to-end tests load the built extension into **Chrome for Testing**
and **Firefox**, serve small fixture pages under the real streaming
hostnames through request interception (nothing goes to the real sites),
and check what gets pressed and what must not be. They look for browsers
in `.cache/browsers/` (and `CHROME_PATH` / `FIREFOX_PATH`):

```sh
npx @puppeteer/browsers install chrome@stable --path .cache/browsers
npx @puppeteer/browsers install firefox@stable --path .cache/browsers
```

Branded Google Chrome ignores `--load-extension`, so use Chrome for
Testing or Chromium. A browser that isn't found is skipped, not failed.

`npm test` runs unit tests, the build and the end-to-end tests.

## Trying your build

`node scripts/build.mjs` writes `dist/chrome`, `dist/firefox` and
`dist/saltum.user.js`. Load
`dist/chrome` with **Load unpacked** in `chrome://extensions`, or
`dist/firefox/manifest.json` with **Load Temporary Add-on…** in
`about:debugging#/runtime/this-firefox`. The demo player (settings →
*Open the demo player*) is a quick check.

## Pull requests

* One topic per pull request; CI must be green.
* Commit messages: [Conventional Commits](https://www.conventionalcommits.org/)
  (`fix(netflix): …`, `feat: …`, `docs: …`, `test: …`).
* Keep personal details out of everything: code, fixtures, commit messages,
  issues and screenshots. Use neutral examples such as
  `http://192.0.2.20:8080`.
* New permissions, new sites and anything that presses a new kind of button
  need a sentence in the pull request on why it's safe.

## Releases

1. Bump `version` in `package.json` and add a section to `CHANGELOG.md`.
2. Tag `vX.Y.Z` and push the tag. The release workflow tests, packages and
   publishes the Chrome and Firefox zips and the userscript.
3. Optional: with the repository secrets `AMO_JWT_ISSUER` and
   `AMO_JWT_SECRET` (an API key from addons.mozilla.org → Developer Hub →
   Manage API Keys), the workflow also has Mozilla sign the Firefox package
   as an unlisted add-on and attaches the signed `.xpi`, which Firefox
   installs permanently.
