/*
 * Minimal copies of each player's markup, served under the real hostnames
 * through request interception. Nothing here talks to the real sites.
 *
 * Every page gets HARNESS, which records presses in window.__log and lets
 * tests add markup with window.__show(html).
 */

export const HARNESS = `
<script>
  window.__log = [];
  window.__track = (root) => {
    for (const el of root.querySelectorAll('[data-name]')) {
      if (el.__tracked) continue;
      el.__tracked = true;
      el.addEventListener('click', () => window.__log.push(el.dataset.name));
    }
  };
  window.__show = (html, where) => {
    const box = document.createElement('div');
    box.innerHTML = html;
    (where || document.getElementById('controls') || document.body).append(box);
    window.__track(box);
    return box;
  };
  // A pretend video: the skip buttons move currentTime like real players do.
  window.__jump = (s) => { const v = document.querySelector('video'); if (v) v.currentTime = v.currentTime + s; };
</script>`;

const page = (title, body, head = '') => `<!doctype html>
<html><head><meta charset="utf-8"><title>${title}</title>${HARNESS}${head}
<style>body{margin:0;background:#000;color:#fff;font:16px sans-serif}
video{width:640px;height:360px;background:#111;display:block}
button,[role=button]{padding:10px 16px;margin:6px;font-size:16px}</style></head>
<body>${body}</body></html>`;

const videoArea = '<div id="player"><video></video><div id="controls"></div></div>';

// A real 6-second video (a plain colour, made with ffmpeg for these tests),
// for players whose behaviour depends on the video's position and length.
const CLIP = 'data:video/webm;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAAa5EU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHYTbuMU6uEElTDZ1OsggEeTbuMU6uEHFO7a1Osggaj7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsirXsYMPQkBNgI1MYXZmNjAuMTYuMTAwV0GNTGF2ZjYwLjE2LjEwMESJiEC3cAAAAAAAFlSua8GuAQAAAAAAADjXgQFzxYg69xrss1q+apyBACK1nIN1bmSIgQCGhVZfVlA5g4EBI+ODhAX14QDgibCBQLqBJJqBAhJUw2dAgHNzoGPAgGfImkWjh0VOQ09ERVJEh41MYXZmNjAuMTYuMTAwc3PaY8CLY8WIOvca7LNavmpnyKVFo4dFTkNPREVSRIeYTGF2YzYwLjMxLjEwMiBsaWJ2cHgtdnA5Z8ihRaOIRFVSQVRJT05Eh5MwMDowMDowNi4wMDAwMDAwMDAAH0O2dUQ754EAo6uBAACAgkmDQgAD8AI2ADgkHBhCAAAwYAAAHN///ccYAAI////8bAP/+lAAo5OBAGQAhgBAkpwASUAAAyAAAFRwo5OBAMgAhgBAkpwASsAAAyAAAFRwo5OBASwAhgBAkpwAScAAAyAAAFRwo5OBAZAAhgBAkpwASKAAAyAAAFRwo5OBAfQAhgBAkpwAR4AAAyAAAFRwo5OBAlgAhgBAkpwARuAAAyAAAFRwo5OBArwAhgBAkpwARkAAAyAAAFRwo5OBAyAAhgBAkpwARcAAAyAAAFRwo5OBA4QAhgBAkpwARUAAAyAAAFRwo5OBA+gAhgDAkpwAQSAAAyAAAFRwo5OBBEwAhgBAkpwAROAAAyAAAFRwo5OBBLAAhgBAkpwARGAAAyAAAFRwo5OBBRQAhgBAkpwARAAAAyAAAFRwo5OBBXgAhgBAkpwAQ6AAAyAAAFRwo5OBBdwAhgBAkpwAQ0AAAyAAAFRwo5OBBkAAhgBAkpwAQwAAAyAAAFRwo5OBBqQAhgBAkpwAQsAAAyAAAFRwo5OBBwgAhgBAkpwAQoAAAyAAAFRwo5OBB2wAhgBAkpwAQkAAAyAAAFRwo5KBB9AAhgDAkpwAQAAAAgAAVHCjk4EINACGAECSnABCAAADIAAAVHCjk4EImACGAECSnABB4AADIAAAVHCjk4EI/ACGAECSnABBwAADIAAAVHCjk4EJYACGAECSnABBgAADIAAAVHCjk4EJxACGAECSnABBYAADIAAAVHCjk4EKKACGAECSnABBIAADIAAAVHCjk4EKjACGAECSnABBAAADIAAAVHCjk4EK8ACGAECSnABA4AADIAAAVHCjk4ELVACGAECSnABA4AADIAAAVHCjkoELuACGAMCSnABAAAACAABUcKOTgQwcAIYAQJKcAEDAAAMgAABUcKOTgQyAAIYAQJKcAECgAAMgAABUcKOTgQzkAIYAQJKcAECgAAMgAABUcKOTgQ1IAIYAQJKcAECAAAMgAABUcKOTgQ2sAIYAQJKcAEBgAAMgAABUcKOTgQ4QAIYAQJKcAEBgAAMgAABUcKOTgQ50AIYAQJKcAEBAAAMgAABUcKOSgQ7YAIYAQJKcAEAAAAIAAFRwo5KBDzwAhgBAkpwAQAAAAgAAVHCjkoEPoACGAMCSnABAAAACAABUcKOSgRAEAIYAQJKcAEAAAAIAAFRwo5KBEGgAhgBAkpwAQAAAAgAAVHCjkoEQzACGAECSnABAAAACAABUcKOSgREwAIYAQJKcAEAAAAIAAFRwo5KBEZQAhgBAkpwAQAAAAgAAVHCjkoER+ACGAECSnABAAAACAABUcKOSgRJcAIYAQJKcAEAAAAIAAFRwo5KBEsAAhgBAkpwAQAAAAgAAVHCjkoETJACGAECSnABAAAACAABUcKOSgROIAIYAwJKcAEAAAAIAAFRwH0O2dUC454IT7KOSgQAAAIYAQJKcAEAAAAIAAFRwo5KBAGQAhgBAkpwAQAAAAgAAVHCjkoEAyACGAECSnABAAAACAABUcKOSgQEsAIYAQJKcAEAAAAIAAFRwo5KBAZAAhgBAkpwAQAAAAgAAVHCjkoEB9ACGAECSnABAAAACAABUcKOSgQJYAIYAQJKcAEAAAAIAAFRwo5KBArwAhgBAkpwAQAAAAgAAVHCjkoEDIACGAECSnABAAAACAABUcBxTu2uRu4+zgQC3iveBAfGCAaTwgQM=';

export const FIXTURES = {
  'https://www.netflix.com/watch/80000001': page('Netflix', videoArea),
  'https://www.netflix.com/watch/80000002': page('Netflix', videoArea),
  'https://www.primevideo.com/detail/0TESTTEST/': page('Prime Video', `<div class="webPlayerSDKContainer">${videoArea}</div>`),
  'https://www.disneyplus.com/play/test': page(
    'Disney+',
    `${videoArea}<skip-overlay></skip-overlay>`,
    `<script>
      window.__disneySkip = (label) => {
        const overlay = document.querySelector('skip-overlay');
        const sr = overlay.shadowRoot || overlay.attachShadow({ mode: 'open' });
        sr.innerHTML = '';
        const sb = document.createElement('skip-button');
        sr.append(sb);
        const inner = sb.attachShadow({ mode: 'open' });
        inner.innerHTML = '<button data-name="disney-skip">' + label + '</button>';
        window.__track(inner);
      };
    </script>`
  ),
  'https://play.hbomax.com/video/watch/test': page('HBO Max', videoArea),
  'https://www.crunchyroll.com/watch/GTEST/episode': page(
    'Crunchyroll',
    '<iframe id="vilos" src="https://static.crunchyroll.com/vilos-v2/web/vilos/player.html" width="700" height="420"></iframe>'
  ),
  'https://static.crunchyroll.com/vilos-v2/web/vilos/player.html': page('Vilos', videoArea),
  'https://tv.apple.com/us/episode/test': page(
    'Apple TV+',
    `<video></video><amp-video-player-internal></amp-video-player-internal>`,
    `<script>
      window.__appleSkip = () => {
        const host = document.querySelector('amp-video-player-internal');
        const sr = host.attachShadow({ mode: 'closed' });
        sr.innerHTML = '<div role="button" tabindex="0" data-name="apple-skip" style="display:inline-block;padding:10px">Skip Intro</div>';
        window.__track(sr);
      };
    </script>`
  ),
  'https://www.hulu.com/watch/test': page('Hulu', videoArea),
  // Crunchyroll's player when Skip Credits near the end leaves it frozen at
  // the very end. __credits(secondsLeft) shows Skip Credits; pressing it
  // jumps to `secondsLeft` before the end.
  'https://www.crunchyroll.com/watch/GSTUCK/episode-5': page(
    'Crunchyroll',
    `<div id="player"><video muted playsinline src="${CLIP}"></video><div id="controls">
       <button data-testid="next-episode-button" aria-label="Next Episode" data-name="cr-next"></button>
     </div></div>`,
    `<script>
      document.addEventListener('DOMContentLoaded', () => window.__track(document));
      window.__ready = () => { const v = document.querySelector('video'); return v.readyState >= 1 && isFinite(v.duration); };
      window.__credits = (secondsLeft) => {
        const v = document.querySelector('video');
        v.currentTime = 1;
        v.play().catch(() => {});
        const box = window.__show('<button aria-label="Skip Credits" data-name="cr-skip"><svg data-testid="skip-intro-icon" width="10" height="10"></svg> SKIP CREDITS</button>');
        const b = box.querySelector('button');
        b.addEventListener('click', () => {
          v.currentTime = Math.max(0, v.duration - secondsLeft);
          box.remove();
        });
      };
    </script>`
  ),
  'https://www.example.org/video': page('Not a supported site', videoArea),
};

/**
 * Serve FIXTURES; everything else gets an empty 404 (no real network).
 * `more(url)` can answer other addresses, with an object for respond().
 */
export async function serveFixtures(page, more = () => null) {
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    if (req.isInterceptResolutionHandled && req.isInterceptResolutionHandled()) return;
    const url = req.url().split('#')[0];
    const body = FIXTURES[url];
    if (body) req.respond({ status: 200, contentType: 'text/html; charset=utf-8', body });
    else if (more(url)) req.respond({ status: 200, ...more(url) });
    else if (/^(chrome-extension|moz-extension|data|about|blob):/.test(url)) req.continue();
    else req.respond({ status: 404, contentType: 'text/plain', body: 'not found' });
  });
}
