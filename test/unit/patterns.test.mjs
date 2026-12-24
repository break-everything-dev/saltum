import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadPure, ROOT } from './helpers.mjs';
import { AD_ONLY, LANGUAGES } from './languages.mjs';

const S = loadPure();
const { classify, isExcludedText, isExcludedAttr, normalizeText } = S.patterns;

test('English labels', () => {
  const cases = {
    'Skip Intro': 'intro',
    'SKIP INTRO': 'intro',
    'skip intro ›': 'intro',
    'Skip Opening': 'intro',
    'Skip OP': 'intro',
    'Skip Theme Song': 'intro',
    'Skip Recap': 'recap',
    'Skip recap & intro': 'recap',
    'Skip Summary': 'recap',
    'Skip Credits': 'credits',
    'Skip End Credits': 'credits',
    'Skip Ending': 'credits',
    'Skip Outro': 'credits',
    'Skip ED': 'credits',
    'Skip Preview': 'credits',
  };
  for (const [label, want] of Object.entries(cases)) assert.equal(classify(label), want, label);
});

test('other languages', () => {
  const cases = {
    'Intro überspringen': 'intro',
    'Vorspann überspringen': 'intro',
    'Abspann überspringen': 'credits',
    'Zusammenfassung überspringen': 'recap',
    "Passer l'intro": 'intro',
    'Passer le récap': 'recap',
    'Passer le générique de fin': 'credits',
    'Omitir introducción': 'intro',
    'Omitir resumen': 'recap',
    'Omitir créditos': 'credits',
    'Pular abertura': 'intro',
    'Pular resumo': 'recap',
    'Salta intro': 'intro',
    'Salta riassunto': 'recap',
    'Intro overslaan': 'intro',
    'Pomiń wstęp': 'intro',
    'Pomiń czołówkę': 'intro',
    'Jeneriği atla': 'intro',
    'Пропустить заставку': 'intro',
    'Пропустить титры': 'credits',
    'تخطي المقدمة': 'intro',
    'इंट्रो छोड़ें': 'intro',
    'イントロをスキップ': 'intro',
    'オープニングをスキップ': 'intro',
    'エンディングをスキップ': 'credits',
    '오프닝 건너뛰기': 'intro',
    '인트로 건너뛰기': 'intro',
    '跳过片头': 'intro',
    '跳過片頭': 'intro',
    '跳过片尾': 'credits',
    'Lewati intro': 'intro',
    'Salta riepilogo': 'recap',
    'Passer le récapitulatif': 'recap',
    'تخطي الملخص': 'recap',
    'JENERİĞİ ATLA': 'intro', // Turkish capitals
    'Girişi Atla': 'intro',
    'Pomiń streszczenie': 'recap',
    'SKIP İNTRO': 'intro',
  };
  for (const [label, want] of Object.entries(cases)) assert.equal(classify(label), want, label);
});

test('things that must not classify', () => {
  const nothing = [
    '',
    null,
    'Intro',
    'Skip',
    'Skipped intro', // our own toast
    'Skip Ad',
    'Skip Ads',
    'Skip advert',
    'Watch Credits',
    'Next Episode',
    'Next episode in 5',
    'Continue Watching',
    "Don't skip intro",
    'Do not skip intro',
    'Restart',
    'Start Over',
    'Back to Browse',
    'Skip intros automatically when available', // a settings label
    'Introduction to skipping', // no skip *word*
    'Skip to next episode',
    'Publicité · Passer',
    'Passer le générique', // used for openings and endings alike
  ];
  for (const label of nothing) assert.equal(classify(label), null, String(label));
});

test('exclusions on labels and attributes', () => {
  assert.equal(isExcludedText('Watch Credits'), true);
  assert.equal(isExcludedText('Skip Ad'), true);
  assert.equal(isExcludedText('Skip Intro'), false);
  assert.equal(isExcludedText('Next Episode'), false);
  assert.equal(isExcludedAttr('skipAdButton'), true);
  assert.equal(isExcludedAttr('ad-skip-button'), true);
  assert.equal(isExcludedAttr('watch-credits-seamless-button'), true);
  assert.equal(isExcludedAttr('atvwebplayersdk-skipelement-button fu4rd6c'), false);
  assert.equal(isExcludedAttr('x-ad-y'), false, 'lone "ad" tokens in hashed class names are fine');
  assert.equal(isExcludedAttr('player-skip-intro'), false);
  assert.equal(isExcludedAttr('SkipButton-Beam-Web-Ent__sc-1w6v5wq-0'), false);
});

test('normalizeText', () => {
  assert.equal(normalizeText('  Skip\u00a0INTRO  › '), 'skip intro');
  assert.equal(normalizeText("Passer l'intro"), 'passer l intro');
  assert.equal(normalizeText('skipAdButton'), 'skip ad button');
  // Devanagari combining marks survive.
  assert.equal(normalizeText('इंट्रो छोड़ें'), 'इंट्रो छोड़ें'.normalize('NFC'));
});

test('next-episode wording', () => {
  const { isEpisodeLabel, isPlayLabel, mentionsEpisode } = S.patterns;
  for (const yes of ['Next Episode', 'Next episode in 5', 'Épisode suivant', 'Nächste Folge', 'S2 E5', 'Play E12', 'Episode 4', '5. Bölüm', '次のエピソード', '第5話', '다음 화', '5화', '下一集', '第3集', 'ตอนที่ 3']) {
    assert.equal(isEpisodeLabel(yes), true, yes);
  }
  for (const no of ['Next up', 'Play', 'Close', 'More Episodes', 'Back to series', 'Watch Credits', 'Because you watched']) {
    assert.equal(isEpisodeLabel(no), false, no);
  }
  // Not episodes: film titles, first episodes (another show), recommendations,
  // and everyday words that merely contain an episode character.
  for (const no of [
    'The Long Voyage: Episode V',
    'Episode 1',
    'S1 E1',
    'Because you watched Some Show: S1 E3',
    'Recommended for you · Episode 4',
    '추천 영화', // "recommended movie" (화 inside 영화)
    '영화 재생', // "play movie"
    '話題の映画', // "trending movie" (話 inside 話題)
    '电影合集', // "movie collection" (集 inside 合集)
    'ดูตอนนี้', // "watch now" (ตอน inside ตอนนี้)
  ]) {
    assert.equal(mentionsEpisode(no), false, no);
  }
  assert.equal(isPlayLabel('Play'), true);
  assert.equal(isPlayLabel('Up Next'), true);
  assert.equal(isPlayLabel('Close'), false);
  assert.equal(isPlayLabel('Back'), false);
  assert.equal(mentionsEpisode('Next up: S1 E3 The Return'), true);
  assert.equal(mentionsEpisode('Because you watched: A Different Movie'), false);
});

// ---------- the ad safeguard, in every language Saltum reads ----------

test('every language in SKIP_WORDS has ad and watch-credits labels to test with', () => {
  const covered = new Set(Object.values(LANGUAGES).flatMap((l) => l.skip));
  for (const w of S.patterns.SKIP_WORDS) assert.ok(covered.has(w), `no row in LANGUAGES for "${w}"`);
  for (const w of covered) assert.ok(S.patterns.SKIP_WORDS.includes(w), `"${w}" is not in SKIP_WORDS`);
  for (const [name, l] of Object.entries(LANGUAGES)) assert.ok(l.ad.length && l.watch.length, name);
});

test('"skip ad" and "watch credits" are excluded in every language', () => {
  for (const [name, l] of Object.entries(LANGUAGES)) {
    for (const label of [...l.ad, ...l.watch]) {
      assert.equal(isExcludedText(label), true, `${name}: ${label}`);
      assert.equal(classify(label), null, `${name}: ${label}`);
    }
  }
});

test('ad labels in further languages are excluded too, and the docs list them all', () => {
  const docs = readFileSync(join(ROOT, 'docs/SITES.md'), 'utf8').replace(/\s+/g, ' ');
  for (const [name, label] of Object.entries(AD_ONLY)) {
    assert.equal(isExcludedText(label), true, `${name}: ${label}`);
  }
  for (const name of [...Object.keys(LANGUAGES), ...Object.keys(AD_ONLY)]) assert.ok(docs.includes(name), `${name} in docs/SITES.md`);
});

test('the longer lists do not catch real skip buttons', () => {
  for (const label of [
    'Skip Intro', 'Skip Credits', 'Skip Preview', 'Next Episode', 'Continue Watching', 'Passer le générique',
    'Abspann überspringen', 'Vorspann überspringen', 'Omitir créditos', 'Pular créditos', 'Aftiteling overslaan',
    'Pomiń napisy końcowe', 'Jeneriği atla', 'Hoppa över eftertexter', 'Ohita lopputekstit', 'Přeskočit titulky',
    'Пропустить титры', 'Пропустити титри', 'تخطي الشارة', 'क्रेडिट छोड़ें', 'Lewati kredit', 'Bỏ qua danh đề',
    'エンディングをスキップ', '크레딧 건너뛰기', '跳过片尾', 'ข้ามเครดิต', 'Ugrás', 'Salta intro',
  ]) {
    assert.equal(isExcludedText(label), false, label);
  }
});
