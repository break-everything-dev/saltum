#!/bin/sh
# Download what the end-to-end tests run in, into .cache/ (gitignored):
# Chrome for Testing, Firefox, and the Violentmonkey and Tampermonkey
# userscript managers (the published, signed packages).
set -eu
cd "$(dirname "$0")/.."

npx --yes @puppeteer/browsers install chrome@stable --path .cache/browsers
npx --yes @puppeteer/browsers install firefox@stable --path .cache/browsers

m=.cache/managers
mkdir -p "$m"
curl -fsSL -o "$m/violentmonkey.xpi" https://addons.mozilla.org/firefox/downloads/latest/violentmonkey/latest.xpi
curl -fsSL -o "$m/tampermonkey.xpi" https://addons.mozilla.org/firefox/downloads/latest/tampermonkey/latest.xpi
# Tampermonkey for Chrome, from the Chrome Web Store's update service, unpacked.
curl -fsSL -o "$m/tampermonkey-chrome.crx" \
  'https://clients2.google.com/service/update2/crx?response=redirect&prodversion=150.0.0.0&acceptformat=crx3&x=id%3Ddhdgffkkebhmkfjojejmpbldmpobfkfo%26uc'
rm -rf "$m/tampermonkey-chrome"
mkdir "$m/tampermonkey-chrome"
# A .crx is a zip with a header in front; unzip warns about it and exits 1.
unzip -qo "$m/tampermonkey-chrome.crx" -d "$m/tampermonkey-chrome" || test -f "$m/tampermonkey-chrome/manifest.json"
echo "test browsers and managers are in .cache/"
