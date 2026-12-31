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
