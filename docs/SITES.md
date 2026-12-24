# Sites: how Saltum finds buttons, and how to fix a site

## How a button is found

For the site you're on, Saltum first tries that site's **rules** in
`src/core/sites.js`: CSS selectors for the player's skip buttons, using
the most stable attributes the site has (`data-uia` on Netflix,
`data-testid` on HBO Max and Crunchyroll, and so on). A rule either names
its category (`intro`, `recap`, `credits`, `nextEpisode`, `stillWatching`)
or says `auto`, meaning "read the button's label to decide", with a fallback
for labels in a language Saltum doesn't know (see
[Ads and Watch credits](#ads-and-watch-credits) for its limits).

When the page has a video, the **text matcher** also looks at buttons and
button-like elements (never plain links). A short label with a *skip* word
and an *intro / recap / credits* word, in any supported language
(`src/core/patterns.js`), is a match. The text matcher can never press
*next episode* or *still watching*: those words also appear on controls
that are always on screen.

Before pressing, Saltum checks that the button is visible, enabled and on
screen, isn't a setting (switch, checkbox, menu item), isn't on the site's
`never` list, and doesn't look like an ad, *Watch credits*, *Close*, *Back*
or *Restart*. It also remembers what it pressed in each episode (see
`docs/dev/DESIGN.md`).

### Ads and Watch credits

Saltum never presses an ad's button. It recognises one by the words on it,
so the protection is as wide as the word list (`AD_WORDS` in
`src/core/patterns.js`):

* **Every language Saltum can read skip buttons in:** English, French,
  Italian, Spanish, Portuguese, German, Dutch, Polish, Turkish, Swedish,
  Danish, Norwegian, Finnish, Czech, Slovak, Russian, Ukrainian, Arabic,
  Hindi, Indonesian, Malay, Vietnamese, Filipino, Japanese, Korean, Chinese
  and Thai. In these, buttons that mean *Watch credits* or *Watch intro*
  are recognised and left alone as well.
* **Ad words only:** Basque, Bengali, Bulgarian, Catalan, Croatian, Galician,
  Greek, Hebrew, Hungarian, Icelandic, Latvian, Marathi, Persian, Romanian,
  Serbian, Slovenian, Tamil, Telugu and Urdu.

Everywhere, a button Saltum can't read is left alone, with one exception:
on the tuned sites, a button matched by one of the player's own *skip*
selectors (an `auto` rule) is taken for Skip Intro when its label is in a
language Saltum doesn't know. An ad label outside the languages above, on
one of those elements, would not be recognised. If you see that happen,
please report it.

## Reporting a site that broke

1. Click your userscript manager's icon and, under Saltum, switch on
   **Log what Saltum does to the browser console**.
2. Play the show to the point where the button appears.
3. Open the browser console (F12 → Console) and copy the lines starting
   with `[Saltum]`.
4. Right-click the skip button → **Inspect**, and copy the button's
   element (right-click it in the inspector → Copy → Outer HTML).
5. [Open an issue](https://github.com/break-everything-dev/saltum/issues/new?template=site-broken.yml)
   with the site, the button's label, and the two things above.

Please remove anything personal before posting: profile names, e-mail
addresses, and the address of your own server if it's a self-hosted site.

## Fixing or adding a site

1. Find the button in the inspector. Prefer attributes that describe what
   it is (`data-uia="player-skip-intro"`, `data-testid="…skip…"`) over
   generated class names (`css-1x2y3z`). If the button is inside a web
   component, write `host-element >>> inner-selector` to step into its
   shadow root. If that shadow root is *closed* (`element.shadowRoot` is
   null in the console), set `openShadowRoots: true` on the site.
2. Add or edit the site in `src/core/sites.js`:

   ```js
   {
     id: 'example',            // never rename: settings use it
     name: 'Example+',
     hosts: ['example.com'],   // runtime detection
     matches: ['*://*.example.com/*'],   // the userscript's @match lines
     rules: [
       { css: 'button[data-testid="skip-intro"]', category: 'intro' },
       { css: '.skip-button', category: 'auto', fallback: 'intro' },
       { css: '.end-card button.next', category: 'nextEpisode', episodeOnly: true },
     ],
     never: ['.end-card button.watch-credits'],
   }
   ```

   If the player freezes at the very end after its own Skip Credits (as
   Crunchyroll's can), add `stuckAtEnd: { next: '<its next-episode control>' }`;
   see "Stuck at the end" in `docs/dev/DESIGN.md` for the conditions.
   Only give `nextEpisode` to buttons that exist **only** on the end card,
   never to the player's permanent next-episode control (add that one to
   `never` instead). Mark it `episodeOnly` unless the selector itself can
   only ever mean "next episode" (Netflix's `next-episode-seamless-button`):
   then a card recommending a different title is never pressed.
3. Add a fixture: a minimal hand-written copy of the player's markup in
   `test/e2e/fixtures/sites.mjs`, plus a test in
   `test/e2e/managers.test.mjs`, and unit tests in
   `test/unit/engine.test.mjs` for anything unusual.
4. A new site adds an `@match` line; mention it in the pull request.
5. `npm run test:unit && npm run lint && npm run test:e2e`.

New languages for the text matcher go in `src/core/patterns.js`, with a
test case in `test/unit/patterns.test.mjs`. Use the exact label the site
shows.
