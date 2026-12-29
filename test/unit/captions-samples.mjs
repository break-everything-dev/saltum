/*
 * Made-up data in the shape Crunchyroll's player gets it, for the Saltum
 * Captions tests. The texts are ours, the ids and addresses invented.
 */
const MANIFEST = 'https://www.crunchyroll.com/playback/v2/manifest/GDUB00001/static/majin/asset01';

/** The answer about an English dub with signs and [CC], and a 5.5 s opener. */
export function playAnswer(changes = {}) {
  return {
    assetId: 'asset01',
    audioLocale: 'en-US',
    burnedInLocale: '',
    url: `${MANIFEST}/clean/cenc/dash/manifest.mpd?accountid=1`,
    hardSubs: {
      none: { hlang: 'none', url: `${MANIFEST}/clean/cenc/dash/manifest.mpd?accountid=1` },
      'en-US': { hlang: 'en-US', url: `${MANIFEST}/enus/cenc/dash/manifest.mpd?accountid=1` },
    },
    subtitles: { 'en-US': { format: 'ass', language: 'en-US', url: 'https://files.crunchyrollcdn.com/signs.ass?t=1' } },
    captions: { 'en-US': { format: 'vtt', language: 'en-US', url: 'https://files.crunchyrollcdn.com/cc.vtt?t=1' } },
    stitchedElements: [
      { id: 'a', type: 'logo', start: 0, end: 5.5 },
      { id: 'b', type: 'main', start: 5.5, end: 65.5 },
    ],
    versions: [
      { guid: 'GORIG0001', audio_locale: 'ja-JP', original: true },
      { guid: 'GDUB00001', audio_locale: 'en-US', original: false },
    ],
    token: 'not-a-real-token',
    ...changes,
  };
}

/** Three captions between 2 and 30 s, and one at the end of the minute. */
export const vtt = `WEBVTT

00:00:02.000 --> 00:00:10.000 line:84%
Turn left at the bookshop.

00:00:12.000 --> 00:00:20.000 line:84%
[door creaks]
<i>I know this place.</i>

00:00:22.000 --> 00:00:30.000 line:84%
We should go back.

00:00:55.000 --> 00:00:58.000 line:84%
The end.
`;

/** A signs file with these event lines (or one sign over the second caption). */
export const ass = (
  events = 'Dialogue: 0,0:00:11.00,0:00:21.00,Sign,,0,0,0,,{\\an2\\pos(960,1010)\\fs90}Station Bookshop'
) => `[Script Info]
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, Alignment, MarginL, MarginR, MarginV
Style: Default,Sans,70,&H00FFFFFF,2,60,60,60
Style: Sign,Sans,60,&H00FFFFFF,5,0,0,0

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${events}
`;
