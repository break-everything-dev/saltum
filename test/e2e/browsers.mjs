/*
 * Browsers for the end-to-end tests: Chrome for Testing (or Chromium) and
 * Firefox, plus Firefox with a real userscript manager (Violentmonkey or
 * Tampermonkey) that installs a script from dist/ the way a user would.
 *
 * Paths can be overridden with CHROME_PATH / FIREFOX_PATH. Managers are
 * looked for in .cache/managers/<name>.xpi (see CONTRIBUTING.md).
 */
import http from 'node:http';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';
import { ROOT } from '../unit/helpers.mjs';


function newestIn(base, ...rest) {
  if (!existsSync(base)) return null;
  for (const d of readdirSync(base).sort().reverse()) {
    const bin = join(base, d, ...rest);
    if (existsSync(bin)) return bin;
  }
  return null;
}

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    newestIn(join(ROOT, '.cache', 'browsers', 'chrome'), 'chrome-linux64', 'chrome'),
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ];
  return candidates.find((p) => p && existsSync(p)) || null;
}

function findFirefox() {
  if (process.env.FIREFOX_PATH && existsSync(process.env.FIREFOX_PATH)) return process.env.FIREFOX_PATH;
  // `npx @puppeteer/browsers install firefox@stable --path .cache/browsers`
  return newestIn(join(ROOT, '.cache', 'browsers', 'firefox'), 'firefox', 'firefox');
}

const MANAGERS_DIR = join(ROOT, '.cache', 'managers');
export const MANAGERS = {
  violentmonkey: { id: '{aecec67f-0d10-4fa7-b7c7-609a2db280cf}', file: join(MANAGERS_DIR, 'violentmonkey.xpi') },
  tampermonkey: { id: 'firefox@tampermonkey.net', file: join(MANAGERS_DIR, 'tampermonkey.xpi') },
  // Unpacked from the Chrome Web Store package (see CONTRIBUTING.md).
  'tampermonkey-chrome': { dir: join(MANAGERS_DIR, 'tampermonkey-chrome') },
};

export const AVAILABLE = {
  chrome: findChrome(),
  firefox: findFirefox(),
  violentmonkey: existsSync(MANAGERS.violentmonkey.file),
  tampermonkey: existsSync(MANAGERS.tampermonkey.file),
  'tampermonkey-chrome': existsSync(join(MANAGERS['tampermonkey-chrome'].dir, 'manifest.json')),
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** A browser with nothing installed. */
export function launchPlain(kind) {
  if (kind === 'chrome') {
    return puppeteer.launch({ executablePath: AVAILABLE.chrome, headless: true, args: ['--no-sandbox', '--no-first-run'] });
  }
  return puppeteer.launch({ browser: 'firefox', executablePath: AVAILABLE.firefox, headless: true });
}

/** Serve the built userscript from a local server; managers download it themselves. */
async function serveUserscript(file) {
  const source = readFileSync(join(ROOT, 'dist', file), 'utf8');
  const server = http
    .createServer((req, res) => {
      res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' });
      res.end(source);
    })
    .listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  return { server, url: `http://127.0.0.1:${server.address().port}/${file}` };
}

const INSTALL_BUTTON = /^install$/i;

/** Wait for a manager's install page to offer Install, and press it. */
async function pressInstall(page) {
  await page.waitForFunction(
    (re) => [...document.querySelectorAll('button, input[type=button], [role=button]')].some((b) => new RegExp(re, 'i').test((b.textContent || b.value || '').trim()) && !b.disabled),
    { timeout: 15000, polling: 100 },
    INSTALL_BUTTON.source
  );
  await page.evaluate((re) => {
    const b = [...document.querySelectorAll('button, input[type=button], [role=button]')].find((x) => new RegExp(re, 'i').test((x.textContent || x.value || '').trim()));
    b.click();
  }, INSTALL_BUTTON.source);
  await sleep(1500);
}

/**
 * Open the script's address until the manager answers with its install page.
 * A manager that has only just started may not notice the first time, and
 * the browser then shows the script as text.
 */
async function openInstallPage(browser, url, isInstallPage) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const opener = await browser.newPage();
    // The manager takes over this navigation, which then never finishes.
    await opener.goto(url, { timeout: 8000 }).catch(() => {});
    for (let i = 0; i < 20; i++) {
      for (const page of await browser.pages()) if (await isInstallPage(page)) return { opener, installPage: page };
      await sleep(250);
    }
    await opener.close().catch(() => {});
  }
  throw new Error('the install page did not open');
}

/**
 * A browser with a userscript manager, and a script from dist/ installed
 * through the manager's own install page, as a user would: open the .user.js
 * address, press Install. `name` is a key of MANAGERS.
 */
export async function launchWithManager(name, file = 'saltum.user.js') {
  if (name === 'tampermonkey-chrome') return launchChromeWithTampermonkey(file);
  const manager = MANAGERS[name];
  const uuid = '7a1700aa-0000-4000-8000-0000000000aa';
  // The manager downloads the script itself, from its background page, so
  // it has to come from a real (local) server, not request interception.
  const { server, url } = await serveUserscript(file);

  const browser = await puppeteer.launch({
    browser: 'firefox',
    executablePath: AVAILABLE.firefox,
    headless: true,
    // The manager's install page runs in a privileged process; BiDi needs this to script it.
    env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' },
    extraPrefsFirefox: {
      'extensions.webextensions.uuids': JSON.stringify({ [manager.id]: uuid }),
      'network.proxy.type': 0,
      'browser.shell.checkDefaultBrowser': false,
    },
  });
  const close = async () => {
    await browser.close();
    server.close();
  };
  try {
    await browser.installExtension(manager.file);
    await sleep(1500);
    const base = `moz-extension://${uuid}/`;
    const hrefOf = (page) =>
      Promise.race([page.evaluate(() => location.href).catch(() => ''), sleep(2000).then(() => '')]);
    const { opener, installPage } = await openInstallPage(browser, url, async (page) => (await hrefOf(page)).startsWith(base));
    await pressInstall(installPage);
    await opener.close().catch(() => {});
    return { browser, close, url };
  } catch (e) {
    await close();
    throw e;
  }
}

/**
 * Chrome for Testing with Tampermonkey. Chrome only lets extensions run
 * userscripts after the "Allow User Scripts" switch on the extension's
 * details page is on, so the test turns it on there, as a user must.
 */
async function launchChromeWithTampermonkey(file) {
  const { server, url } = await serveUserscript(file);
  const browser = await puppeteer.launch({
    executablePath: AVAILABLE.chrome,
    headless: true,
    pipe: true,
    enableExtensions: [MANAGERS['tampermonkey-chrome'].dir],
    args: ['--no-sandbox', '--no-first-run', '--no-proxy-server'],
  });
  const close = async () => {
    await browser.close();
    server.close();
  };
  try {
    const sw = await browser.waitForTarget((t) => t.type() === 'service_worker', { timeout: 20000 });
    const id = /chrome-extension:\/\/([a-p]{32})/.exec(sw.url())[1];
    const settingsPage = await browser.newPage();
    await settingsPage.goto(`chrome://extensions/?id=${id}`);
    await settingsPage.waitForFunction(
      () => {
        const detail = document.querySelector('extensions-manager')?.shadowRoot?.querySelector('extensions-detail-view');
        return !!detail?.shadowRoot?.querySelector('#allow-user-scripts');
      },
      { timeout: 10000, polling: 100 }
    );
    await settingsPage.evaluate(() => {
      const detail = document.querySelector('extensions-manager').shadowRoot.querySelector('extensions-detail-view');
      const row = detail.shadowRoot.querySelector('#allow-user-scripts');
      const toggle = (row.shadowRoot || row).querySelector('cr-toggle');
      if (!toggle.checked) toggle.click();
    });
    await sleep(1500);
    await settingsPage.close();
    const { installPage } = await openInstallPage(browser, url, (page) => page.url().startsWith(`chrome-extension://${id}/ask.html`));
    await pressInstall(installPage);
    return { browser, close, url };
  } catch (e) {
    await close();
    throw e;
  }
}
