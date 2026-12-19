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
  'https://www.example.org/video': page('Not a supported site', videoArea),
};

/** Serve FIXTURES; everything else gets an empty 404 (no real network). */
export async function serveFixtures(page) {
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    if (req.isInterceptResolutionHandled && req.isInterceptResolutionHandled()) return;
    const url = req.url().split('#')[0];
    const body = FIXTURES[url];
    if (body) req.respond({ status: 200, contentType: 'text/html; charset=utf-8', body });
    else if (/^(chrome-extension|moz-extension|data|about|blob):/.test(url)) req.continue();
    else req.respond({ status: 404, contentType: 'text/plain', body: 'not found' });
  });
}
