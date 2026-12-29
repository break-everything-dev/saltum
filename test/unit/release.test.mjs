/*
 * scripts/publish-release.sh against a stand-in for the GitHub CLI: a
 * published release must never exist without its files.
 */
import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT } from './helpers.mjs';

// `gh api` as far as the script uses it. State and calls are kept in files.
const FAKE_GH = `#!/usr/bin/env node
const fs = require('fs');
const dir = process.env.FAKE_DIR;
const state = JSON.parse(fs.readFileSync(dir + '/state.json', 'utf8'));
const args = process.argv.slice(3);
let method = 'GET', path = null, input = null, jq = '';
const fields = {};
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '-X') method = args[++i];
  else if (a === '-f' || a === '-F') { const [k, ...v] = args[++i].split('='); fields[k] = v.join('='); if (method === 'GET') method = 'POST'; }
  else if (a === '--input') input = args[++i];
  else if (a === '--jq') jq = args[++i];
  else if (a === '-H') i++;
  else if (a !== '--paginate') path = a;
}
fs.appendFileSync(dir + '/calls.txt', method + ' ' + path.replace(/^https:..uploads.github.com./, 'upload ') + (fields.draft ? ' draft=' + fields.draft : '') + '\\n');
const save = () => fs.writeFileSync(dir + '/state.json', JSON.stringify(state));
const id = (/releases\\/(\\d+)/.exec(path) || [])[1];
const names = ['one.user.js', 'two.user.js']; // asset ids are 70 and 71
if (path.includes('/releases/assets/')) process.stdout.write(state.corrupt ? 'something else' : fs.readFileSync(dir + '/asset-' + names[path.slice(-1)]));
else if (path.endsWith('/assets') && method === 'GET') console.log(70 + names.indexOf(/"(.+)"/.exec(jq)[1]));
else if (path.includes('/assets?name=')) {
  const name = path.split('?name=')[1];
  if (state.uploadFails === name) { console.error('HTTP 502'); process.exit(1); }
  fs.copyFileSync(input, dir + '/asset-' + name); state.releases.find((r) => r.id == id).files++; save(); console.log('attached');
} else if (method === 'DELETE') { state.releases = state.releases.filter((r) => r.id != id); save(); }
else if (method === 'PATCH') { const r = state.releases.find((x) => x.id == id); r.draft = fields.draft === 'true'; save(); console.log('published'); }
else if (method === 'POST') { state.releases.push({ id: 5, tag: fields.tag_name, draft: fields.draft === 'true', files: 0 }); save(); console.log('5'); }
else for (const r of state.releases) console.log([r.id, r.tag, r.draft].join('\\t'));
`;

let dir;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'saltum-release-'));
  writeFileSync(join(dir, 'gh'), FAKE_GH);
  chmodSync(join(dir, 'gh'), 0o755);
  writeFileSync(join(dir, 'one.user.js'), '// one script\n');
  writeFileSync(join(dir, 'two.user.js'), '// another\n');
  writeFileSync(join(dir, 'notes.md'), 'notes\n');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function publish(state) {
  writeFileSync(join(dir, 'state.json'), JSON.stringify(state));
  const r = spawnSync('sh', [join(ROOT, 'scripts/publish-release.sh'), 'v1.2.3', 'notes.md', 'one.user.js', 'two.user.js'], {
    cwd: dir,
    encoding: 'utf8',
    env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, FAKE_DIR: dir, GITHUB_REPOSITORY: 'o/r', GITHUB_SHA: 'abc' },
  });
  const after = JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8'));
  const calls = readFileSync(join(dir, 'calls.txt'), 'utf8').trim().split('\n');
  return { code: r.status, err: r.stderr, releases: after.releases, calls };
}
const old = { id: 1, tag: 'v1.2.2', draft: false, files: 2 };

test('drafts, attaches, checks, and only then publishes', () => {
  const r = publish({ releases: [old] });
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(r.releases, [old, { id: 5, tag: 'v1.2.3', draft: false, files: 2 }]);
  assert.deepEqual(r.calls, [
    'GET repos/o/r/releases',
    'POST repos/o/r/releases draft=true',
    'POST upload repos/o/r/releases/5/assets?name=one.user.js',
    'GET repos/o/r/releases/5/assets',
    'GET repos/o/r/releases/assets/70',
    'POST upload repos/o/r/releases/5/assets?name=two.user.js',
    'GET repos/o/r/releases/5/assets',
    'GET repos/o/r/releases/assets/71',
    'PATCH repos/o/r/releases/5 draft=false',
  ]);
});

test('works for the very first release', () => {
  assert.equal(publish({ releases: [] }).code, 0);
});

test('a failed upload or a file that differs is never published', () => {
  for (const trouble of [{ uploadFails: 'one.user.js' }, { uploadFails: 'two.user.js' }, { corrupt: true }]) {
    const r = publish({ releases: [old], ...trouble });
    assert.notEqual(r.code, 0);
    assert.deepEqual(r.releases.filter((x) => !x.draft), [old], 'the previous release stays the newest published one');
  }
});

test('a version that is already out is refused, untouched', () => {
  const out = { id: 2, tag: 'v1.2.3', draft: false, files: 2 };
  const r = publish({ releases: [old, out] });
  assert.equal(r.code, 1);
  assert.match(r.err, /already published/);
  assert.deepEqual(r.releases, [old, out]);
});

test('a draft left behind by a failed run is replaced', () => {
  const r = publish({ releases: [old, { id: 3, tag: 'v1.2.3', draft: true, files: 0 }] });
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(r.releases.map((x) => x.id), [1, 5]);
  assert.ok(r.releases[1].files === 2 && !r.releases[1].draft);
});
