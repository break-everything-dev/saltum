#!/usr/bin/env node
/*
 * Build Saltum for Chromium and Firefox.
 *
 *   node scripts/build.mjs            -> dist/chrome, dist/firefox, dist/saltum.user.js
 *   node scripts/build.mjs --zip      -> also dist/saltum-<version>-<target>.zip
 *
 * The two extension builds share every file; only manifest.json differs.
 * The userscript bundles the same shared files and engine with its own
 * entry point (src/userscript/main.js).
 */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'src');
const DIST = join(ROOT, 'dist');
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));

// Keep in sync with CONTENT_JS in src/background/background.js (tested).
export const CONTENT_JS = [
  'common/api.js',
  'common/settings.js',
  'common/sites.js',
  'common/patterns.js',
  'content/engine.js',
  'content/toast.js',
  'content/main.js',
];
const BACKGROUND_COMMON = ['common/api.js', 'common/settings.js', 'common/sites.js'];

// Bundled, in this order, into dist/saltum.user.js.
export const USERSCRIPT_JS = [
  'common/api.js',
  'common/settings.js',
  'common/sites.js',
  'common/patterns.js',
  'content/engine.js',
  'content/toast.js',
  'userscript/main.js',
];
const REPO = 'https://github.com/break-everything-dev/saltum';

/** Load the site table from the source so the manifest can't drift from it. */
export function loadSites() {
  const ctx = vm.createContext({});
  for (const f of ['common/api.js', 'common/sites.js']) {
    vm.runInContext(readFileSync(join(SRC, f), 'utf8'), ctx, { filename: f });
  }
  return ctx.Saltum.sites;
}

export function manifestFor(target) {
  const sites = loadSites();
  const matches = [...sites.allMatches()];
  const icons = { 16: 'icons/icon-16.png', 32: 'icons/icon-32.png', 48: 'icons/icon-48.png', 128: 'icons/icon-128.png' };
  const m = {
    manifest_version: 3,
    name: 'Saltum',
    short_name: 'Saltum',
    version: pkg.version,
    description:
      'Hands-free Skip Intro, Skip Recap and Skip Credits on streaming sites.',
    homepage_url: REPO,
    icons,
    action: { default_title: 'Saltum', default_popup: 'popup/popup.html', default_icon: icons },
    options_ui: { page: 'options/options.html', open_in_tab: true },
    permissions: ['storage', 'scripting', 'activeTab'],
    host_permissions: matches,
    optional_host_permissions: ['*://*/*'],
    content_scripts: [{ matches, js: CONTENT_JS, all_frames: true, run_at: 'document_idle' }],
  };
  if (target === 'chrome') {
    m.background = { service_worker: 'background/background.js' };
    m.minimum_chrome_version = '121';
  } else if (target === 'firefox') {
    m.background = { scripts: [...BACKGROUND_COMMON, 'background/background.js'] };
    m.browser_specific_settings = {
      gecko: {
        id: 'saltum@break-everything-dev',
        strict_min_version: '140.0',
        data_collection_permissions: { required: ['none'] },
      },
      // Firefox for Android only understands data_collection_permissions from 142.
      gecko_android: { strict_min_version: '142.0' },
    };
  } else {
    throw new Error(`unknown target ${target}`);
  }
  return m;
}

/** The userscript: metadata block + the shared files in a private scope. */
export function userscriptSource() {
  const sites = loadSites();
  const meta = [
    ['name', 'Saltum'],
    ['namespace', REPO],
    ['version', pkg.version],
    ['description', 'Hands-free Skip Intro, Skip Recap and Skip Credits on streaming sites.'],
    ['author', 'Saltum contributors'],
    ['license', 'MIT'],
    ['homepageURL', REPO],
    ['supportURL', `${REPO}/issues`],
    ['downloadURL', `${REPO}/releases/latest/download/saltum.user.js`],
    ['updateURL', `${REPO}/releases/latest/download/saltum.user.js`],
    ...[...sites.allMatches()].map((m) => ['match', m]),
    ['grant', 'GM_getValue'],
    ['grant', 'GM_setValue'],
    ['grant', 'GM_registerMenuCommand'],
    ['grant', 'GM_unregisterMenuCommand'],
    ['grant', 'GM_addValueChangeListener'],
    ['run-at', 'document-idle'],
  ];
  const width = Math.max(...meta.map(([k]) => k.length)) + 2;
  const header = ['// ==UserScript==', ...meta.map(([k, v]) => `// @${k.padEnd(width)}${v}`), '// ==/UserScript=='].join('\n');
  const body = USERSCRIPT_JS.map((f) => `// ---- ${f} ----\n${readFileSync(join(SRC, f), 'utf8').trim()}\n`).join('\n');
  return `${header}

// Saltum ${pkg.version}. Built from ${REPO}; edit the sources there, not this file.
(function () {
  'use strict';
  // The shared files hang their namespace on \`globalThis\`. Give them a
  // private one so nothing is added to the page's window.
  const globalThis = { window: window, console: console };

${body}
})();
`;
}

export function build(targets = ['chrome', 'firefox'], { zip = false, userscript = true } = {}) {
  mkdirSync(DIST, { recursive: true });
  const out = {};
  if (userscript) {
    const file = join(DIST, 'saltum.user.js');
    writeFileSync(file, userscriptSource());
    out.userscript = file;
  }
  for (const target of targets) {
    const dir = join(DIST, target);
    rmSync(dir, { recursive: true, force: true });
    cpSync(SRC, dir, {
      recursive: true,
      filter: (p) => !/\/icons\/icon\.svg$/.test(p) && !/\/userscript(\/|$)/.test(p) && !p.endsWith('.DS_Store'),
    });
    writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifestFor(target), null, 2) + '\n');
    out[target] = dir;
    if (zip) {
      const file = join(DIST, `saltum-${pkg.version}-${target}.zip`);
      rmSync(file, { force: true });
      // -X: no extra file attributes; sorted input for reproducible archives.
      const files = execFileSync('find', ['.', '-type', 'f'], { cwd: dir, encoding: 'utf8' })
        .split('\n')
        .filter(Boolean)
        .sort();
      execFileSync('zip', ['-q', '-X', file, ...files], { cwd: dir });
      out[`${target}Zip`] = file;
    }
  }
  return out;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const zip = process.argv.includes('--zip');
  const targets = process.argv.filter((a) => a === 'chrome' || a === 'firefox');
  const out = build(targets.length ? targets : undefined, { zip });
  for (const [k, v] of Object.entries(out)) console.log(`${k}: ${v.replace(ROOT + '/', '')}`);
  if (!existsSync(join(SRC, 'icons', 'icon-128.png'))) console.warn('warning: icons missing, run scripts/icons.sh');
}
