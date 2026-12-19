/*
 * Saltum: text classification for skip buttons, in several languages.
 *
 * classify(text) returns "intro", "recap", "credits" or null. A label
 * matches when it contains a "skip" word AND a word for exactly one of the
 * categories, in any order ("Skip Intro", "Intro überspringen",
 * "イントロをスキップ"). The generic matcher only uses these three
 * categories; "next episode" and "still watching" need site rules.
 *
 * Terms:
 *   - single words match whole tokens; a trailing "*" matches a token prefix
 *     ("заставк*" matches "заставку");
 *   - multi-word terms match whole-token sequences;
 *   - terms in scripts written without spaces (Japanese, Chinese, Korean,
 *     Thai) match as substrings.
 */
(function (root) {
  'use strict';
  const S = root.Saltum;

  const SKIP_WORDS = [
    'skip', // English
    'passer', 'ignorer', // French
    'salta', 'saltar', 'salte', // Italian, Spanish, Portuguese
    'omitir', // Spanish
    'pular', 'avançar', // Portuguese
    'überspringen', // German
    'overslaan', // Dutch
    'pomiń', // Polish
    'atla', // Turkish
    'hoppa över', 'spring over', 'hopp over', 'ohita', // Nordic
    'přeskočit', 'preskočiť', // Czech, Slovak
    'пропуст*', // Russian, Ukrainian (пропустить, пропустити)
    'تخطي', 'تخطى', // Arabic
    'छोड़ें', 'स्किप', // Hindi
    'lewati', 'langkau', // Indonesian, Malay
    'bỏ qua', // Vietnamese
    'laktawan', // Filipino
    'スキップ', // Japanese
    '건너뛰기', // Korean
    '跳过', '跳過', // Chinese
    'ข้าม', // Thai
  ];

  const CATEGORY_WORDS = {
    recap: [
      'recap', 'previously', 'previously on', 'summary',
      'récap', 'récapitulatif', 'résumé', 'riassunto', 'riepilogo', 'resumen', 'resumo', 'recapitulação',
      'zusammenfassung', 'rückblick', 'samenvatting', 'terugblik',
      'podsumowanie', 'özet', 'özeti', 'sammanfattning', 'resumé', 'yhteenveto',
      'shrnutí', 'краткое содержание', 'ранее', 'пересказ', 'ملخص', 'الملخص',
      'रीकैप', 'सारांश', 'rekap', 'ringkasan', 'tóm tắt',
      '前回', 'あらすじ', '요약', '지난 이야기', '回顾', '回顧', '前情提要', 'สรุป',
    ],
    intro: [
      'intro', 'introduction', 'opening', 'op', 'opening credits', 'title sequence', 'theme song',
      'introducción', 'introdução', 'introduzione', 'apertura', 'abertura', 'générique de début',
      'vorspann', 'einleitung', 'wstęp', 'czołówk*', 'jenerik', 'jeneriği', 'intron', 'introen',
      'úvod', 'заставк*', 'вступлени*', 'المقدمة', 'مقدمة', 'इंट्रो', 'परिचय', 'pembuka', 'giới thiệu',
      'イントロ', 'オープニング', 'op曲', '소개', '인트로', '오프닝', '片头', '片頭', 'อินโทร',
    ],
    credits: [
      'credits', 'credit', 'end credits', 'ending', 'outro', 'ed', 'preview', 'next episode preview',
      // Not 'générique' alone: French sites use it for openings too.
      'générique de fin', 'titoli di coda', 'crediti', 'créditos', 'abspann', 'nachspann',
      'aftiteling', 'napisy końcowe', 'eftertexter', 'rulletekster', 'lopputekstit', 'titulky',
      'титры', 'الشارة', 'क्रेडिट्स', 'क्रेडिट', 'kredit', 'danh đề',
      'エンディング', 'クレジット', '予告', '엔딩', '크레딧', '片尾', '演职员表', 'เครดิต',
    ],
  };

  // Anything matching these is never clicked, by any rule or matcher.
  const EXCLUDE = [
    'watch credits', 'watch the credits', 'watchcredits', 'keep watching credits',
    'ad', 'ads', 'advert*', 'anzeige', 'werbung', 'publicité', 'publicidad', 'pubblicità',
    'sponsor*', 'commercial', 'promo',
    'restart', 'start over', 'from the beginning', 'from beginning', 'rewatch', 'replay', 'rewind',
    'go back', 'back', 'back to browse', 'back to browsing', 'back to series',
    'close', 'dismiss', 'cancel', 'hide', 'not now', 'no thanks', 'episodes', 'more episodes', 'all episodes',
    'don t skip', 'dont skip', 'do not skip', 'no skip', 'watch intro', 'play intro',
  ];

  // Class names, ids and test ids are noisier ("x-ad-y" hashes), so only
  // unambiguous phrases count there.
  const EXCLUDE_ATTR = [
    'watch credits', 'watchcredits', 'advert*', 'sponsor*',
    'skip ad', 'skip ads', 'ad skip', 'ads skip', 'ad button', 'ad overlay', 'ad container', 'ad countdown',
    'restart', 'start over', 'rewatch', 'replay',
  ];

  // Words that show an end-card button leads to the next *episode* (not a
  // recommendation for something else). Used by rules marked episodeOnly.
  const EPISODE_WORDS = [
    'episode', 'next episode', 'next ep', 'épisode', 'episodio', 'episódio', 'folge', 'aflevering', 'odcinek',
    'bölüm', 'серия', 'эпизод', 'حلقة', 'الحلقة', 'एपिसोड', 'tập',
    'エピソード', '話', '에피소드', '화', '集', 'ตอน',
  ];
  const EPISODE_CODE = /^(s\d{1,3})?(e|ep)\d{1,4}$/; // "E5", "S2E5", "ep12"

  // Labels of an end card's main button when the episode is named elsewhere
  // on the card ("Play", "Next", "Up next").
  const PLAY_WORDS = [
    'play', 'next', 'up next', 'play next', 'watch now', 'start',
    'reproducir', 'siguiente', 'lecture', 'suivant', 'abspielen', 'nächste', 'weiter',
    'riproduci', 'successivo', 'reproduzir', 'próximo', 'afspelen', 'volgende',
    'odtwórz', 'następny', 'oynat', 'sonraki', 'смотреть', 'следующ*', 'далее',
    'تشغيل', 'التالي', 'चलाएं', 'अगला', '再生', '次へ', '재생', '다음', '播放', '下一',
  ];

  const NO_SPACE_SCRIPT = /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\uac00-\ud7af\u0e00-\u0e7f]/;

  /** Lower-case, Unicode-normalised, punctuation-free, single-spaced text. */
  function normalizeText(text) {
    return String(text == null ? '' : text)
      .normalize('NFC')
      .replace(/([a-z])([A-Z])/g, '$1 $2') // camelCase attribute values
      // Not toLocaleLowerCase(): in a Turkish locale "SKIP INTRO" would
      // become "skıp ıntro". Fold Turkish dotted/dotless i instead.
      .toLowerCase()
      .replace(/i\u0307/g, 'i')
      .replace(/ı/g, 'i')
      .replace(/[\u2019'`´]/g, ' ')
      .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
      .trim();
  }

  function compileTerm(term) {
    const t = normalizeText(term.replace(/\*$/, '')) + (term.endsWith('*') ? '*' : '');
    if (NO_SPACE_SCRIPT.test(t)) return { kind: 'sub', value: t.replace(/\*$/, '').replace(/ /g, '') };
    const prefix = t.endsWith('*');
    const words = t.replace(/\*$/, '').split(' ');
    return { kind: 'words', words, prefix };
  }

  function compileList(list) {
    return list.map(compileTerm);
  }

  const COMPILED = {
    skip: compileList(SKIP_WORDS),
    exclude: compileList(EXCLUDE),
    excludeAttr: compileList(EXCLUDE_ATTR),
    episode: compileList(EPISODE_WORDS),
    play: compileList(PLAY_WORDS),
    recap: compileList(CATEGORY_WORDS.recap),
    intro: compileList(CATEGORY_WORDS.intro),
    credits: compileList(CATEGORY_WORDS.credits),
  };

  function termMatches(term, tokens, joined, compact) {
    if (term.kind === 'sub') return compact.includes(term.value);
    const n = term.words.length;
    for (let i = 0; i + n <= tokens.length; i++) {
      let ok = true;
      for (let j = 0; j < n; j++) {
        const last = j === n - 1;
        const tok = tokens[i + j];
        if (last && term.prefix ? !tok.startsWith(term.words[j]) : tok !== term.words[j]) {
          ok = false;
          break;
        }
      }
      if (ok) return true;
    }
    return false;
  }

  function anyMatch(compiled, normalized) {
    if (!normalized) return false;
    const tokens = normalized.split(' ');
    const compact = normalized.replace(/ /g, '');
    return compiled.some((term) => termMatches(term, tokens, normalized, compact));
  }

  /** Category for a button label, or null. Order matters: recap, intro, credits. */
  function classify(text) {
    const n = normalizeText(text);
    if (!n || !anyMatch(COMPILED.skip, n)) return null;
    if (anyMatch(COMPILED.exclude, n)) return null;
    const hits = ['recap', 'intro', 'credits'].filter((c) => anyMatch(COMPILED[c], n));
    return hits.length ? hits[0] : null;
  }

  /** Does the text mention an episode ("Episode 4", "S2 E5", "次のエピソード")? */
  function mentionsEpisode(text) {
    const n = normalizeText(text);
    if (!n) return false;
    return anyMatch(COMPILED.episode, n) || n.split(' ').some((t) => EPISODE_CODE.test(t));
  }

  /** Is this a short "Play" / "Next" style label? */
  function isPlayLabel(text) {
    const n = normalizeText(text);
    return !!n && n.length <= 30 && anyMatch(COMPILED.play, n) && !anyMatch(COMPILED.exclude, n);
  }

  /** Does an end-card button's own label say it plays the next episode? */
  function isEpisodeLabel(text) {
    return mentionsEpisode(text) && !anyMatch(COMPILED.exclude, normalizeText(text));
  }

  /** True when any of the given labels (text, aria-label, title) is excluded. */
  function isExcludedText(...parts) {
    return parts.some((p) => p && anyMatch(COMPILED.exclude, normalizeText(p)));
  }

  /** True when any of the given attribute values (class, id, test ids) is excluded. */
  function isExcludedAttr(...parts) {
    return parts.some((p) => p && anyMatch(COMPILED.excludeAttr, normalizeText(p)));
  }

  S.patterns = {
    SKIP_WORDS,
    CATEGORY_WORDS,
    EXCLUDE,
    EXCLUDE_ATTR,
    normalizeText,
    classify,
    isEpisodeLabel,
    mentionsEpisode,
    isPlayLabel,
    isExcludedText,
    isExcludedAttr,
  };
})(globalThis);
