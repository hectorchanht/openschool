// The command-line entry points CI runs: draft builder, publish gate, report-link stamp, shared-chrome check.
// Everything is written to a temp folder; nothing touches the repo, the network or a channel.
// Run: node --test test/cli.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { canPublish, draftsFor, parseShelf, pickForDay, REPORT_PATH, TOKEN_ENV } from '../social/lib.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'openschool-cli-')));
after(() => rmSync(tmp, { recursive: true, force: true }));

const html = readFileSync(join(root, 'index.html'), 'utf8');
const items = parseShelf(html);
const DATE = '2026-12-31'; // two days from here cross a year end
const node = (args, env = {}) => spawnSync(process.execPath, args, { encoding: 'utf8', env: { ...process.env, ...env } });
const json = (f) => JSON.parse(readFileSync(f, 'utf8'));
const approve = (d) => ({ ...d, status: 'approved', approval: { required: true, by: 'hector', at: '2026-12-31T00:00:00Z' } });
const queue = (name, drafts) => { const f = join(tmp, name); writeFileSync(f, JSON.stringify({ drafts })); return f; };

test('build: one queue file per day, holding that day\'s unapproved drafts', () => {
  const out = join(tmp, 'build');
  const r = node([join(root, 'social/build.mjs'), '--date', DATE, '--days', '2', '--out', out]);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(readdirSync(join(out, 'queue')).sort(), ['2026-12-31.json', '2027-01-01.json']);
  for (const date of ['2026-12-31', '2027-01-01']) {
    const q = json(join(out, 'queue', `${date}.json`));
    assert.equal(q.date, date);
    assert.equal(q.item, pickForDay(items, date).slug);
    assert.deepEqual(q.drafts, draftsFor(items, date));
  }
  assert.ok(!existsSync(join(out, 'media')), 'media only with --render');
});

// The list in social/build.mjs. CI's `test` job has no CJK font, so there this test reports itself skipped.
const FONT = ['/System/Library/Fonts/Supplemental/Arial Unicode.ttf', '/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc', '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'].some(existsSync);
test('render: every shelf item fits every frame, so no day of the rotation breaks the daily job', { skip: !FONT && 'no CJK font' }, () => {
  // A stand-in ffmpeg records its arguments: the layout maths is ours, the encoding is not.
  const bin = join(tmp, 'bin'), log = join(tmp, 'ffmpeg.log'), out = join(tmp, 'render');
  mkdirSync(bin);
  writeFileSync(join(bin, 'ffmpeg'), `#!${process.execPath}\nrequire('fs').appendFileSync(${JSON.stringify(log)}, JSON.stringify(process.argv.slice(2)) + '\\n')\n`);
  chmodSync(join(bin, 'ffmpeg'), 0o755);
  const r = node([join(root, 'social/build.mjs'), '--date', DATE, '--days', String(items.length), '--render', '--out', out],
    { PATH: bin + delimiter + process.env.PATH });
  assert.equal(r.status, 0, r.stderr);
  const calls = readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const drafts = readdirSync(join(out, 'queue')).flatMap((f) => json(join(out, 'queue', f)).drafts);
  assert.equal(calls.length, drafts.length);
  for (const d of drafts) {
    assert.equal(d.media.path, join(out, 'media', d.media.file));
    const call = calls.find((c) => c.at(-1) === d.media.path);
    assert.ok(call, `${d.id} was not rendered`);
    assert.ok(call.some((a) => a.includes(`s=${d.media.width}x${d.media.height}`)), `${d.id} frame size`);
    assert.equal(call.includes('libx264'), d.media.kind === 'video', `${d.id} kind`);
  }
  assert.deepEqual(readdirSync(join(out, 'media')), [], 'temp text folders are removed');
});

test('publish: holds every fresh draft, and even approved ones while no channel is wired', () => {
  const tokens = Object.fromEntries(Object.values(TOKEN_ENV).map((k) => [k, 'fake']));
  const drafts = draftsFor(items, DATE);
  for (const [name, list, reason] of [['fresh.json', drafts, 'not-approved'], ['approved.json', drafts.map(approve), 'adapter-not-wired']]) {
    const r = node([join(root, 'social/publish.mjs'), queue(name, list)], tokens);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(r.stdout.trim().split('\n'), [...list.map((d) => `HOLD  ${d.id}: ${reason}`), `0 published, ${list.length} held`]);
  }
});

test('publish: with a channel wired, only the approved draft is sent, once; a failed send is never reported as sent', () => {
  const [ok, held] = draftsFor(items, DATE).filter((d) => d.platform === 'x');
  const file = queue('wired.json', [approve(ok), held]);
  const log = join(tmp, 'sent.log'), pre = join(tmp, 'adapter.mjs');
  const run = (send) => {
    writeFileSync(log, '');
    // A stand-in channel, put into the shipped (empty) adapter table before publish.mjs starts.
    writeFileSync(pre, `import { appendFileSync } from 'node:fs';
      import { ADAPTERS } from ${JSON.stringify(new URL('social/lib.mjs', new URL('../', import.meta.url)).href)};
      ADAPTERS.x = async (d) => { ${send} };`);
    return node(['--import', new URL(`file://${pre}`).href, join(root, 'social/publish.mjs'), file], { [TOKEN_ENV.x]: 'fake' });
  };
  const good = run(`appendFileSync(${JSON.stringify(log)}, d.id + '|' + d.text)`);
  assert.equal(good.status, 0, good.stderr);
  assert.equal(readFileSync(log, 'utf8'), `${ok.id}|${ok.text}`, 'the approved text goes out verbatim');
  assert.deepEqual(good.stdout.trim().split('\n'), [`SENT  ${ok.id}`, `HOLD  ${held.id}: not-approved`, '1 published, 1 held']);
  const bad = run("throw new Error('channel down')");
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /channel down/);
  assert.doesNotMatch(bad.stdout, /SENT|published/);
});

test('publish: no queue file is a usage error', () => {
  const r = node([join(root, 'social/publish.mjs')]);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /usage/);
});

test('publish gate: unknown channels, half approvals and lost report data are refused', () => {
  const d = approve(draftsFor(items, DATE)[0]);
  const env = { [TOKEN_ENV[d.platform]]: 'fake' }, adapters = { [d.platform]: async () => {} };
  const reason = (x) => canPublish(x, env, adapters).reason;
  assert.equal(reason(d), 'ok');
  assert.equal(reason(undefined), 'unknown-platform');
  assert.equal(reason({ ...d, platform: 'facebook' }), 'unknown-platform');
  assert.equal(reason({ ...d, approval: undefined }), 'no-hector-approval');
  assert.equal(reason({ ...d, approval: { by: 'hector', at: null } }), 'no-hector-approval');
  assert.equal(reason({ ...d, status: 'draft' }), 'not-approved');
  assert.equal(reason({ ...d, source: '' }), 'missing-source-or-report-path');
  assert.equal(reason({ ...d, report_url: '' }), 'missing-source-or-report-path');
});

// Known bugs, reported and not fixed here. `todo` keeps CI green; drop it with the fix.
test('publish gate: text that lost its source link is refused (social/README.md, PUBLISH RULE)', { todo: 'canPublish checks draft.source, not that draft.text still contains it' }, () => {
  const d = approve(draftsFor(items, DATE)[0]);
  const text = d.text.replace(d.source, '');
  assert.ok(text.includes(REPORT_PATH));
  assert.equal(canPublish({ ...d, text }, { [TOKEN_ENV[d.platform]]: 'fake' }, { [d.platform]: async () => {} }).ok, false);
});

test('publish: every queue file given is gated (social.yml passes queue/*.json)', { todo: 'publish.mjs reads only the first file argument' }, () => {
  const [a, b] = draftsFor(items, DATE);
  const r = node([join(root, 'social/publish.mjs'), queue('one.json', [a]), queue('two.json', [b])]);
  assert.ok(r.stdout.includes(a.id) && r.stdout.includes(b.id), r.stdout);
});

test('a card whose product chip is Chinese only still gets its drafts', { todo: 'camel() in social/lib.mjs throws on a name with no Latin letters' }, () => {
  assert.equal(draftsFor([{ ...items[0], product: '開放學校' }], DATE).length, 6);
});

test('stamp: restores missing and stale report links, then leaves the page alone', () => {
  const repo = join(tmp, 'stamp'), page = join(repo, 'index.html');
  mkdirSync(repo);
  cpSync(join(root, 'social'), join(repo, 'social'), { recursive: true, filter: (f) => !f.includes(join('social', 'out')) });
  let n = 0;
  const broken = html.replace(/<a class="report" href="[^"]*"([\s\S]*?<\/a>)\n?/g, (_, rest) => (n++ === 0 ? '' : `<a class="report" href="https://example.com/old"${rest}\n`));
  assert.equal(n, items.length);
  writeFileSync(page, broken);
  const run = () => node([join(repo, 'social/stamp.mjs')]);
  assert.match(run().stdout, /index\.html stamped/);
  assert.equal(readFileSync(page, 'utf8'), html);
  assert.match(run().stdout, /already stamped/);
  assert.equal(readFileSync(page, 'utf8'), html);
});

test('build-icons: the command writes exactly the committed icon pixels', () => {
  const repo = join(tmp, 'icons');
  mkdirSync(join(repo, 'scripts'), { recursive: true });
  cpSync(join(root, 'scripts/build-icons.mjs'), join(repo, 'scripts/build-icons.mjs'));
  const r = node([join(repo, 'scripts/build-icons.mjs')]);
  assert.equal(r.status, 0, r.stderr);
  const made = readdirSync(repo).filter((f) => f.endsWith('.png'));
  assert.deepEqual(made.sort(), ['apple-touch-icon.png', 'favicon-32.png', 'icon-192.png', 'icon-512-maskable.png', 'icon-512.png']);
  // Compare unpacked pixels: zlib versions may pack the same pixels differently.
  const pixels = (f) => { const b = readFileSync(f); return [b.subarray(0, 33), inflateSync(b.subarray(41, 41 + b.readUInt32BE(33)))]; };
  for (const f of made) {
    const [a, b] = [pixels(join(repo, f)), pixels(join(root, f))];
    assert.ok(a[0].equals(b[0]) && a[1].equals(b[1]), `${f} differs from the committed file`);
  }
});

test('dawn-chrome check: fails on a fetch error, a drift, or a component that did not say OK', () => {
  const run = (status, body) => {
    const pre = join(tmp, 'fetch.mjs');
    writeFileSync(pre, `globalThis.fetch = async () => new Response(${JSON.stringify(body)}, { status: ${status} });`);
    return node(['--import', new URL(`file://${pre}`).href, join(root, 'scripts/dawn-chrome.mjs'), 'check']).status;
  };
  assert.equal(run(200, 'console.log("dawn-chrome: OK (v1)")'), 0);
  assert.equal(run(503, ''), 1);
  assert.equal(run(200, ''), 1, 'an empty component must not pass');
  assert.equal(run(200, 'console.log("drift"); process.exit(3)'), 3);
});
