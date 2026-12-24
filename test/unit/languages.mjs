/*
 * Labels for the ad safeguard tests, one row per language Saltum reads.
 *
 * For each language with an entry in SKIP_WORDS: its skip words, labels
 * meaning "skip ad", and labels meaning "watch credits". A test in
 * patterns.test.mjs fails when a language is added to SKIP_WORDS without a
 * row here.
 */
export const LANGUAGES = {
  English: { skip: ['skip'], ad: ['Skip Ad', 'Skip Ads in 5', 'Skip advertisement', 'Skip commercials'], watch: ['Watch Credits', 'See credits'] },
  French: { skip: ['passer', 'ignorer'], ad: ['Passer la publicité', 'Passer la pub', "Ignorer l'annonce"], watch: ['Regarder le générique', 'Voir le générique de fin'] },
  Italian: { skip: ['salta'], ad: ['Salta pubblicità', 'Salta annuncio'], watch: ['Guarda i titoli di coda'] },
  Spanish: { skip: ['saltar', 'omitir'], ad: ['Saltar anuncio', 'Omitir anuncios', 'Omitir publicidad'], watch: ['Ver créditos'] },
  Portuguese: { skip: ['salte', 'pular', 'avançar'], ad: ['Pular anúncio', 'Avançar anúncios', 'Pular propaganda'], watch: ['Assistir aos créditos', 'Ver créditos'] },
  German: { skip: ['überspringen'], ad: ['Anzeige überspringen', 'Werbung überspringen', 'Werbespot überspringen'], watch: ['Abspann ansehen', 'Abspann anschauen'] },
  Dutch: { skip: ['overslaan'], ad: ['Advertentie overslaan', 'Reclame overslaan'], watch: ['Aftiteling bekijken'] },
  Polish: { skip: ['pomiń'], ad: ['Pomiń reklamę', 'Pomiń reklamy'], watch: ['Obejrzyj napisy końcowe'] },
  Turkish: { skip: ['atla'], ad: ['Reklamı atla', 'REKLAMI ATLA'], watch: ['Jeneriği izle'] },
  Swedish: { skip: ['hoppa över'], ad: ['Hoppa över annons', 'Hoppa över reklam'], watch: ['Se eftertexterna', 'Visa eftertexter'] },
  Danish: { skip: ['spring over'], ad: ['Spring over annonce', 'Spring reklamen over'], watch: ['Se rulleteksterne'] },
  Norwegian: { skip: ['hopp over'], ad: ['Hopp over annonse', 'Hopp over reklame'], watch: ['Se rulleteksten'] },
  Finnish: { skip: ['ohita'], ad: ['Ohita mainos', 'Ohita mainokset'], watch: ['Katso lopputekstit'] },
  Czech: { skip: ['přeskočit'], ad: ['Přeskočit reklamu'], watch: ['Sledovat titulky'] },
  Slovak: { skip: ['preskočiť'], ad: ['Preskočiť reklamu'], watch: ['Pozrieť titulky'] },
  Russian: { skip: ['пропуст*'], ad: ['Пропустить рекламу', 'Пропустить объявление'], watch: ['Смотреть титры'] },
  Ukrainian: { skip: ['пропуст*'], ad: ['Пропустити рекламу', 'Пропустити оголошення'], watch: ['Дивитися титри'] },
  Arabic: { skip: ['تخطي', 'تخطى'], ad: ['تخطي الإعلان', 'تخطي الإعلانات', 'تخطى الاعلان'], watch: ['مشاهدة الشارة'] },
  Hindi: { skip: ['छोड़ें', 'स्किप'], ad: ['विज्ञापन छोड़ें', 'विज्ञापन स्किप करें'], watch: ['क्रेडिट देखें'] },
  Indonesian: { skip: ['lewati'], ad: ['Lewati iklan'], watch: ['Tonton kredit', 'Lihat kredit'] },
  Malay: { skip: ['langkau'], ad: ['Langkau iklan'], watch: ['Lihat kredit'] },
  Vietnamese: { skip: ['bỏ qua'], ad: ['Bỏ qua quảng cáo'], watch: ['Xem danh đề'] },
  Filipino: { skip: ['laktawan'], ad: ['Laktawan ang ad', 'Laktawan ang patalastas'], watch: ['Panoorin ang credits'] },
  Japanese: { skip: ['スキップ'], ad: ['広告をスキップ', 'CMをスキップ', 'CMスキップ'], watch: ['クレジットを見る', 'エンディングを視聴'] },
  Korean: { skip: ['건너뛰기'], ad: ['광고 건너뛰기'], watch: ['크레딧 보기'] },
  Chinese: { skip: ['跳过', '跳過'], ad: ['跳过广告', '跳過廣告'], watch: ['观看片尾', '觀看片尾'] },
  Thai: { skip: ['ข้าม'], ad: ['ข้ามโฆษณา'], watch: ['ดูเครดิต'] },
};

/** Languages covered by ad words only (listed in docs/SITES.md). */
export const AD_ONLY = {
  Basque: 'Saltatu iragarkia',
  Bengali: 'বিজ্ঞাপন এড়িয়ে যান',
  Bulgarian: 'Пропускане на рекламата',
  Catalan: "Omet l'anunci",
  Croatian: 'Preskoči oglas',
  Galician: 'Omitir o anuncio',
  Greek: 'Παράλειψη διαφήμισης',
  Hebrew: 'דלג על הפרסומת',
  Hungarian: 'Hirdetés kihagyása',
  Icelandic: 'Sleppa auglýsingu',
  Latvian: 'Izlaist reklāmu',
  Marathi: 'जाहिरात वगळा',
  Persian: 'رد کردن تبلیغ',
  Romanian: 'Omite reclama',
  Serbian: 'Прескочи рекламу',
  Slovenian: 'Preskoči oglas',
  Tamil: 'விளம்பரத்தைத் தவிர்',
  Telugu: 'ప్రకటనను దాటవేయి',
  Urdu: 'اشتہار چھوڑیں',
};
