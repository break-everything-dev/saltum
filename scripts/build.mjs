#!/usr/bin/env node
/*
 * Build the userscripts.
 *
 *   node scripts/build.mjs   -> dist/saltum.user.js
 *                               dist/saltum-captions.user.js
 *
 * SCRIPTS lists them. For each, the metadata block comes from its entry and
 * package.json (one version for all); the body is its files, in order,
 * inside a function that gives them a private `globalThis` so nothing is
 * added to the page.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'src');
const DIST = join(ROOT, 'dist');
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const REPO = 'https://github.com/break-everything-dev/saltum';

const STORAGE_AND_MENU = [
  'GM_getValue',
  'GM_setValue',
  'GM_registerMenuCommand',
  'GM_unregisterMenuCommand',
  'GM_addValueChangeListener',
];

export const SCRIPTS = [
  {
    file: 'saltum.user.js',
    name: 'Saltum',
    description: 'Hands-free Skip Intro, Skip Recap and Skip Credits on streaming sites.',
    sources: [
      'core/namespace.js',
      'core/settings.js',
      'core/sites.js',
      'core/patterns.js',
      'core/engine.js',
      'core/toast.js',
      'userscript/shadow.js',
      'userscript/main.js',
    ],
    matches: () => [...loadSites().allMatches()],
    grants: [...STORAGE_AND_MENU, 'unsafeWindow'],
  },
  {
    file: 'saltum-captions.user.js',
    name: 'Saltum Captions',
    description: 'On dubs, shows the captions of the spoken lines together with the translated signs.',
    sources: [
      'core/namespace.js',
      'captions/vtt.js',
      'captions/signs.js',
      'captions/playback.js',
      'captions/page.js',
      'captions/overlay.js',
      'captions/main.js',
    ],
    matches: () => ['*://www.crunchyroll.com/*'],
    grants: [...STORAGE_AND_MENU, 'GM_xmlhttpRequest', 'unsafeWindow'],
    more: [
      // The only hosts GM_xmlhttpRequest may reach.
      ['connect', 'crunchyroll.com'],
      ['connect', 'crunchyrollcdn.com'],
      ['noframes', ''],
    ],
  },
];

/** Load the site table from the source, so @match can't drift from it. */
export function loadSites() {
  const ctx = vm.createContext({});
  for (const f of ['core/namespace.js', 'core/sites.js']) {
    vm.runInContext(readFileSync(join(SRC, f), 'utf8'), ctx, { filename: f });
  }
  return ctx.Saltum.sites;
}

export function metadata(script = SCRIPTS[0]) {
  const icon = readFileSync(join(ROOT, 'assets', 'icon-64.png')).toString('base64');
  return [
    ['name', script.name],
    ['namespace', REPO],
    ['version', pkg.version],
    ['description', script.description],
    ['author', 'Saltum contributors'],
    ['license', 'MIT'],
    ['icon', `data:image/png;base64,${icon}`],
    ['homepageURL', REPO],
    ['supportURL', `${REPO}/issues`],
    ['downloadURL', `${REPO}/releases/latest/download/${script.file}`],
    ['updateURL', `${REPO}/releases/latest/download/${script.file}`],
    ...script.matches().map((m) => ['match', m]),
    ...script.grants.map((g) => ['grant', g]),
    ...(script.more || []),
    // Early: shadow.js and page.js have to act before players start up. The
    // rest waits for the document.
    ['run-at', 'document-start'],
  ];
}

/** The licence travels with the file, since the file is all people get. */
function notice(script) {
  const licence = readFileSync(join(ROOT, 'LICENSE'), 'utf8').trim().split('\n');
  return [
    `${script.name} ${pkg.version}. Built from ${REPO}; edit the sources there, not this file.`,
    '',
    'Not affiliated with any streaming service or userscript manager; their',
    'names are used only to say what Saltum works with.',
    '',
    ...licence,
  ]
    .map((line) => ` * ${line}`.trimEnd())
    .join('\n');
}

/** A whole userscript as a string. */
export function userscriptSource(script = SCRIPTS[0]) {
  const meta = metadata(script);
  const width = Math.max(...meta.map(([k]) => k.length)) + 2;
  const header = ['// ==UserScript==', ...meta.map(([k, v]) => `// @${k.padEnd(width)}${v}`.trimEnd()), '// ==/UserScript=='].join('\n');
  const body = script.sources.map((f) => `// ---- ${f} ----\n${readFileSync(join(SRC, f), 'utf8').trim()}\n`).join('\n');
  return `${header}

/*
${notice(script)}
 */
(function () {
  'use strict';
  // The files below hang their namespace on \`globalThis\`. Give them a
  // private one so nothing is added to the page's window.
  const globalThis = { window: window, console: console };

${body}
})();
`;
}

/** Write every script to dist/ and return the files. */
export function build() {
  mkdirSync(DIST, { recursive: true });
  return SCRIPTS.map((script) => {
    const file = join(DIST, script.file);
    writeFileSync(file, userscriptSource(script));
    return file;
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const file of build()) console.log(file.replace(ROOT + '/', ''));
}
