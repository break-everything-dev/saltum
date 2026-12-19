/*
 * Launch Chrome (for Testing / Chromium) and Firefox with the built
 * extension loaded. Paths can be overridden with CHROME_PATH / FIREFOX_PATH.
 */
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';
import { ROOT } from '../unit/helpers.mjs';

export const DIST = { chrome: join(ROOT, 'dist', 'chrome'), firefox: join(ROOT, 'dist', 'firefox') };
const GECKO_ID = 'saltum@break-everything-dev';
const FIREFOX_UUID = '5a1700aa-0000-4000-8000-00000000e2e0';

function newestIn(base, ...rest) {
  if (!existsSync(base)) return null;
  for (const d of readdirSync(base).sort().reverse()) {
    const bin = join(base, d, ...rest);
    if (existsSync(bin)) return bin;
  }
  return null;
}

function findChrome() {
  // Branded Google Chrome ignores --load-extension since version 137; use
  // Chrome for Testing or Chromium. `npx @puppeteer/browsers install
  // chrome@stable --path .cache/browsers` puts one where this looks.
  const candidates = [
    process.env.CHROME_PATH,
    newestIn(join(ROOT, '.cache', 'browsers', 'chrome'), 'chrome-linux64', 'chrome'),
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/opt/google/chrome/chrome',
  ];
  return candidates.find((p) => p && existsSync(p)) || null;
}

function findFirefox() {
  if (process.env.FIREFOX_PATH && existsSync(process.env.FIREFOX_PATH)) return process.env.FIREFOX_PATH;
  // `npx @puppeteer/browsers install firefox@stable --path .cache/browsers`
  return newestIn(join(ROOT, '.cache', 'browsers', 'firefox'), 'firefox', 'firefox');
}

export const AVAILABLE = { chrome: findChrome(), firefox: findFirefox() };

/** A browser without the extension (for the userscript tests). */
export function launchPlain(kind) {
  if (kind === 'chrome') {
    return puppeteer.launch({ executablePath: AVAILABLE.chrome, headless: true, args: ['--no-sandbox', '--no-first-run'] });
  }
  return puppeteer.launch({ browser: 'firefox', executablePath: AVAILABLE.firefox, headless: true });
}

export async function launch(kind) {
  if (kind === 'chrome') {
    const browser = await puppeteer.launch({
      executablePath: AVAILABLE.chrome,
      headless: true,
      pipe: true,
      enableExtensions: [DIST.chrome],
      args: ['--no-sandbox', '--no-first-run', '--no-default-browser-check'],
    });
    const sw = await browser.waitForTarget((t) => t.type() === 'service_worker' && t.url().endsWith('/background/background.js'), { timeout: 15000 });
    const base = /^chrome-extension:\/\/[a-p]{32}\//.exec(sw.url())[0];
    const openExtPage = async (path) => {
      const page = await browser.newPage();
      await page.goto(base + path);
      return page;
    };
    const closeExtPage = (page) => page.close();
    return { browser, base, kind, openExtPage, closeExtPage };
  }
  if (kind === 'firefox') {
    const browser = await puppeteer.launch({
      browser: 'firefox',
      executablePath: AVAILABLE.firefox,
      headless: true,
      // Extension pages run in a privileged process; BiDi needs this to script them.
      env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' },
      extraPrefsFirefox: {
        'extensions.webextensions.uuids': JSON.stringify({ [GECKO_ID]: FIREFOX_UUID }),
        'extensions.autoDisableScopes': 0,
        'browser.shell.checkDefaultBrowser': false,
      },
    });
    await browser.installExtension(DIST.firefox);
    const base = `moz-extension://${FIREFOX_UUID}/`;
    const hrefOf = (page) =>
      Promise.race([page.evaluate(() => location.href).catch(() => ''), new Promise((r) => setTimeout(() => r(''), 2000))]);
    const findPage = async (pred, exclude = new Set(), timeout = 15000) => {
      const end = Date.now() + timeout;
      while (Date.now() < end) {
        for (const page of await browser.pages()) {
          if (exclude.has(page)) continue;
          if (pred(await hrefOf(page))) return page;
        }
        await new Promise((r) => setTimeout(r, 200));
      }
      throw new Error('extension page did not open');
    };
    // WebDriver BiDi can't open moz-extension:// URLs and doesn't report
    // windows that extension pages open, so one tab does it all: the options
    // page the install opened, navigated in place.
    const tab = await findPage((h) => h.startsWith(base + 'options/options.html'));
    const goTo = async (url) => {
      await tab.evaluate((u) => {
        location.href = u;
      }, url);
      const end = Date.now() + 10000;
      while (Date.now() < end && (await hrefOf(tab)) !== url) await new Promise((r) => setTimeout(r, 100));
      return tab;
    };
    const openExtPage = async (path) => (path === 'options/options.html' ? tab : goTo(base + path));
    const closeExtPage = async () => {
      await goTo(base + 'options/options.html');
    };
    return { browser, base, kind, openExtPage, closeExtPage };
  }
  throw new Error(`unknown browser ${kind}`);
}
