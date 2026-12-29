/*
 * Saltum Captions: the caption and signs readers, keeping captions clear of
 * signs, and working out what the player shows. No page involved;
 * captions-script.test.mjs runs the whole script.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadPure } from './helpers.mjs';
import { ass, playAnswer } from './captions-samples.mjs';

const S = loadPure(['core/namespace.js', 'captions/vtt.js', 'captions/signs.js', 'captions/playback.js']);
const plain = (x) => JSON.parse(JSON.stringify(x)); // out of the VM's own realm
const words = (c) => c.lines.map((runs) => runs.map((r) => r.text).join('')).join(' / ');

// ---------- caption files ----------

test('vtt: times, several lines, italics, entities; headers, notes and styles are not captions', () => {
  const got = plain(
    S.vtt.parse(`\ufeffWEBVTT
X-TIMESTAMP-MAP=LOCAL:00:00:00.000,MPEGTS:0

STYLE
::cue { color: white }

NOTE written by hand

1
00:00:01.500 --> 00:00:03.000 align:middle line:84%
- You&#39;re late.
- <i>Am</i> I &amp; is it <c.yellow>bad</c>?

01:00:04.000 --> 01:00:05.250
<v Narrator><i>Much later,
elsewhere.</i>

00:00:09.000 --> 00:00:09.000
no time at all

00:00:10.000 --> 00:00:11.000

`)
  );
  assert.deepEqual(got.map((c) => [c.start, c.end, words(c)]), [
    [1.5, 3, "- You're late. / - Am I & is it bad?"],
    [3604, 3605.25, 'Much later, / elsewhere.'],
  ]);
  assert.deepEqual(got[0].lines[1].map((r) => [r.text, r.italic]), [['- ', false], ['Am', true], [' I & is it ', false], ['bad', false], ['?', false]]);
  assert.ok(got[1].lines.every((l) => l.every((r) => r.italic)), 'italics carry over to the next line');
});

test('vtt: Windows line ends, SRT commas, short times, and top of the picture', () => {
  const got = plain(
    S.vtt.parse('WEBVTT\r\n\r\n00:02.000 --> 00:03.000 line:10%\r\nup here\r\n\r\n2\r\n00:00:04,000 --> 00:00:05,000\r\n{\\an8}and here\r\n\r\n00:06.000 --> 00:07.000 line:-2\r\ndown here\r\n\r\n00:08.000 --> 00:09.000 line:1\r\nfirst row')
  );
  assert.deepEqual(got.map((c) => [words(c), c.top]), [['up here', true], ['and here', true], ['down here', false], ['first row', true]]);
});

test('vtt: rows that come as separate captions stay in order', () => {
  const got = S.vtt.parse('WEBVTT\n\n00:01.000 --> 00:02.000 line:90%\nsecond\n\n00:01.000 --> 00:02.000 line:84%\nfirst');
  assert.deepEqual(plain(got.map(words)), ['first', 'second']);
});

test('vtt: something else entirely gives no captions', () => {
  for (const junk of ['', '<html>Forbidden</html>', '{"error":"expired"}']) assert.equal(S.vtt.parse(junk).length, 0);
});

// ---------- where the signs are ----------

const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 0.02, `${msg}: ${a} is not about ${b}`);

test('signs: place from \\pos, from the style, and from \\an; drawings and comments ignored', () => {
  const [placed, bottom, top, ...rest] = plain(
    S.signs.parse(
      ass(`Dialogue: 0,0:00:01.00,0:00:02.00,Sign,,0,0,0,,{\\an5\\pos(960,540)\\fs100}BOOKS, NEW & OLD
Dialogue: 0,0:00:03.00,0:00:04.00,Default,,0,0,0,,Two rows\\Nof text
Dialogue: 0,0:00:05.00,0:00:06.00,Default,,0,0,0,,{\\an8}Up there
Dialogue: 0,0:00:07.00,0:00:08.00,Sign,,0,0,0,,{\\p1}m 0 0 l 100 0 100 100 0 100{\\p0}
Comment: 0,0:00:07.00,0:00:08.00,Default,,0,0,0,,a note
Dialogue: 0,0:00:09.00,0:00:10.00,Default,,0,0,0,,{\\fad(200,0)}`)
    )
  );
  assert.equal(rest.length, 0);
  assert.deepEqual([placed.start, placed.end, placed.placed], [1, 2, true]);
  near((placed.left + placed.right) / 2, 0.5, 'centred');
  near((placed.top + placed.bottom) / 2, 0.5, 'middle');
  near(placed.bottom - placed.top, (100 * 1.2) / 1080, 'one row high');
  near(bottom.bottom, 1 - 60 / 1080, 'bottom margin');
  near(bottom.bottom - bottom.top, (2 * 70 * 1.2) / 1080, 'two rows high');
  assert.equal(bottom.placed, false);
  near(top.top, 60 / 1080, 'top margin');
});

const caption = (start, end, text = 'Are you coming with us?', extra = {}) => ({ start, end, top: false, line: 100, lines: text.split('\n').map((t) => [{ text: t, italic: false }]), ...extra });
const sign = (start, end, top, bottom, left = 0.3, right = 0.7) => ({ start, end, top, bottom, left, right, placed: true });
const place = (c, signs) => plain(S.signs.place(c, signs, 0.052));

test('captions stay at the bottom unless a sign is in the way there and then', () => {
  const usual = { from: 'bottom', at: place(caption(1, 3), []).at };
  near(usual.at, 0.07, 'the usual place');
  assert.deepEqual(place(caption(1, 3), [sign(1, 3, 0.4, 0.6)]), usual, 'a sign in the middle');
  assert.deepEqual(place(caption(1, 3), [sign(5, 9, 0.8, 0.95)]), usual, 'a sign at another time');
  assert.deepEqual(place(caption(1, 3), [sign(1, 3, 0.8, 0.95, 0, 0.12)]), usual, 'a sign in the corner');
});

test('a sign at the bottom moves the caption just above it, for its whole time', () => {
  const p = place(caption(1, 5), [sign(4.5, 9, 0.8, 0.95)]);
  assert.equal(p.from, 'bottom');
  assert.ok(p.at > 0.2 && p.at < 0.23, `just above the sign: ${p.at}`);
  const two = place(caption(1, 5), [sign(1, 9, 0.8, 0.95), sign(1, 9, 0.7, 0.79)]);
  assert.ok(two.at > 0.3 && two.at < 0.33, `above both: ${two.at}`);
});

test('no room above a tall sign: the top of the picture; no room there either: stay put', () => {
  const tall = sign(1, 9, 0.3, 0.95);
  assert.deepEqual(place(caption(1, 5), [tall]), { from: 'top', at: 0.07 });
  assert.deepEqual(place(caption(1, 5), [tall, sign(1, 9, 0, 0.2)]), { from: 'bottom', at: 0.07 });
});

test('captions the file puts at the top stay at the top', () => {
  assert.deepEqual(place(caption(1, 3, 'x', { top: true }), []), { from: 'top', at: 0.07 });
});

test('subtitles that already have the spoken lines are recognised; signs and songs are not', () => {
  const lines = Array.from({ length: 60 }, (_, i) => caption(i * 5, i * 5 + 3));
  const subtitle = (i) => ({ ...sign(i * 5 + 0.2, i * 5 + 3.1, 0.86, 0.94), placed: false });
  assert.equal(S.signs.carryDialogue(lines.map((_, i) => subtitle(i)), lines), true);
  assert.equal(S.signs.carryDialogue([], lines), false);
  assert.equal(S.signs.carryDialogue(lines.map((_, i) => sign(i * 5, i * 5 + 3, 0.86, 0.94)), lines), false, 'placed signs');
  assert.equal(S.signs.carryDialogue(lines.slice(0, 20).map((_, i) => subtitle(i)), lines), false, 'a song');
});

// ---------- what the player shows ----------

const P = S.playback;
const BASE = 'https://www.crunchyroll.com/playback/v2/manifest/GDUB00001/static';

test('recognises the question about an episode in any version of the address', () => {
  assert.equal(P.playId('https://www.crunchyroll.com/playback/v3/GDUB00001/web/chrome/play'), 'GDUB00001');
  assert.equal(P.playId('/playback/v4/GDUB00001/web/firefox/play?locale=en', 'https://www.crunchyroll.com/watch/x'), 'GDUB00001');
  assert.equal(P.playId('https://www.crunchyroll.com/playback/v1/token/GDUB00001/abc'), null);
  assert.equal(P.playId('https://www.crunchyroll.com/content/v2/cms/objects/GDUB00001'), null);
  assert.equal(P.playId(undefined), null);
  assert.equal(P.watchId('/watch/GDUB00001/a-title'), 'GDUB00001');
  assert.equal(P.watchId('/es/watch/GDUB00001'), 'GDUB00001');
  assert.equal(P.watchId('/discover'), null);
});

test('"English" (signs in the picture) with [CC] available: both files', () => {
  const play = P.read('GDUB00001', playAnswer());
  const now = P.onScreen([play], [`${BASE}/majin/asset01/enus/cenc/dash/manifest.mpd?accountid=1`], 'GDUB00001');
  assert.equal(now.burned, 'en-US');
  assert.deepEqual(plain(P.choose(now.play, now.burned)), { captions: 'https://files.crunchyrollcdn.com/cc.vtt?t=1', signs: 'https://files.crunchyrollcdn.com/signs.ass?t=1' });
  assert.equal(play.start, 5.5);
});

test('"English [CC]" or none chosen (a clean video): nothing to add, the player does it', () => {
  const play = P.read('GDUB00001', playAnswer());
  const now = P.onScreen([play], [`${BASE}/majin/asset01/enus/cenc/dash/manifest.mpd`, `${BASE}/majin/asset01/clean/cenc/dash/manifest.mpd?x=2`], 'GDUB00001');
  assert.equal(now.burned, P.CLEAN);
  assert.deepEqual(plain(P.choose(play, P.CLEAN)), { reason: 'clean' });
});

test('an address that is not listed is read for its language or "clean"', () => {
  const play = P.read('GDUB00001', playAnswer({ hardSubs: {} }));
  assert.equal(P.burnedIn(play, `${BASE}/asset01/0/enUS/dash/manifest.mpd`), 'en-US');
  assert.equal(P.burnedIn(play, `${BASE}/asset01/1/clean/dash/manifest.mpd`), P.CLEAN);
  assert.equal(P.burnedIn(play, `${BASE}/asset01/9/xyz/dash/manifest.mpd`), null);
  assert.equal(P.burnedIn(play, 'https://www.crunchyroll.com/playback/v2/manifest/GOTHER/static/a/clean/manifest.mpd'), null, 'another episode');
});

test('one video listed for several choices tells nothing', () => {
  const url = `${BASE}/majin/asset01/enus/cenc/dash/manifest.mpd`;
  const play = P.read('GDUB00001', playAnswer({ hardSubs: { none: { url }, 'en-US': { url } } }));
  assert.equal(P.burnedIn(play, url), null);
});

test('Japanese audio, another language, or a dub without [CC]: nothing to add', () => {
  const reason = (changes, burned = 'en-US') => P.choose(P.read('G', playAnswer(changes)), burned).reason;
  assert.equal(reason({ audioLocale: 'ja-JP' }), 'not-dub');
  assert.equal(reason({}, 'es-419'), 'not-dub');
  assert.equal(reason({ captions: {} }), 'no-captions');
  assert.equal(reason({ captions: { none: { language: 'none' } } }), 'no-captions');
  assert.equal(reason({ captions: { 'de-DE': { url: 'https://x/de.vtt' } } }), 'no-captions');
});

test('works for any dub that has both, and for regional variants', () => {
  const german = P.read('G', playAnswer({ audioLocale: 'de-DE', captions: { 'de-DE': { url: 'https://x/de.vtt' } }, subtitles: {} }));
  assert.deepEqual(plain(P.choose(german, 'de-DE')), { captions: 'https://x/de.vtt' });
  const spanish = P.read('G', playAnswer({ audioLocale: 'es-419', captions: { 'es-ES': { url: 'https://x/es.vtt' } } }));
  assert.equal(P.choose(spanish, 'es-419').captions, 'https://x/es.vtt');
});

test('the page decides which episode counts, not what was loaded ahead', () => {
  const one = P.read('GDUB00001', playAnswer());
  const next = P.read('GDUB00002', playAnswer({ versions: [{ guid: 'GDUB00002' }] }));
  const manifests = [`${BASE}/majin/asset01/enus/cenc/dash/manifest.mpd`, 'https://www.crunchyroll.com/playback/v2/manifest/GDUB00002/static/majin/a/enus/cenc/dash/manifest.mpd'];
  assert.equal(P.onScreen([one, next], manifests, 'GDUB00001').play, one);
  assert.equal(P.onScreen([one, next], manifests, 'GDUB00002').play, next);
  assert.equal(P.onScreen([one], manifests, 'GSOMETHING'), null);
});

test('another audio version of the same episode, opened from the player', () => {
  const dub = P.read('GDUB00001', playAnswer());
  const original = P.read('GORIG0001', playAnswer({ audioLocale: 'ja-JP', hardSubs: { 'en-US': { url: 'https://www.crunchyroll.com/playback/v2/manifest/GORIG0001/static/majin/b/enus/cenc/dash/manifest.mpd' } } }));
  const seen = [`${BASE}/majin/asset01/enus/cenc/dash/manifest.mpd`, 'https://www.crunchyroll.com/playback/v2/manifest/GORIG0001/static/majin/b/enus/cenc/dash/manifest.mpd'];
  assert.equal(P.onScreen([dub, original], seen, 'GDUB00001').play, original);
  assert.equal(P.onScreen([dub, original], [...seen, seen[0]], 'GDUB00001').play, dub, 'and back');
});

test('answers that are not about playing, or are broken, are ignored', () => {
  for (const junk of [null, 'x', {}, { error: 'too many streams' }]) assert.equal(P.read('G', junk), null);
  const odd = P.read('G', { captions: { 'en-US': null, 'en-GB': { url: 'http://insecure/x.vtt' } }, hardSubs: null, versions: 'x', stitchedElements: [null, { type: 'main' }] });
  assert.deepEqual(plain([odd.captions, odd.videos, odd.start]), [[], [], 0]);
});
