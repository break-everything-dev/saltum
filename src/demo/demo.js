/* Saltum: demo player. Runs the real engine against pretend skip buttons. */
(async function () {
  'use strict';
  const S = globalThis.Saltum;
  const $ = (id) => document.getElementById(id);

  const DEMO_SITE = {
    id: 'demo',
    name: 'Demo',
    hosts: [],
    matches: [],
    generic: false,
    rules: [
      { css: '#overlay button[data-demo="skip"]', category: 'auto', fallback: 'intro' },
      { css: '#overlay button[data-demo="next"]', category: 'nextEpisode' },
      { css: '#overlay button[data-demo="continue"]', category: 'stillWatching' },
    ],
    never: ['#overlay [data-demo="never"]'],
  };

  // Each step shows some buttons; `expect` says which one Saltum should press
  // (by category) or null when it should press nothing.
  const STEPS = [
    { scene: 'Previously on…', progress: 4, buttons: [['Skip Recap', 'skip']], expect: 'recap', after: 12 },
    { scene: 'Opening titles', progress: 14, buttons: [['Skip Intro', 'skip']], expect: 'intro', after: 22 },
    { scene: 'A word from our sponsor', progress: 40, buttons: [['Skip Ad', 'skip']], expect: null, note: 'Saltum never touches ads' },
    { scene: 'End credits', progress: 92, buttons: [['Skip Credits', 'skip']], expect: 'credits', after: 97 },
    {
      scene: 'Up next: Episode 2',
      progress: 97,
      card: true,
      buttons: [['Watch Credits', 'never'], ['Next Episode', 'next']],
      expect: 'nextEpisode',
      after: 100,
    },
    {
      scene: 'Are you still watching?',
      progress: 100,
      buttons: [['Back to Browse', 'never'], ['Continue Watching', 'continue']],
      expect: 'stillWatching',
    },
  ];

  let settings = await S.settings.load();
  S.settings.onChange((s) => {
    settings = s;
  });

  const log = (cls, text) => {
    const first = $('log').querySelector('.muted');
    if (first) first.remove();
    $('log').append(Object.assign(document.createElement('li'), { className: cls, textContent: text }));
  };

  const engine = new S.Engine({
    doc: document,
    site: DEMO_SITE,
    getConfig: () => ({ enabled: settings.enabled, categories: settings.categories, delayMs: settings.delayMs }),
    onSkip: (info) => {
      if (settings.toast) S.toast.show(document, (S.settings.CATEGORY_INFO[info.category] || {}).toast || 'Skipped', { domApi: S.domApi });
    },
    domApi: S.domApi,
  });

  let running = false;

  function showStep(step) {
    $('scene').textContent = step.scene;
    $('progress').style.width = `${step.progress}%`;
    const overlay = $('overlay');
    const holder = step.card ? Object.assign(document.createElement('div'), { className: 'card' }) : overlay;
    const buttons = step.buttons.map(([label, kind]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.dataset.demo = kind;
      if (kind === 'never') b.className = 'ghost';
      holder.append(b);
      return b;
    });
    overlay.replaceChildren(...(step.card ? [holder] : buttons));
    return buttons;
  }

  function runStep(step) {
    return new Promise((resolve) => {
      const shownAt = performance.now();
      const buttons = showStep(step);
      const limit = 4500 + (settings.delayMs || 0);
      let done = false;
      const finish = (pressed) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        $('overlay').replaceChildren();
        if (pressed && step.after) $('progress').style.width = `${step.after}%`;
        resolve(pressed);
      };
      for (const b of buttons) {
        b.addEventListener('click', () => {
          const secs = ((performance.now() - shownAt) / 1000).toFixed(1);
          if (b.dataset.demo === 'never' || step.expect === null) log('bad', `Pressed “${b.textContent}”. That should not happen; please report it.`);
          else log('ok', `Pressed “${b.textContent}” after ${secs} s`);
          finish(b);
        });
      }
      const timer = setTimeout(() => {
        if (step.expect === null) log('ok', `Left “${step.buttons[0][0]}” alone. ${step.note || ''}`);
        else if (!settings.enabled) log('left', `Left “${step.buttons.at(-1)[0]}” alone: Saltum is switched off`);
        else if (!settings.categories[step.expect]) log('left', `Left “${step.buttons.at(-1)[0]}” alone: “${S.settings.CATEGORY_INFO[step.expect].label}” is off in settings`);
        else log('bad', `Nothing pressed “${step.buttons.at(-1)[0]}”. Is the demo tab in the background?`);
        finish(null);
      }, limit);
    });
  }

  $('play').addEventListener('click', async () => {
    if (running) return;
    running = true;
    $('play').disabled = true;
    $('log').replaceChildren();
    $('player').classList.add('playing');
    engine.start();
    for (const step of STEPS) {
      await runStep(step);
      await new Promise((r) => setTimeout(r, 700));
    }
    engine.stop();
    $('scene').textContent = 'The end';
    $('player').classList.remove('playing');
    $('play').disabled = false;
    $('play').textContent = 'Play again';
    running = false;
  });

  $('fullscreen').addEventListener('click', () => {
    const p = $('player');
    if (document.fullscreenElement) document.exitFullscreen();
    else if (p.requestFullscreen) p.requestFullscreen();
  });
})();
