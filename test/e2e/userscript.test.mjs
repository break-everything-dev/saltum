/*
 * End-to-end: the built userscript (dist/saltum.user.js) in real Chrome and
 * Firefox, with a stand-in for the userscript manager's GM_* functions.
 * Real managers (Tampermonkey, Violentmonkey) inject it the same way:
 * after the page loads, with these functions available.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AVAILABLE, launchPlain } from './browsers.mjs';
import { serveFixtures } from './fixtures/sites.mjs';
import { ROOT } from '../unit/helpers.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const GM_SHIM = `
  window.__store = {};
  window.__menu = [];
  window.GM_getValue = (k, d) => (k in window.__store ? JSON.parse(window.__store[k]) : d);
  window.GM_setValue = (k, v) => { window.__store[k] = JSON.stringify(v); };
  window.GM_registerMenuCommand = (label) => window.__menu.push(label);
  window.GM_unregisterMenuCommand = () => {};
  window.GM_addValueChangeListener = () => 1;
`;

for (const kind of ['chrome', 'firefox']) {
  describe(`userscript in ${kind}`, { skip: AVAILABLE[kind] ? false : `${kind} not installed` }, () => {
    let browser;
    const bundle = () => readFileSync(join(ROOT, 'dist', 'saltum.user.js'), 'utf8');

    before(async () => {
      browser = await launchPlain(kind);
    });
    after(async () => {
      if (browser) await browser.close();
    });

    async function open(url) {
      const page = await browser.newPage();
      await serveFixtures(page);
      await page.goto(url, { waitUntil: 'load' });
      await page.evaluate(GM_SHIM);
      await page.addScriptTag({ content: bundle() });
      return page;
    }

    test('presses Netflix Skip Intro and Next episode, not Watch credits', async () => {
      const page = await open('https://www.netflix.com/watch/80000001');
      await page.evaluate(() => window.__show('<button data-uia="player-skip-intro" data-name="intro">Skip Intro</button>'));
      await page.waitForFunction(() => window.__log.includes('intro'), { timeout: 4000, polling: 50 });
      assert.ok(await page.evaluate(() => !!document.querySelector('saltum-toast')), 'toast shown');
      await page.evaluate(() =>
        window.__show(`
          <button data-uia="watch-credits-seamless-button" data-name="watch-credits">Watch Credits</button>
          <button data-uia="next-episode-seamless-button" data-name="next">Next Episode</button>`)
      );
      await page.waitForFunction(() => window.__log.includes('next'), { timeout: 4000, polling: 50 });
      await sleep(1500);
      assert.ok(!(await page.evaluate(() => window.__log.includes('watch-credits'))));
      assert.ok((await page.evaluate(() => window.__menu)).includes('✅ Skip intro'));
      assert.equal(await page.evaluate(() => typeof window.Saltum), 'undefined', 'nothing leaks to the page');
      await page.close();
    });

    test('Disney+ shadow DOM and Hulu text matching', async () => {
      const disney = await open('https://www.disneyplus.com/play/test');
      await disney.evaluate(() => window.__disneySkip('Skip Recap'));
      await disney.waitForFunction(() => window.__log.includes('disney-skip'), { timeout: 4000, polling: 50 });
      await disney.close();
      const hulu = await open('https://www.hulu.com/watch/test');
      await hulu.evaluate(() => window.__show('<button data-name="ad">Skip Ad</button><button data-name="skip">SKIP INTRO</button>'));
      await hulu.waitForFunction(() => window.__log.includes('skip'), { timeout: 4000, polling: 50 });
      assert.ok(!(await hulu.evaluate(() => window.__log.includes('ad'))));
      await hulu.close();
    });
  });
}
