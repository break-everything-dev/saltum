/*
 * End-to-end: the built extension in real Chrome and Firefox, against
 * fixture pages served under the real streaming hostnames.
 *
 *   npm run build && npm run test:e2e
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { AVAILABLE, launch } from './browsers.mjs';
import { serveFixtures } from './fixtures/sites.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

for (const kind of ['chrome', 'firefox']) {
  describe(`${kind}`, { skip: AVAILABLE[kind] ? false : `${kind} not installed` }, () => {
    let ctx;
    let ext; // an extension page, for settings and stats

    before(async () => {
      ctx = await launch(kind);
      ext = await ctx.openExtPage('options/options.html');
      await ext.waitForFunction(() => document.body.classList.contains('ready'), { timeout: 15000, polling: 100 });
      await resetSettings();
    });

    after(async () => {
      if (ctx) await ctx.browser.close();
    });

    // ---------- helpers ----------

    async function resetSettings() {
      await ext.evaluate(async () => {
        await globalThis.Saltum.settings.saveAll({});
        await globalThis.Saltum.api.storage.local.set({ stats: null });
      });
    }

    async function setCategory(category, on) {
      await ext.evaluate(
        async (c, v) => {
          await globalThis.Saltum.settings.update((s) => {
            s.categories[c] = v;
          });
        },
        category,
        on
      );
      await sleep(150);
    }

    async function stats() {
      return ext.evaluate(async () => (await globalThis.Saltum.api.storage.local.get('stats')).stats);
    }

    async function open(url) {
      const page = await ctx.browser.newPage();
      await serveFixtures(page);
      await page.goto(url, { waitUntil: 'load' });
      await sleep(400); // content scripts run at document_idle
      return page;
    }

    async function pressed(target, name, timeout = 4000) {
      await target.waitForFunction((n) => window.__log.includes(n), { timeout, polling: 50 }, name);
    }

    async function notPressed(target, names, wait = 2500) {
      await sleep(wait);
      const log = await target.evaluate(() => window.__log.slice());
      for (const n of [].concat(names)) assert.ok(!log.includes(n), `${n} must not be pressed (log: ${log.join(', ')})`);
    }

    // ---------- sites ----------

    test('Netflix: skip intro, with a toast and time saved', async () => {
      const page = await open('https://www.netflix.com/watch/80000001');
      await page.evaluate(() => {
        const box = window.__show('<button data-uia="player-skip-intro" data-name="intro">Skip Intro</button>');
        box.querySelector('button').addEventListener('click', () => {
          window.__jump(85);
          box.remove();
        });
      });
      await pressed(page, 'intro');
      assert.ok(await page.evaluate(() => !!document.querySelector('saltum-toast')), 'toast shown');
      await sleep(2200);
      const s = await stats();
      assert.equal(s.counts.intro, 1);
      assert.ok(s.secondsSaved >= 80 && s.secondsSaved <= 90, `time saved ${s.secondsSaved}`);
      assert.equal(s.perSite.netflix, 1);
      await page.close();
    });

    test('Netflix: end card presses Next episode, never Watch credits or the control bar', async () => {
      const page = await open('https://www.netflix.com/watch/80000001');
      await page.evaluate(() => {
        window.__show(`
          <button data-uia="control-next" aria-label="Next Episode" data-name="control-next"></button>
          <button data-uia="watch-credits-seamless-button" data-name="watch-credits">Watch Credits</button>
          <button data-uia="next-episode-seamless-button" data-name="next">Next Episode</button>`);
      });
      await pressed(page, 'next');
      await notPressed(page, ['watch-credits', 'control-next']);
      const count = await page.evaluate(() => window.__log.filter((n) => n === 'next').length);
      assert.equal(count, 1, 'next episode pressed exactly once');
      await page.close();
    });

    test('Netflix: "Are you still watching?" is off by default, on when enabled', async () => {
      const page = await open('https://www.netflix.com/watch/80000001');
      await page.evaluate(() => window.__show('<button data-uia="interrupt-autoplay-continue" data-name="continue">Continue Watching</button>'));
      await notPressed(page, 'continue', 2000);
      await setCategory('stillWatching', true);
      await pressed(page, 'continue');
      await setCategory('stillWatching', false);
      await page.close();
    });

    test('a category switched off is left alone, live', async () => {
      const page = await open('https://www.netflix.com/watch/80000001');
      await setCategory('recap', false);
      await page.evaluate(() => window.__show('<button data-uia="player-skip-recap" data-name="recap">Skip Recap</button>'));
      await notPressed(page, 'recap', 2000);
      await setCategory('recap', true);
      await pressed(page, 'recap');
      await page.close();
    });

    test('Prime Video: text-classified skip and the next-up card, not the ad timer', async () => {
      const page = await open('https://www.primevideo.com/detail/0TESTTEST/');
      await page.evaluate(() =>
        window.__show(`
          <div class="atvwebplayersdk-adtimeindicator-text" role="button" data-name="ad">Ad 0:15</div>
          <button class="atvwebplayersdk-skipelement-button fu4rd6c" data-name="skip">Skip Recap</button>`)
      );
      await pressed(page, 'skip');
      await page.evaluate(() => window.__show('<div class="atvwebplayersdk-nextupcard-button" role="button" data-name="nextup">Next up</div>'));
      await pressed(page, 'nextup');
      await notPressed(page, 'ad', 500);
      await page.close();
    });

    test('Disney+: button two shadow roots deep', async () => {
      const page = await open('https://www.disneyplus.com/play/test');
      await page.evaluate(() => window.__disneySkip('SKIP INTRO'));
      await pressed(page, 'disney-skip');
      await page.close();
    });

    test('HBO Max: data-testid skip button', async () => {
      const page = await open('https://play.hbomax.com/video/watch/test');
      await page.evaluate(() => window.__show('<button data-testid="player-ux-skip-button" data-name="skip">Skip Intro</button>'));
      await pressed(page, 'skip');
      await page.close();
    });

    test('Crunchyroll: player inside an iframe; its own next-episode control untouched', async () => {
      const page = await open('https://www.crunchyroll.com/watch/GTEST/episode');
      let frame = null;
      for (let i = 0; i < 40 && !frame; i++) {
        frame = page.frames().find((f) => f.url().startsWith('https://static.crunchyroll.com/'));
        if (!frame) await sleep(100);
      }
      assert.ok(frame, 'player frame loaded');
      await frame.waitForFunction(() => typeof window.__show === 'function', { polling: 100 });
      await sleep(400);
      await frame.evaluate(() =>
        window.__show(`
          <button data-testid="next-episode-button" aria-label="Next Episode" data-name="cr-next"></button>
          <button aria-label="Skip Intro" data-name="cr-skip"><svg data-testid="skip-intro-icon" width="10" height="10"></svg> SKIP INTRO</button>`)
      );
      await pressed(frame, 'cr-skip');
      await notPressed(frame, 'cr-next', 1500);
      await page.close();
    });

    test('Apple TV+: button in a closed shadow root, found by text', async () => {
      const page = await open('https://tv.apple.com/us/episode/test');
      await page.evaluate(() => window.__appleSkip());
      await pressed(page, 'apple-skip', 5000);
      await page.close();
    });

    test('Hulu: generic text matching, no ads', async () => {
      const page = await open('https://www.hulu.com/watch/test');
      await page.evaluate(() =>
        window.__show(`
          <button data-name="ad">Skip Ad</button>
          <button class="SkipButton" data-name="skip">SKIP INTRO</button>`)
      );
      await pressed(page, 'skip');
      await notPressed(page, 'ad', 800);
      await page.close();
    });

    test('nothing happens on sites that were not enabled', async () => {
      const page = await open('https://www.example.org/video');
      await page.evaluate(() => window.__show('<button class="skip" data-name="skip">Skip Intro</button>'));
      await notPressed(page, 'skip', 2500);
      assert.equal(await page.evaluate(() => !!document.querySelector('saltum-toast')), false);
      await page.close();
    });

    test('master switch off stops everything', async () => {
      await ext.evaluate(() => globalThis.Saltum.settings.update((s) => { s.enabled = false; }));
      const page = await open('https://www.netflix.com/watch/80000001');
      await page.evaluate(() => window.__show('<button data-uia="player-skip-intro" data-name="intro">Skip Intro</button>'));
      await notPressed(page, 'intro', 2000);
      await ext.evaluate(() => globalThis.Saltum.settings.update((s) => { s.enabled = true; }));
      await pressed(page, 'intro');
      await page.close();
    });

    // ---------- extension pages ----------

    test('popup renders and its switches save settings', async () => {
      const popup = await ctx.openExtPage('popup/popup.html');
      await popup.waitForFunction(() => document.body.classList.contains('ready'), { timeout: 10000, polling: 100 });
      const ids = await popup.$$eval('#cats input', (els) => els.map((e) => [e.id, e.checked]));
      assert.deepEqual(ids, [
        ['cat-intro', true],
        ['cat-recap', true],
        ['cat-credits', true],
        ['cat-nextEpisode', true],
        ['cat-stillWatching', false],
      ]);
      await popup.click('label[for="cat-credits"]');
      await sleep(300);
      const saved = await ext.evaluate(async () => (await globalThis.Saltum.settings.load()).categories.credits);
      assert.equal(saved, false);
      await popup.click('label[for="cat-credits"]');
      await sleep(300);
      assert.match(await popup.$eval('#stats', (e) => e.textContent), /skip/);
      await ctx.closeExtPage(popup);
    });

    test('options page lists every site with access granted', async () => {
      await ext.evaluate(() => location.reload());
      await sleep(500);
      await ext.waitForFunction(() => document.body.classList.contains('ready'), { timeout: 10000, polling: 100 });
      const rows = await ext.$$eval('#sites .row', (els) => els.map((e) => e.textContent));
      assert.equal(rows.length, 12);
      assert.ok(rows.every((t) => !t.includes('Needs access')), rows.join(' | '));
      // No "needs access" warning (the install tab may show the friendly "ready" note).
      assert.equal(await ext.$eval('#welcome', (e) => e.hidden || !e.classList.contains('warn')), true);
    });

    test('demo player: the real engine presses the right buttons', async () => {
      const demo = await ctx.openExtPage('demo/demo.html');
      await demo.click('#play');
      await demo.waitForFunction(() => document.querySelector('#play').textContent === 'Play again', { timeout: 45000, polling: 250 });
      const log = await demo.$$eval('#log li', (els) => els.map((e) => `${e.className}: ${e.textContent}`));
      assert.equal(log.filter((l) => l.startsWith('bad')).length, 0, log.join('\n'));
      assert.equal(log.filter((l) => l.startsWith('ok')).length, 5, log.join('\n'));
      assert.ok(log.some((l) => l.startsWith('left') && l.includes('Keep watching')), log.join('\n'));
      await ctx.closeExtPage(demo);
    });
  });
}
