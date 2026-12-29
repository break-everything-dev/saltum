/*
 * A stand-in for Crunchyroll's player, for the Saltum Captions tests. It
 * does what matters here in the same order: asks how to play the episode,
 * opens the manifest of the chosen video, then plays (a minute of silence).
 * Written for these tests; none of it is the site's code.
 *
 *   window.__choose(locale)  picks subtitles: 'en-US' (signs in the picture)
 *                            or 'none' (as for "English [CC]")
 *   window.__checks          whether the page's own requests still work
 */
import { ass, playAnswer, vtt } from '../../unit/captions-samples.mjs';

const SITE = 'https://www.crunchyroll.com';
const FILES = 'https://files.crunchyrollcdn.com';

/** 66 seconds of silence: 8-bit mono WAV at 8 kHz. */
function silence(seconds = 66, rate = 8000) {
  const size = seconds * rate;
  const wav = Buffer.alloc(44 + size, 128);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + size, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); // PCM
  wav.writeUInt16LE(1, 22); // mono
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate, 28);
  wav.writeUInt16LE(1, 32);
  wav.writeUInt16LE(8, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(size, 40);
  return wav;
}
const SILENCE = silence();

const PAGE = `<!doctype html>
<html><head><meta charset="utf-8"><title>A dub</title>
<style>body{margin:0;background:#000}#player{position:relative;width:960px;height:540px}
video{position:absolute;width:100%;height:100%;background:#234}#controls{position:absolute;bottom:0;width:100%}</style>
<script nonce="test" src="/player.js" async></script></head>
<body><div id="player"><video muted></video><div id="controls"></div></div></body></html>`;

const PLAYER = `
  window.__checks = {};
  (async () => {
    // The site first signs in and looks up the episode, which takes a while.
    await new Promise((r) => setTimeout(r, 500));
    const id = location.pathname.split('/')[2];
    const headers = new Headers({ authorization: 'Bearer not-a-real-one' });
    const answer = await fetch('/playback/v4/' + id + '/web/chrome/play?locale=en', { headers, signal: new AbortController().signal });
    const json = await answer.json();
    window.__checks.answer = answer instanceof Response && json.token === 'not-a-real-token' && json.hardSubs['en-US'].hlang === 'en-US';
    const plain = await window.fetch(new Request('/plain.txt'));
    window.__checks.request = (await plain.text()) === 'plain text';
    const stopped = new AbortController();
    stopped.abort();
    window.__checks.aborts = await fetch('/plain.txt', { signal: stopped.signal }).then(() => false, (e) => e instanceof DOMException && e.name === 'AbortError');
    const media = await (await fetch('/silence.wav')).blob();
    window.__choose = (locale) => new Promise((done, fail) => {
      const manifest = new XMLHttpRequest();
      manifest.open('GET', json.hardSubs[locale].url + '&playbackGuid=1');
      manifest.onload = () => {
        const v = document.querySelector('video');
        v.onloadedmetadata = () => done(v.duration);
        v.onerror = () => fail(new Error('media'));
        v.src = URL.createObjectURL(media);
      };
      manifest.send();
    });
    window.__ready = true;
  })();
`;

/** For serveFixtures(page, crunchyroll). */
export function crunchyroll(url) {
  const { origin, pathname } = new URL(url);
  const readable = { 'access-control-allow-origin': '*' };
  if (origin === FILES) {
    if (pathname === '/cc.vtt') return { headers: readable, contentType: 'text/vtt', body: vtt };
    if (pathname === '/signs.ass') return { headers: readable, contentType: 'text/plain', body: ass() };
    return null;
  }
  if (origin !== SITE) return null;
  if (pathname.startsWith('/watch/GDUB00001')) return { contentType: 'text/html; charset=utf-8', body: PAGE };
  // The same page, not letting extensions add scripts to it: managers then
  // run userscripts outside the page.
  if (pathname.startsWith('/watch/GDUB00002')) {
    return { contentType: 'text/html; charset=utf-8', headers: { 'content-security-policy': "script-src 'nonce-test'" }, body: PAGE };
  }
  if (pathname === '/player.js') return { contentType: 'text/javascript', body: PLAYER };
  if (/^\/playback\/v4\/[^/]+\/web\/chrome\/play$/.test(pathname)) {
    const body = JSON.stringify(playAnswer({ versions: [{ guid: 'GDUB00001' }, { guid: 'GDUB00002' }] }));
    return { contentType: 'application/json', body };
  }
  if (pathname.endsWith('.mpd')) return { contentType: 'application/dash+xml', body: '<MPD/>' };
  if (pathname === '/plain.txt') return { contentType: 'text/plain', body: 'plain text' };
  if (pathname === '/silence.wav') return { contentType: 'audio/wav', body: SILENCE };
  return null;
}
