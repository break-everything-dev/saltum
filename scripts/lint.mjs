#!/usr/bin/env node
/*
 * Lint: syntax-check every script, check the built userscripts (they parse,
 * their metadata blocks are well formed) and the rules in AGENTS.md that a
 * machine can check: no extension APIs in src/, no network calls outside
 * the one file that has a reason for them, every source file starts with a
 * comment saying what it's for, and workflows use actions pinned to a
 * commit.
 */
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from './build.mjs';

// Loads the caption files the player lists; see docs/dev/DESIGN.md.
const MAY_USE_NETWORK = ['src/captions/page.js'];

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const problems = [];

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.') || name === 'dist') continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.m?js$/.test(name)) out.push(p);
  }
  return out;
}

// 1. Syntax.
for (const file of walk(ROOT)) {
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } catch (e) {
    problems.push(`${relative(ROOT, file)}: ${String(e.stderr).trim()}`);
  }
}

// 2. Source rules.
for (const file of walk(join(ROOT, 'src'))) {
  const rel = relative(ROOT, file);
  const text = readFileSync(file, 'utf8');
  if (!text.startsWith('/*')) problems.push(`${rel}: should start with a comment saying what it is for`);
  const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  if (/\b(chrome|browser)\.(runtime|storage|tabs|scripting|permissions)\b/.test(code)) problems.push(`${rel}: uses extension APIs`);
  if (!MAY_USE_NETWORK.includes(rel) && /\b(fetch|XMLHttpRequest|GM_xmlhttpRequest|WebSocket|sendBeacon)\b/.test(code)) problems.push(`${rel}: makes network requests`);
  if (/\beval\s*\(|new Function\s*\(/.test(code)) problems.push(`${rel}: evaluates code`);
}

// 3. Workflows: third-party actions are pinned to a commit, not a movable tag.
const workflows = join(ROOT, '.github', 'workflows');
for (const name of readdirSync(workflows)) {
  for (const [, uses] of readFileSync(join(workflows, name), 'utf8').matchAll(/^\s*(?:- )?uses:\s*(\S+)/gm)) {
    if (!uses.startsWith('./') && !/@[0-9a-f]{40}$/.test(uses)) problems.push(`${name}: ${uses} is not pinned to a commit`);
  }
}

// 4. The built userscripts.
const sizes = [];
for (const file of build()) {
  const name = `dist/${basename(file)}`;
  const source = readFileSync(file, 'utf8');
  sizes.push(`${basename(file)} ${Math.round(source.length / 1024)} KB`);
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } catch (e) {
    problems.push(`${name}: ${String(e.stderr).trim()}`);
  }
  const header = /^\/\/ ==UserScript==\n([\s\S]*?)\n\/\/ ==\/UserScript==\n/.exec(source);
  if (!header) {
    problems.push(`${name}: missing metadata block`);
    continue;
  }
  const meta = header[1].split('\n').map((l) => /^\/\/ @(\S+)(?:\s+(.+))?$/.exec(l));
  if (meta.some((m) => !m)) problems.push(`${name}: malformed metadata line`);
  const keys = meta.filter(Boolean).map((m) => m[1]);
  for (const k of ['name', 'namespace', 'version', 'match', 'grant', 'run-at', 'downloadURL', 'updateURL']) {
    if (!keys.includes(k)) problems.push(`${name}: no @${k}`);
  }
  for (const m of meta.filter((x) => x && x[1] === 'match')) {
    if (!/^(\*|https?):\/\/(\*|\*\.[a-z0-9.-]+|[a-z0-9.-]+)\/\S*$/.test(m[2])) problems.push(`${name}: bad @match ${m[2]}`);
  }
}

if (problems.length) {
  for (const p of problems) console.error(p);
  process.exit(1);
}
console.log(`lint: ok (${walk(ROOT).length} files, ${sizes.join(', ')})`);
