#!/usr/bin/env node
/*
 * Lint: a syntax check of every script, then Mozilla's addons-linter on the
 * Firefox build (the same checks addons.mozilla.org runs). Expects
 * `npm run build` to have run first (`npm run lint` does that).
 */
import { execFileSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.') || name === 'dist') continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(m?js)$/.test(name)) out.push(p);
  }
  return out;
}

let failed = false;
for (const file of walk(ROOT)) {
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } catch (e) {
    failed = true;
    process.stderr.write(`${file}\n${e.stderr}\n`);
  }
}
if (failed) process.exit(1);
console.log('syntax: ok');

const linter = join(ROOT, 'node_modules', '.bin', 'addons-linter');
try {
  const out = execFileSync(linter, ['--output', 'json', join(ROOT, 'dist', 'firefox')], { encoding: 'utf8' });
  report(JSON.parse(out));
} catch (e) {
  if (e.stdout) report(JSON.parse(e.stdout));
  else throw e;
}

function report(result) {
  const { errors, warnings, notices } = result.summary;
  for (const m of [...result.errors, ...result.warnings]) console.log(`${m._type}: ${m.code} ${m.file || ''} ${m.message}`);
  console.log(`addons-linter: ${errors} errors, ${warnings} warnings, ${notices} notices`);
  if (errors || warnings) process.exit(1);
}
