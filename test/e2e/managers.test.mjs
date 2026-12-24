/*
 * End-to-end inside real userscript managers: Firefox with Violentmonkey,
 * Firefox with Tampermonkey and Chrome with Tampermonkey. Saltum is
 * installed from its .user.js through the manager's install page, then
 * tested against the fixture players.
 *
 * Managers are downloaded into .cache/managers/ (see CONTRIBUTING.md);
 * without them these tests are skipped.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { AVAILABLE, launchWithManager } from './browsers.mjs';
import { serveFixtures } from './fixtures/sites.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const SETUPS = [
  { manager: 'violentmonkey', browser: 'firefox', title: 'Firefox + Violentmonkey' },
  { manager: 'tampermonkey', browser: 'firefox', title: 'Firefox + Tampermonkey' },
  { manager: 'tampermonkey-chrome', browser: 'chrome', title: 'Chrome + Tampermonkey' },
];

for (const { manager, browser, title } of SETUPS) {
  const skip = !AVAILABLE[browser] ? `${browser} not installed` : !AVAILABLE[manager] ? `${manager} not downloaded` : false;
  describe(title, { skip }, () => {
    let ctx;
    before(async () => {
      ctx = await launchWithManager(manager);
    });
    after(async () => {
      if (ctx) await ctx.close();
    });

    async function open(url) {
      const page = await ctx.browser.newPage();
      await serveFixtures(page);
      await page.goto(url, { waitUntil: 'load' });
      await sleep(500);
      return page;
    }
    const pressed = (target, name, timeout = 5000) =>
      target.waitForFunction((n) => window.__log.includes(n), { timeout, polling: 50 }, name);
    async function notPressed(target, names, wait = 2500) {
      await sleep(wait);
      const log = await target.evaluate(() => window.__log.slice());
      for (const n of [].concat(names)) assert.ok(!log.includes(n), `${n} must not be pressed (log: ${log.join(', ')})`);
    }

    test('Netflix: skip intro with the on-screen note; next episode but never Watch credits', async () => {
      const page = await open('https://www.netflix.com/watch/80000001');
      await page.evaluate(() => {
        const box = window.__show('<button data-uia="player-skip-intro" data-name="intro">Skip Intro</button>');
        box.querySelector('button').addEventListener('click', () => box.remove());
      });
      await pressed(page, 'intro');
      assert.ok(await page.evaluate(() => !!document.querySelector('saltum-toast')), 'note shown');
      await page.evaluate(() =>
        window.__show(`
          <button data-uia="control-next" aria-label="Next Episode" data-name="control-next"></button>
          <button data-uia="watch-credits-seamless-button" data-name="watch-credits">Watch Credits</button>
          <button data-uia="next-episode-seamless-button" data-name="next">Next Episode</button>`)
      );
      await pressed(page, 'next');
      await notPressed(page, ['watch-credits', 'control-next'], 2000);
      assert.equal(await page.evaluate(() => typeof window.Saltum), 'undefined', 'nothing added to the page');
      await page.close();
    });

    test('"Are you still watching?" is left alone by default', async () => {
      const page = await open('https://www.netflix.com/watch/80000001');
      await page.evaluate(() => window.__show('<button data-uia="interrupt-autoplay-continue" data-name="continue">Continue Watching</button>'));
      await notPressed(page, 'continue', 2500);
      await page.close();
    });

    test('Prime Video skip element; Disney+ two shadow roots deep', async () => {
      const prime = await open('https://www.primevideo.com/detail/0TESTTEST/');
      await prime.evaluate(() => window.__show('<button class="atvwebplayersdk-skipelement-button" data-name="skip">Skip Recap</button>'));
      await pressed(prime, 'skip');
      await prime.close();
      const disney = await open('https://www.disneyplus.com/play/test');
      await disney.evaluate(() => window.__disneySkip('SKIP INTRO'));
      await pressed(disney, 'disney-skip');
      await disney.close();
    });

    test('Crunchyroll: the player iframe', async () => {
      const page = await open('https://www.crunchyroll.com/watch/GTEST/episode');
      let frame = null;
      for (let i = 0; i < 40 && !frame; i++) {
        frame = page.frames().find((f) => f.url().startsWith('https://static.crunchyroll.com/'));
        if (!frame) await sleep(100);
      }
      assert.ok(frame, 'player frame loaded');
      await frame.waitForFunction(() => typeof window.__show === 'function', { polling: 100 });
      await sleep(500);
      await frame.evaluate(() =>
        window.__show(`
          <button data-testid="next-episode-button" aria-label="Next Episode" data-name="cr-next"></button>
          <button aria-label="Skip Intro" data-name="cr-skip"><svg data-testid="skip-intro-icon" width="10" height="10"></svg> SKIP INTRO</button>`)
      );
      await pressed(frame, 'cr-skip');
      await notPressed(frame, 'cr-next', 1500);
      await page.close();
    });

    test('Crunchyroll: frozen at the very end after Skip Credits -> next episode; not when time is left', async () => {
      const stuck = await open('https://www.crunchyroll.com/watch/GSTUCK/episode-5');
      await stuck.waitForFunction(() => window.__ready(), { timeout: 10000, polling: 100 });
      await stuck.evaluate(() => window.__credits(0)); // lands on the very end
      await pressed(stuck, 'cr-skip');
      await notPressed(stuck, 'cr-next', 5000); // the site's own autoplay goes first
      await pressed(stuck, 'cr-next', 9000);
      assert.equal(await stuck.evaluate(() => window.__log.filter((n) => n === 'cr-next').length), 1);
      await stuck.close();

      // Skip Credits that leaves 4 s to watch (a post-credits scene): the
      // video plays out and Saltum doesn't touch Next episode.
      const scene = await open('https://www.crunchyroll.com/watch/GSTUCK/episode-5');
      await scene.waitForFunction(() => window.__ready(), { timeout: 10000, polling: 100 });
      await scene.evaluate(() => window.__credits(4));
      await pressed(scene, 'cr-skip');
      await notPressed(scene, 'cr-next', 16000);
      await scene.close();
    });

    test('Apple TV+: a button in a closed shadow root', async () => {
      const page = await open('https://tv.apple.com/us/episode/test');
      await page.evaluate(() => window.__appleSkip());
      await pressed(page, 'apple-skip', 6000);
      await page.close();
    });

    test('Hulu: text matching, ads left alone; other sites untouched', async () => {
      const hulu = await open('https://www.hulu.com/watch/test');
      await hulu.evaluate(() => window.__show('<button data-name="ad">Skip Ad</button><button class="SkipButton" data-name="skip">SKIP INTRO</button>'));
      await pressed(hulu, 'skip');
      await notPressed(hulu, 'ad', 800);
      await hulu.close();
      const other = await open('https://www.example.org/video');
      await other.evaluate(() => window.__show('<button class="skip" data-name="skip">Skip Intro</button>'));
      await notPressed(other, 'skip', 2500);
      await other.close();
    });
  });
}

// ---------- the menu, inside Tampermonkey's own popup (Chrome) ----------
// Chrome can open an extension's toolbar popup for a tab; WebDriver BiDi
// (Firefox) can't yet, so the menu is exercised here in Chrome only. The
// same menu code runs in every manager.

describe('Chrome + Tampermonkey: the menu', { skip: !AVAILABLE.chrome ? 'chrome not installed' : !AVAILABLE['tampermonkey-chrome'] ? 'tampermonkey-chrome not downloaded' : false }, () => {
  let ctx;
  let tm;
  before(async () => {
    ctx = await launchWithManager('tampermonkey-chrome');
    tm = [...(await ctx.browser.extensions()).values()][0];
  });
  after(async () => {
    if (ctx) await ctx.close();
  });

  async function open(url) {
    const page = await ctx.browser.newPage();
    await serveFixtures(page);
    await page.goto(url, { waitUntil: 'load' });
    await sleep(800);
    return page;
  }

  /** Open Tampermonkey's popup for `page` and return its text entries. */
  async function popupFor(page) {
    await page.bringToFront();
    await page.triggerExtensionAction(tm);
    const target = await ctx.browser.waitForTarget((t) => /\/action\.html/.test(t.url()), { timeout: 8000 });
    const popup = await target.asPage();
    await popup.waitForFunction(() => document.querySelectorAll('span.clickable').length > 0, { timeout: 8000, polling: 100 });
    return popup;
  }

  async function menuEntries(page) {
    const popup = await popupFor(page);
    await sleep(300);
    const entries = await popup.$$eval('span.clickable', (els) => els.map((e) => e.textContent.trim()));
    await popup.close();
    return entries;
  }

  /** Press the menu entry labelled `label` (a real mouse click). */
  async function menu(page, label) {
    const popup = await popupFor(page);
    await popup.waitForFunction((l) => [...document.querySelectorAll('span.clickable')].some((e) => e.textContent.trim() === l), { timeout: 5000, polling: 100 }, label);
    for (const h of await popup.$$('span.clickable')) {
      if ((await h.evaluate((e) => e.textContent.trim())) === label) {
        await h.click();
        break;
      }
    }
    await sleep(800);
    await popup.close().catch(() => {});
  }

  const show = (page, html) =>
    page.evaluate((h) => {
      const box = window.__show(h);
      for (const b of box.querySelectorAll('[data-name]')) b.addEventListener('click', () => b.remove());
    }, html);
  const count = (page, name) => page.evaluate((n) => window.__log.filter((x) => x === n).length, name);

  test('lists every switch, with the current state', async () => {
    const page = await open('https://www.netflix.com/watch/80000001');
    const entries = await menuEntries(page);
    for (const want of [
      '✅ Saltum is on',
      '✅ Saltum on Netflix',
      '✅ Skip intro',
      '✅ Skip recap',
      '✅ Skip credits',
      '✅ Next episode, from the end card over the credits',
      '⬜ Answer "Are you still watching?" (Netflix only)',
      '✅ Show "Skipped intro" on screen',
      '⏱ Wait before pressing: none (change to 1 s)',
      '⬜ Log what Saltum does to the browser console',
    ]) {
      assert.ok(entries.includes(want), `${want} in ${entries.join(' | ')}`);
    }
    assert.ok(entries.some((e) => e.startsWith('📊 ')));
    // Tampermonkey shows each entry's explanation as a tooltip.
    const popup = await popupFor(page);
    const tips = await popup.$$eval('[title]', (els) => els.map((e) => e.getAttribute('title')));
    await popup.close();
    for (const want of ['appears over the end credits', 'when Netflix asks', 'Choices: none, 1 s, 2 s, 3 s, 5 s']) {
      assert.ok(tips.some((t) => t.includes(want)), `tooltip "${want}" in ${tips.join(' | ')}`);
    }
    await page.close();
  });

  test('a kind of button switched off from the menu is left alone, and back on', async () => {
    const page = await open('https://www.netflix.com/watch/80000001');
    await menu(page, '✅ Skip recap');
    await show(page, '<button data-uia="player-skip-recap" data-name="recap">Skip Recap</button>');
    await sleep(2500);
    assert.equal(await count(page, 'recap'), 0);
    await menu(page, '⬜ Skip recap');
    await page.waitForFunction(() => window.__log.includes('recap'), { timeout: 5000, polling: 50 });
    await page.close();
  });

  test('switching a site off from the menu, and the choice carrying to new tabs', async () => {
    const page = await open('https://www.netflix.com/watch/80000001');
    await menu(page, '✅ Saltum on Netflix');
    await show(page, '<button data-uia="player-skip-intro" data-name="intro">Skip Intro</button>');
    await sleep(2500);
    assert.equal(await count(page, 'intro'), 0, 'off on this tab');
    const other = await open('https://www.netflix.com/watch/80000002');
    await show(other, '<button data-uia="player-skip-intro" data-name="intro">Skip Intro</button>');
    await sleep(2500);
    assert.equal(await count(other, 'intro'), 0, 'off in a new tab too');
    // Other sites are unaffected.
    const prime = await open('https://www.primevideo.com/detail/0TESTTEST/');
    await show(prime, '<button class="atvwebplayersdk-skipelement-button" data-name="skip">Skip Intro</button>');
    await prime.waitForFunction(() => window.__log.includes('skip'), { timeout: 5000, polling: 50 });
    await prime.close();
    await menu(other, '⬜ Saltum on Netflix');
    await other.waitForFunction(() => window.__log.includes('intro'), { timeout: 5000, polling: 50 });
    await other.close();
    await page.close();
  });

  test('"Are you still watching?" can be switched on; the counter shows in the menu', async () => {
    const page = await open('https://www.netflix.com/watch/80000001');
    await menu(page, '⬜ Answer "Are you still watching?" (Netflix only)');
    await show(page, '<button data-uia="interrupt-autoplay-continue" data-name="continue">Continue Watching</button>');
    await page.waitForFunction(() => window.__log.includes('continue'), { timeout: 5000, polling: 50 });
    await menu(page, '✅ Answer "Are you still watching?" (Netflix only)');
    const entries = await menuEntries(page);
    const counter = entries.find((e) => e.startsWith('📊 '));
    assert.match(counter, /^📊 \d+ skips? so far/);
    assert.ok(!counter.startsWith('📊 0 '), counter);
    await page.close();
  });

  test('the wait before pressing, from the menu', async () => {
    const page = await open('https://www.netflix.com/watch/80000001');
    await menu(page, '⏱ Wait before pressing: none (change to 1 s)');
    const shownAt = Date.now();
    await show(page, '<button data-uia="player-skip-intro" data-name="intro">Skip Intro</button>');
    await page.waitForFunction(() => window.__log.includes('intro'), { timeout: 6000, polling: 50 });
    const took = Date.now() - shownAt;
    assert.ok(took >= 1000, `waited ${took} ms`);
    // Back to no wait: 1 s -> 2 s -> 3 s -> 5 s -> none.
    for (const [w, next] of [['1 s', '2 s'], ['2 s', '3 s'], ['3 s', '5 s'], ['5 s', 'none']]) {
      await menu(page, `⏱ Wait before pressing: ${w} (change to ${next})`);
    }
    assert.ok((await menuEntries(page)).includes('⏱ Wait before pressing: none (change to 1 s)'));
    await page.close();
  });
});
