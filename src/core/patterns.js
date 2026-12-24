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
      'podsumowanie', 'streszczenie', 'özet', 'özeti', 'sammanfattning', 'resumé', 'yhteenveto',
      'shrnutí', 'краткое содержание', 'ранее', 'пересказ', 'ملخص', 'الملخص',
      'रीकैप', 'सारांश', 'rekap', 'ringkasan', 'tóm tắt',
      '前回', 'あらすじ', '요약', '지난 이야기', '回顾', '回顧', '前情提要', 'สรุป',
    ],
    intro: [
      'intro', 'introduction', 'opening', 'op', 'opening credits', 'title sequence', 'theme song',
      'introducción', 'introdução', 'introduzione', 'apertura', 'abertura', 'générique de début',
      'vorspann', 'einleitung', 'wstęp', 'czołówk*', 'jenerik', 'jeneriği', 'giriş', 'girişi', 'intron', 'introen',
      'úvod', 'заставк*', 'вступлени*', 'المقدمة', 'مقدمة', 'इंट्रो', 'परिचय', 'pembuka', 'giới thiệu',
      'イントロ', 'オープニング', 'op曲', '소개', '인트로', '오프닝', '片头', '片頭', 'อินโทร',
    ],
    credits: [
      'credits', 'credit', 'end credits', 'ending', 'outro', 'ed', 'preview', 'next episode preview',
      // Not 'générique' alone: French sites use it for openings too.
      'générique de fin', 'titoli di coda', 'crediti', 'créditos', 'abspann', 'nachspann',
      'aftiteling', 'napisy końcowe', 'eftertext*', 'rulletekst*', 'lopputekst*', 'titulky',
      'титр*', 'الشارة', 'क्रेडिट्स', 'क्रेडिट', 'kredit', 'danh đề',
      'エンディング', 'クレジット', '予告', '엔딩', '크레딧', '片尾', '演职员表', 'เครดิต',
    ],
  };

  // Words for advertising. Any label with one of these is left alone, by
  // every rule and matcher. Every language in SKIP_WORDS must be covered (a
  // unit test checks), and so should any language the streaming players are
  // likely to use: a site rule's `fallback` presses labels it can't read, so
  // this list is what keeps it off an ad's button.
  const AD_WORDS = [
    'ad', 'ads', 'advert*', 'sponsor*', 'commercial', 'commercials', 'promo', // English
    'publicité*', 'pub', 'pubs', 'annonce*', // French, Danish
    'pubblicità', 'annuncio', 'annunci', 'inserzion*', // Italian
    'publicidad*', 'anuncio*', 'comercial', 'comerciales', // Spanish, Galician
    'publicidade*', 'anúncio*', 'propaganda*', 'comerciais', // Portuguese
    'anunci', 'anuncis', 'publicitat', 'iragarki*', // Catalan, Basque
    'anzeige*', 'werbe*', 'werbung*', // German
    'advertentie*', 'reclame*', // Dutch
    'reklam*', 'reklám*', 'reklām*', 'hirdetés*', // Polish, Czech, Slovak, Turkish, Nordic, Baltic, Hungarian
    'oglas*', 'annons*', 'mainos', 'mainok*', 'auglýsing*', // Croatian, Slovenian, Swedish, Finnish, Icelandic
    'reclam*', 'publicitate*', 'anunț*', 'anunţ*', // Romanian
    'реклам*', 'объявлени*', 'оголошенн*', // Russian, Ukrainian, Bulgarian, Serbian
    'διαφημ*', 'διαφήμ*', // Greek
    'إعلان*', 'الإعلان*', 'اعلان*', 'الاعلان*', 'اشتہار*', 'تبلیغ*', 'آگهی*', // Arabic, Urdu, Persian
    'פרסומת', 'פרסומות', 'הפרסומת', 'הפרסומות', 'מודעה', 'המודעה', // Hebrew
    'विज्ञापन*', 'जाहिरात*', 'বিজ্ঞাপন*', 'விளம்பர*', 'ప్రకటన*', // Hindi, Marathi, Bengali, Tamil, Telugu
    'iklan*', 'quảng cáo', 'patalastas', 'anunsyo', // Indonesian, Malay, Vietnamese, Filipino
    '広告', 'cmを', 'cmス', 'コマーシャル', 'スポンサー', // Japanese
    '광고', '广告', '廣告', 'โฆษณา', // Korean, Chinese, Thai
  ];

  // "Watch" words. Next to a word for the credits or the opening, and without
  // a "skip" word, the button means the opposite of a skip button ("Abspann
  // ansehen", "Regarder le générique", "크레딧 보기") and is left alone.
  const WATCH_WORDS = [
    'watch', 'view', 'see', 'show', 'regarder', 'voir', 'afficher', 'guarda', 'guardare', 'vedi', 'mostra',
    'ver', 'mirar', 'mostrar', 'assistir', 'assista', 'ansehen', 'anschauen', 'anzeigen', 'zeigen',
    'bekijk', 'bekijken', 'kijken', 'oglądaj', 'obejrzyj', 'zobacz', 'pokaż', 'izle', 'göster',
    'se', 'visa', 'vis', 'titta', 'katso', 'näytä', 'sledovat', 'zobrazit', 'sledovať', 'pozerať', 'pozrieť', 'zobraziť',
    'смотреть', 'посмотреть', 'показать', 'дивитися', 'переглянути', 'показати',
    'مشاهدة', 'شاهد', 'عرض', 'देखें', 'tonton', 'lihat', 'papar', 'xem', 'panoorin',
    '見る', '視聴', '表示', '보기', '시청', '观看', '觀看', '查看', '看片尾', 'ดู', 'รับชม',
  ];

  // Anything matching these is never clicked, by any rule or matcher.
  const EXCLUDE = [
    'watch credits', 'watch the credits', 'watchcredits', 'keep watching credits',
    ...AD_WORDS,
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

  // What makes an end card's button "the next episode" rather than a
  // recommendation (used by rules marked episodeOnly):
  //  - a "next episode" phrase, or
  //  - an episode word next to a number other than 1 ("Episode 4", "S2 E5",
  //    "第5話", "5화", "ตอนที่ 5"). A bare "Episode V" is a film title, and
  //    episode 1 is more often the start of another show than a next episode,
  //    so neither counts (the site's own autoplay still handles those).
  const NEXT_EPISODE_PHRASES = [
    'next episode', 'next ep', 'épisode suivant', 'prochain épisode', 'episodio successivo',
    'prossimo episodio', 'siguiente episodio', 'próximo episodio', 'próximo episódio',
    'nächste folge', 'nächste episode', 'volgende aflevering', 'następny odcinek', 'sonraki bölüm',
    'следующая серия', 'следующий эпизод', 'الحلقة التالية', 'अगला एपिसोड', 'tập tiếp theo',
    '次のエピソード', '次の話', '다음 화', '다음 에피소드', '下一集', '下集', 'ตอนต่อไป',
  ];
  const EPISODE_NUMBERED = [
    // word then number: "episode 4", "folge 12"
    /(?:^| )(?:episode|ep|épisode|episodio|episódio|folge|aflevering|odcinek|серия|эпизод|حلقة|الحلقة|एपिसोड|tập|エピソード|에피소드) (\d{1,4})(?= |$)/u,
    // number then word: "5 bölüm", "4 серия"
    /(?:^| )(\d{1,4}) (?:bölüm|серия|folge)(?= |$)/u,
    // codes: "e5", "s2e5", "ep12"
    /(?:^| )(?:s\d{1,3} ?)?e(?:p)?(\d{1,4})(?= |$)/u,
  ];
  // Scripts without spaces: match on the text with spaces removed.
  const EPISODE_NUMBERED_COMPACT = [/第?(\d{1,4})(?:話|话|集|화|회)/u, /ตอนที่(\d{1,4})/u];
  // Cards that recommend rather than continue.
  const RECOMMENDATION_WORDS = [
    'because you watched', 'recommended', 'recommended for you', 'more like this', 'you may also like',
    'you might also like', 'similar titles', 'trending', 'top picks', 'customers also watched',
    'viewers also watched', 'recommandé', 'recommandés', 'empfohlen', 'empfehlungen', 'recomendado',
    'recomendados', 'consigliati', 'aanbevolen', 'polecane', 'önerilen', 'рекомендуем',
    'おすすめ', '추천', '推荐', '推薦', 'แนะนำ',
  ];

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
    ads: compileList(AD_WORDS),
    watch: compileList(WATCH_WORDS),
    titles: compileList(['générique']), // opening or end titles, French doesn't say which
    excludeAttr: compileList(EXCLUDE_ATTR),
    nextEpisode: compileList(NEXT_EPISODE_PHRASES),
    recommend: compileList(RECOMMENDATION_WORDS),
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

  /**
   * Does the text point at the next episode: a "next episode" phrase, or an
   * episode number other than 1, and no recommendation wording?
   */
  function mentionsEpisode(text) {
    const n = normalizeText(text);
    if (!n || anyMatch(COMPILED.recommend, n)) return false;
    if (anyMatch(COMPILED.nextEpisode, n)) return true;
    const numbers = [];
    for (const re of EPISODE_NUMBERED) {
      const m = re.exec(n);
      if (m) numbers.push(Number(m[1]));
    }
    const compact = n.replace(/ /g, '');
    for (const re of EPISODE_NUMBERED_COMPACT) {
      const m = re.exec(compact);
      if (m) numbers.push(Number(m[1]));
    }
    return numbers.some((x) => x > 1);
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

  /** "Watch credits" (or the intro) in any supported language. */
  function isWatchInstead(normalized) {
    if (!anyMatch(COMPILED.watch, normalized) || anyMatch(COMPILED.skip, normalized)) return false;
    return [COMPILED.credits, COMPILED.intro, COMPILED.titles].some((list) => anyMatch(list, normalized));
  }

  /** True when any of the given labels (text, aria-label, title) is excluded. */
  function isExcludedText(...parts) {
    return parts.some((p) => {
      if (!p) return false;
      const n = normalizeText(p);
      return anyMatch(COMPILED.exclude, n) || isWatchInstead(n);
    });
  }

  /** True when any of the given texts mentions advertising. */
  function isAdText(...parts) {
    return parts.some((p) => p && anyMatch(COMPILED.ads, normalizeText(p)));
  }

  /** True when any of the given attribute values (class, id, test ids) is excluded. */
  function isExcludedAttr(...parts) {
    return parts.some((p) => p && anyMatch(COMPILED.excludeAttr, normalizeText(p)));
  }

  S.patterns = {
    SKIP_WORDS,
    CATEGORY_WORDS,
    AD_WORDS,
    WATCH_WORDS,
    EXCLUDE,
    EXCLUDE_ATTR,
    normalizeText,
    classify,
    isEpisodeLabel,
    mentionsEpisode,
    isPlayLabel,
    isExcludedText,
    isExcludedAttr,
    isAdText,
  };
})(globalThis);
