import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadPure } from './helpers.mjs';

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
