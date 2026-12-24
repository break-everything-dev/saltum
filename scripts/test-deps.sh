#!/bin/sh
# Download what the end-to-end tests run in, into .cache/ (gitignored):
# Chrome for Testing, Firefox, and the Violentmonkey and Tampermonkey
# userscript managers (the published, signed packages).
#
# These are deliberately the latest versions, not pinned ones: they're what
# people install, and a new version that breaks Saltum should show up here
# first. What was used is printed at the end. Because it varies, nothing in a
# job that runs this script may be published (see .github/workflows/).
set -eu
cd "$(dirname "$0")/.."

# @puppeteer/browsers comes from node_modules, at the version in the lockfile.
npx --no-install @puppeteer/browsers install chrome@stable --path .cache/browsers
npx --no-install @puppeteer/browsers install firefox@stable --path .cache/browsers

m=.cache/managers
mkdir -p "$m"
curl -fsSL -o "$m/violentmonkey.xpi" https://addons.mozilla.org/firefox/downloads/latest/violentmonkey/latest.xpi
curl -fsSL -o "$m/tampermonkey.xpi" https://addons.mozilla.org/firefox/downloads/latest/tampermonkey/latest.xpi
# Tampermonkey for Chrome, from the Chrome Web Store's update service, unpacked.
curl -fsSL -o "$m/tampermonkey-chrome.crx" \
  'https://clients2.google.com/service/update2/crx?response=redirect&prodversion=150.0&acceptformat=crx3&x=id%3Ddhdgffkkebhmkfjojejmpbldmpobfkfo%26uc'
rm -rf "$m/tampermonkey-chrome"
mkdir "$m/tampermonkey-chrome"
# A .crx is a zip with a header in front; unzip warns about it and exits 1.
unzip -qo "$m/tampermonkey-chrome.crx" -d "$m/tampermonkey-chrome" || test -f "$m/tampermonkey-chrome/manifest.json"

echo "Test browsers and managers, in .cache/:"
ls -d .cache/browsers/*/*
version() { node -p 'JSON.parse(require("fs").readFileSync(0, "utf8")).version'; }
echo "violentmonkey (Firefox) $(unzip -p "$m/violentmonkey.xpi" manifest.json | version)"
echo "tampermonkey (Firefox) $(unzip -p "$m/tampermonkey.xpi" manifest.json | version)"
echo "tampermonkey (Chrome) $(version < "$m/tampermonkey-chrome/manifest.json")"
sha256sum "$m"/*.xpi "$m"/*.crx
