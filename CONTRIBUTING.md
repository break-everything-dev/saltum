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
npm run test:unit   # fast: classifier, settings, site table, engine, built script (jsdom)
npm run lint        # syntax, the userscript's metadata, the rules in AGENTS.md
npm run test:deps   # once: Chrome for Testing, Firefox, Violentmonkey, Tampermonkey
npm run test:e2e    # builds, then the end-to-end suites
```

`test:deps` downloads into `.cache/` (gitignored): Chrome for Testing and
Firefox through `@puppeteer/browsers`, the signed Violentmonkey and
Tampermonkey packages from addons.mozilla.org, and Tampermonkey for Chrome
from the Chrome Web Store's update service.

The end-to-end suites:

* `test/e2e/managers.test.mjs` installs `dist/saltum.user.js` through the
  manager's own install page (served from a local server), as a user would,
  in Firefox + Violentmonkey, Firefox + Tampermonkey and Chrome +
  Tampermonkey (with *Allow User Scripts* switched on). It then checks what
  gets pressed on small fixture copies of each player, served under the
  real hostnames through request interception; nothing goes to the real
  sites. In Chrome it also drives Saltum's menu through Tampermonkey's
  popup.
* `test/e2e/captions.test.mjs` does the same with
  `dist/saltum-captions.user.js`, in the same three setups, on a stand-in
  for Crunchyroll's player that plays a minute of silence.
* `test/e2e/userscript.test.mjs` runs the built script in plain Chrome and
  Firefox with a stand-in for `GM_*`: quick, no managers needed.

A browser or manager that isn't in `.cache/` (or `CHROME_PATH` /
`FIREFOX_PATH`) is skipped, not failed. Branded Google Chrome doesn't load
unpacked extensions from the command line any more; the tests use Chrome
for Testing.

## Trying your build

`npm run build` writes the scripts to `dist/`. In your manager's dashboard,
create a new script and paste it in, or serve the folder
(`npx http-server dist`) and open the file's address to get the install
page.

## Pull requests

* One topic per pull request; CI must be green.
* Commit messages: [Conventional Commits](https://www.conventionalcommits.org/)
  (`fix(netflix): …`, `feat: …`, `docs: …`, `test: …`).
* Keep personal details out of everything: code, fixtures, commit messages,
  issues and screenshots. Use neutral examples such as
  `http://192.0.2.20:8080`.
* New sites, new `@grant`s and anything that presses a new kind of button
  need a sentence in the pull request on why it's safe.

## Releases

1. Bump `version` in `package.json` (and `package-lock.json`) and add a
   section for it to `CHANGELOG.md`, on `main`.
2. On GitHub: **Actions** → **Release** → **Run workflow**, on `main`.

All scripts share that version. The workflow runs the whole test suite. If it
passes, a separate job builds them from a fresh checkout, attaches them to a
*draft* release tagged `vX.Y.Z` with that CHANGELOG section as its notes,
checks the attached files, and publishes. If anything fails, nothing is published and the previous
release stays the latest; fix it and run the workflow again.

Please don't publish a release by hand from the Releases page: installed
copies update from `releases/latest/download/<name>.user.js`, which fails for
everybody while the latest release has no files attached.
