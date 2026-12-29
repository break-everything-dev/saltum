/*
 * End-to-end for Saltum Captions, inside real userscript managers: Firefox
 * with Violentmonkey, Firefox with Tampermonkey and Chrome with
 * Tampermonkey, against a stand-in for Crunchyroll's player.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { AVAILABLE, launchWithManager } from './browsers.mjs';
import { serveFixtures } from './fixtures/sites.mjs';
import { crunchyroll } from './fixtures/crunchyroll-player.mjs';

const SETUPS = [
  { manager: 'violentmonkey', browser: 'firefox', title: 'Firefox + Violentmonkey' },
  { manager: 'tampermonkey', browser: 'firefox', title: 'Firefox + Tampermonkey' },
  { manager: 'tampermonkey-chrome', browser: 'chrome', title: 'Chrome + Tampermonkey' },
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** What the script shows: each group's place and text. */
const shown = (page) =>
  page.evaluate(() => {
    const host = document.querySelector('saltum-captions');
    if (!host) return [];
    return [...host.shadowRoot.querySelectorAll('.group')].map((g) => ({
      place: g.getAttribute('style').replace(/:.*/, ''),
      up: Math.round(parseFloat(g.getAttribute('style').replace(/^\D+/, ''))),
      text: [...g.querySelectorAll('.row')].map((r) => r.textContent).join(' / '),
    }));
  });

async function waitFor(page, want, message, ms = 6000) {
  const until = Date.now() + ms;
  let got;
  do {
    got = await shown(page);
    if (want(got)) return got;
    await sleep(100);
  } while (Date.now() < until);
  return assert.fail(`${message}; shown: ${JSON.stringify(got)}`);
}
const says = (text) => (groups) => groups.length === 1 && groups[0].text === text;
const nothing = (groups) => groups.length === 0;
const seek = (page, s) => page.evaluate((t) => void (document.querySelector('video').currentTime = t), s);

for (const { manager, browser, title } of SETUPS) {
  const skip = !AVAILABLE[browser] ? `${browser} not installed` : !AVAILABLE[manager] ? `${manager} not downloaded` : false;
  describe(`Captions: ${title}`, { skip }, () => {
    let ctx;
    before(async () => {
      ctx = await launchWithManager(manager, 'saltum-captions.user.js');
    });
    after(async () => {
      if (ctx) await ctx.close();
    });

    async function open(id, subtitles) {
      const page = await ctx.browser.newPage();
      await serveFixtures(page, crunchyroll);
      await page.goto(`https://www.crunchyroll.com/watch/${id}/a-dub`, { waitUntil: 'load' });
      await page.waitForFunction(() => window.__ready, { timeout: 8000, polling: 50 });
      await page.evaluate((s) => window.__choose(s), subtitles);
      return page;
    }

    for (const [id, how] of [
      ['GDUB00001', 'an ordinary page'],
      ['GDUB00002', 'a page that keeps scripts out'],
    ]) {
      test(`"English": captions on top, in time with the episode, clear of signs (${how})`, async () => {
        const page = await open(id, 'en-US');
        // The episode starts 5.5 s into the video, so its second 4 is 9.5.
        await seek(page, 9.5);
        const [usual] = await waitFor(page, says('Turn left at the bookshop.'), 'first caption');
        assert.deepEqual([usual.place, usual.up], ['bottom', 7]);
        await seek(page, 16.5);
        await waitFor(page, nothing, 'nothing between captions');
        await seek(page, 21.5);
        const [moved] = await waitFor(page, says('[door creaks] / I know this place.'), 'second caption');
        assert.ok(moved.place === 'bottom' && moved.up >= 15, `above the sign: ${JSON.stringify(moved)}`);
        assert.deepEqual(await page.evaluate(() => window.__checks), { answer: true, request: true, aborts: true }, "the page's own requests");
        await page.close();
      });
    }

    test('"English [CC]" or none: adds nothing; back to "English": captions again', async () => {
      const page = await open('GDUB00001', 'none');
      await seek(page, 9.5);
      await sleep(2500);
      assert.deepEqual(await shown(page), []);
      await page.evaluate(() => window.__choose('en-US'));
      await seek(page, 9.5);
      await waitFor(page, says('Turn left at the bookshop.'), 'after choosing English');
      await page.evaluate(() => window.__choose('none'));
      await seek(page, 9.5);
      await waitFor(page, nothing, 'after choosing [CC]');
      await page.close();
    });
  });
}
