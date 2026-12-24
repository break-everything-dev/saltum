#!/usr/bin/env node
/*
 * Build the userscript.
 *
 *   node scripts/build.mjs   -> dist/saltum.user.js
 *
 * The metadata block comes from package.json and the site table; the body
 * is the files in USERSCRIPT_JS, in order, inside a function that gives
 * them a private `globalThis` so nothing is added to the page.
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

// Bundled, in this order, into dist/saltum.user.js.
export const USERSCRIPT_JS = [
  'core/namespace.js',
  'core/settings.js',
  'core/sites.js',
  'core/patterns.js',
  'core/engine.js',
  'core/toast.js',
  'userscript/shadow.js',
  'userscript/main.js',
];

export const GRANTS = [
  'GM_getValue',
  'GM_setValue',
  'GM_registerMenuCommand',
  'GM_unregisterMenuCommand',
  'GM_addValueChangeListener',
  'unsafeWindow',
];

/** Load the site table from the source, so @match can't drift from it. */
export function loadSites() {
  const ctx = vm.createContext({});
  for (const f of ['core/namespace.js', 'core/sites.js']) {
    vm.runInContext(readFileSync(join(SRC, f), 'utf8'), ctx, { filename: f });
  }
  return ctx.Saltum.sites;
}

export function metadata() {
  const sites = loadSites();
  const icon = readFileSync(join(ROOT, 'assets', 'icon-64.png')).toString('base64');
  return [
    ['name', 'Saltum'],
    ['namespace', REPO],
    ['version', pkg.version],
    ['description', 'Hands-free Skip Intro, Skip Recap and Skip Credits on streaming sites.'],
    ['author', 'Saltum contributors'],
    ['license', 'MIT'],
    ['icon', `data:image/png;base64,${icon}`],
    ['homepageURL', REPO],
    ['supportURL', `${REPO}/issues`],
    ['downloadURL', `${REPO}/releases/latest/download/saltum.user.js`],
    ['updateURL', `${REPO}/releases/latest/download/saltum.user.js`],
    ...[...sites.allMatches()].map((m) => ['match', m]),
    ...GRANTS.map((g) => ['grant', g]),
    // Early, so shadow.js can act before players build their UI; the engine
    // itself waits for the document.
    ['run-at', 'document-start'],
  ];
}

/** The licence travels with the file, since the file is all people get. */
function notice() {
  const licence = readFileSync(join(ROOT, 'LICENSE'), 'utf8').trim().split('\n');
  return [
    `Saltum ${pkg.version}. Built from ${REPO}; edit the sources there, not this file.`,
    '',
    'Not affiliated with any streaming service or userscript manager; their',
    'names are used only to say what Saltum works with.',
    '',
    ...licence,
  ]
    .map((line) => ` * ${line}`.trimEnd())
    .join('\n');
}

/** The whole userscript as a string. */
export function userscriptSource() {
  const meta = metadata();
  const width = Math.max(...meta.map(([k]) => k.length)) + 2;
  const header = ['// ==UserScript==', ...meta.map(([k, v]) => `// @${k.padEnd(width)}${v}`), '// ==/UserScript=='].join('\n');
  const body = USERSCRIPT_JS.map((f) => `// ---- ${f} ----\n${readFileSync(join(SRC, f), 'utf8').trim()}\n`).join('\n');
  return `${header}

/*
${notice()}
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

export function build() {
  mkdirSync(DIST, { recursive: true });
  const file = join(DIST, 'saltum.user.js');
  writeFileSync(file, userscriptSource());
  return file;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(build().replace(ROOT + '/', ''));
}
