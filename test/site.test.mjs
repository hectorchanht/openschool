// The site's static contract: what search engines, launchers and visitors rely on but no script computes.
// Offline: reads the committed files only. Run: node --test test/site.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (f) => readFileSync(new URL(f, root), 'utf8');
const html = read('index.html');
const SITE = 'https://openschool.dawnstudio.app/';
const body = html.slice(html.indexOf('<body>')).replace(/<script\b[\s\S]*?<\/script>/g, '');
const head = html.slice(0, html.indexOf('</head>'));
const meta = (key) => head.match(new RegExp(`<meta (?:name|property)="${key}" content="([^"]*)"`))?.[1];
const published = JSON.parse(read('_routes.json')).exclude;

test('search: one canonical address, agreed by the page, the sitemap and robots.txt, and nothing blocks indexing', () => {
  assert.equal(head.match(/<link rel="canonical" href="([^"]*)"/)?.[1], SITE);
  assert.equal(meta('og:url'), SITE);
  assert.deepEqual([...read('sitemap.xml').matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]), [SITE]);
  const robots = read('robots.txt');
  assert.match(robots, new RegExp(`^Sitemap: ${SITE}sitemap\\.xml$`, 'm'));
  assert.doesNotMatch(robots, /^Disallow:\s*\S/m);
  assert.doesNotMatch(meta('robots') || '', /noindex|none/);
});

test('search and social: title and description exist and the previews repeat them', () => {
  const title = head.match(/<title>([^<]+)<\/title>/)?.[1];
  assert.ok(title && meta('description'));
  for (const p of ['og', 'twitter']) {
    assert.equal(meta(`${p}:title`), title, p);
    assert.equal(meta(`${p}:description`), meta('description'), p);
    assert.equal(meta(`${p}:image`), `${SITE}og.png`, p);
  }
  assert.equal(meta('twitter:card'), 'summary_large_image');
});

test('every local file the pages and manifest use is in the repo and on the publish allowlist', () => {
  const manifest = JSON.parse(read('site.webmanifest'));
  const refs = [html, read('404.html')].flatMap((h) => [...h.matchAll(/<[a-z][^>]*?\s(?:src|href)="(\/[^/"#?][^"#?]*)/g)].map((m) => m[1]));
  const used = new Set([...refs, ...manifest.icons.map((i) => i.src), '/og.png', '/robots.txt', '/sitemap.xml']);
  assert.ok(used.has('/favicon.svg') && used.has('/site.webmanifest'), 'the reference scan found too little');
  for (const f of used) {
    assert.ok(existsSync(new URL('.' + f, root)), `${f} is missing from the repo`);
    assert.ok(published.includes(f), `${f} would answer 404 live: add it to _routes.json`);
  }
  // The other way round: an allowlisted path with no file behind it is a broken public address.
  for (const p of published) {
    const f = p === '/' ? '/index.html' : p === '/404' ? '/404.html' : p;
    assert.ok(statSync(new URL('.' + f, root), { throwIfNoEntry: false })?.isFile(), `${p} is published but has no file`);
  }
  assert.equal(manifest.start_url, '/');
});

test('links: in-page links have a target, ids are unique, and a new tab never gets window.opener', () => {
  const ids = [...body.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length, 'duplicate id');
  const links = [...body.matchAll(/<a\b([^>]*)>/g)].map((m) => m[1]);
  assert.ok(links.length > 20);
  for (const a of links) {
    const href = a.match(/href="([^"]*)"/)?.[1];
    assert.ok(href, `link without href: ${a}`);
    if (href.startsWith('#')) assert.ok(ids.includes(href.slice(1)), `${href} has no target`);
    else assert.match(href, /^(https:\/\/|\/)/, href);
    if (/target="_blank"/.test(a)) assert.match(a, /rel="[^"]*noopener/, href);
  }
  assert.ok(ids.includes('report'), 'every post links to #report');
});

test('offline: the first visit saves every file the home page needs, and only files the site serves', () => {
  // Run sw.js as a browser would, with the shared worker it imports replaced by a recorder.
  const self = {}, imported = [];
  new Function('self', 'importScripts', read('sw.js'))(self, (u) => imported.push([u, [...self.DAWN_OFFLINE]]));
  const saved = self.DAWN_OFFLINE;
  assert.deepEqual(imported, [['https://dawnstudio.app/lib/dawn-offline/v1/dawn-offline-sw.js', saved]], 'the list must be set before the shared worker reads it');
  assert.ok(saved.includes('/'), 'the home page itself');
  const needs = [...html.matchAll(/<(?:script|img)\b[^>]*?\ssrc="([^"]+)"|<link\b(?=[^>]*rel="(?:icon|apple-touch-icon|manifest|stylesheet)")[^>]*?\shref="([^"]+)"/g)].map((m) => m[1] || m[2]);
  assert.ok(needs.length >= 5, 'the scan found too little');
  for (const f of [...needs, ...JSON.parse(read('site.webmanifest')).icons.map((i) => i.src)]) assert.ok(saved.includes(f), `${f} is missing offline`);
  for (const f of saved.filter((x) => x.startsWith('/'))) assert.ok(published.includes(f), `${f} answers 404, so it cannot be saved`);
  assert.ok(published.includes('/sw.js'), 'the worker itself must be served');
  assert.match(html, /<script src="https:\/\/dawnstudio\.app\/lib\/dawn-offline\/v1\/dawn-offline\.js"/, 'nothing registers the worker');
});

test('language between Dawn apps: the shared script runs before the page script and is wired to its key and button', () => {
  const tag = head.match(/<script src="https:\/\/dawnstudio\.app\/lib\/dawn-lang\/v1\/dawn-lang\.js"([^>]*)>/)?.[1];
  assert.ok(tag, 'dawn-lang.js must load in <head>');
  assert.doesNotMatch(tag, /\b(?:defer|async)\b|type="module"/, 'it must fill the saved language before the page reads it');
  const attr = (n) => tag.match(new RegExp(`data-${n}="([^"]*)"`))?.[1];
  const own = [...html.matchAll(/localStorage\.(?:get|set)Item\('([a-z-]+)'/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(own)], [attr('key')], 'the key the page reads and writes');
  assert.deepEqual(attr('langs').split(',').sort(), [...new Set([...body.matchAll(/data-lang="(\w+)"/g)].map((m) => m[1]))].sort());
  assert.match(body, new RegExp(`<button\\b[^>]*id="${attr('click').slice(1)}"`), 'the button it presses');
});

test('contrast: text reads at 4.5:1 or better on every surface, in both themes', () => {
  const vars = (sel) => Object.fromEntries(html.split('\n').filter((l) => l.startsWith(sel + '{--'))
    .flatMap((l) => [...l.matchAll(/--([\w-]+):([^;}]+)/g)].map((m) => [m[1], m[2]])));
  const dark = vars(':root'), light = { ...dark, ...vars('[data-theme="light"]') };
  assert.notEqual(dark.bg, light.bg, 'the theme scan found too little');
  const lum = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
  for (const [name, t] of Object.entries({ dark, light })) {
    const get = (k) => { const v = t[k]?.match(/^var\(--([\w-]+)\)$/); return v ? get(v[1]) : t[k]; };
    const pairs = [['accent-ink', 'accent'], ...['text', 'muted', 'accent-text'].flatMap((fg) => ['bg', 'surface', 'surface2'].map((bg) => [fg, bg]))];
    for (const [fg, bg] of pairs) {
      for (const k of [fg, bg]) assert.match(get(k) || '', /^#[0-9a-f]{6}$/i, `${name} --${k}`);
      const [hi, lo] = [lum(get(fg)), lum(get(bg))].sort((a, b) => b - a), ratio = (hi + 0.05) / (lo + 0.05);
      assert.ok(ratio >= 4.5, `${name}: --${fg} on --${bg} is ${ratio.toFixed(2)}:1`);
    }
  }
});

const lone = () => {
  // Siblings come in pairs: each English element is followed directly by its Chinese one.
  const seq = [...body.matchAll(/<(?:span|div) data-lang="(en|zh)"/g)].map((m) => ({ lang: m[1], near: body.slice(m.index, m.index + 60) }));
  const bad = [];
  for (let i = 0; i < seq.length;) {
    if (seq[i].lang === 'en' && seq[i + 1]?.lang === 'zh') i += 2;
    else bad.push(seq[i++].near);
  }
  assert.ok(seq.length > 60, 'the language scan found too little');
  return bad;
};
const KNOWN = '論文館'; // the OpenPaper hall card, pinned below
test('languages: every English text has its Chinese partner, and the other way round', () => {
  assert.deepEqual(lone().filter((s) => !s.includes(KNOWN)), []);
});
// Known bug, reported and not fixed here. Drop `todo` and KNOWN with the fix.
test('languages: the OpenPaper hall keeps its Chinese name in Chinese', { todo: '論文館 is marked data-lang="en" with no zh partner, so only the English page shows it' }, () => {
  assert.deepEqual(lone(), []);
});

test('the not-found page is not indexed, and leads home without its script', () => {
  const page = read('404.html');
  assert.match(page, /<meta name="robots" content="noindex">/);
  assert.match(page.replace(/<script\b[\s\S]*?<\/script>/g, ''), /<a href="\/">[^<]*OpenSchool/);
  assert.match(page, /data-product="openschool"/);
});

test('CI: the daily monitors stay scheduled, and the drafts workflow holds no channel token and cannot write', () => {
  const yml = (f) => read(`.github/workflows/${f}.yml`).replace(/^\s*#.*$/gm, '');
  for (const f of ['smoke', 'social']) assert.match(yml(f), /schedule:\s*\n\s*- cron: '\d+ \d+ \* \* \*'/, f);
  assert.match(yml('smoke'), /run: python3 \.smoke\/check-site\.py\s*$/m, 'smoke must check the repo and the live site');
  const social = yml('social');
  assert.doesNotMatch(social, /secrets\.|OPENSCHOOL_\w+_TOKEN/);
  assert.match(social, /permissions:\s*\n\s*contents: read\s*\n/);
  assert.doesNotMatch(social, /:\s*write\b/);
  assert.match(social, /- run: npm test$/m);
  assert.equal(JSON.parse(read('package.json')).scripts.test, "node --test 'test/*.test.mjs'");
  assert.match(social, /needs: test/);
});
