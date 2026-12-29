// The page's own script in a real headless Chrome: Today's Gain, language, shelf search and filter, and the
// analytics opt-out. All network is blocked, so no analytics event leaves. Run: node --test test/page.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseShelf, pickForDay } from '../social/lib.mjs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const items = parseShelf(html);
const chrome = [process.env.CHECK_SITE_CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((c) => c && existsSync(c));
// CI must have a browser: a missing one fails there instead of skipping quietly.
const opts = { skip: !chrome && !process.env.CI && 'no Chrome found' };
const tmp = mkdtempSync(join(tmpdir(), 'openschool-page-'));
after(() => rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }));

let n = 0;
// Runs `probe` in the loaded page and returns its value. `before` runs ahead of the page's scripts.
function inPage(probe, { date = '2026-11-30', before = '' } = {}) {
  assert.ok(chrome, 'no Chrome found (set CHECK_SITE_CHROME)');
  const file = join(tmp, `${++n}.html`);
  const setup = `<script>Date.now=function(){return ${Date.parse(`${date}T12:00:00Z`)}};window.beacons=0;
    Object.defineProperty(navigator,'sendBeacon',{value:function(){window.beacons++;return true}});${before}</script>`;
  const report = `<script>(function(){var r;try{r={value:(${probe})()}}catch(e){r={error:String(e&&e.stack||e)}}
    document.documentElement.setAttribute('data-probe',encodeURIComponent(JSON.stringify(r)))})()</script>`;
  writeFileSync(file, html.replace('<head>', () => '<head>' + setup).replace('</body>', () => report + '</body>'));
  const r = spawnSync(chrome, ['--headless', '--disable-gpu', '--no-sandbox', '--no-first-run', '--lang=en-US',
    '--host-resolver-rules=MAP * ~NOTFOUND', `--user-data-dir=${join(tmp, `profile-${n}`)}`,
    '--virtual-time-budget=1000', '--dump-dom', pathToFileURL(file).href], { encoding: 'utf8', timeout: 60000, maxBuffer: 1 << 26 });
  const m = /data-probe="([^"]*)"/.exec(r.stdout || '');
  assert.ok(m, `the page did not run: ${r.error || r.stderr}`);
  const out = JSON.parse(decodeURIComponent(m[1]));
  assert.equal(out.error, undefined);
  return out.value;
}

test("Today's Gain shows the item the social post uses, and links to it", opts, () => {
  for (const date of ['2026-11-30', '2026-12-01']) {
    const got = inPage(`function(){var t=function(id,l){return (document.querySelector(id+' [data-lang="'+l+'"]')||document.querySelector(id)).textContent.replace(/\\s+/g,' ').trim()};
      return {en:t('#gain-title','en'),zh:t('#gain-title','zh'),href:document.getElementById('gain-cta').getAttribute('href')}}`, { date });
    const want = pickForDay(items, date);
    assert.deepEqual(got, { en: want.title.en, zh: want.title.zh, href: want.href.replace(/&amp;/g, '&') });
  }
});

test('language: the button flips the page, saves the choice, and a saved choice wins on load', opts, () => {
  const state = `var s=function(){var vis=function(l){return getComputedStyle(document.querySelector('h1 [data-lang="'+l+'"]')).display!=='none'};
    return {lang:document.documentElement.lang,saved:localStorage.getItem('os-lang'),en:vis('en'),zh:vis('zh'),
      cta:[].filter.call(document.querySelectorAll('#gain-cta [data-lang]'),function(e){return getComputedStyle(e).display!=='none'}).map(function(e){return e.dataset.lang}).join()}};`;
  const en = { lang: 'en', saved: 'en', en: true, zh: false, cta: 'en' };
  const zh = { lang: 'zh-Hant', saved: 'zh', en: false, zh: true, cta: 'zh' };
  const click = "document.getElementById('langbtn').click();";
  assert.deepEqual(inPage(`function(){${state}var a=s();${click}var b=s();${click}return [a,b,s()]}`,
    { before: "localStorage.setItem('os-lang','en');" }), [en, zh, en]);
  assert.deepEqual(inPage(`function(){${state}return s()}`, { before: "localStorage.setItem('os-lang','zh');" }), zh);
});

test('shelf: each filter button shows its hall, search narrows it, and no match says so', opts, () => {
  const got = inPage(`function(){
    var q=document.getElementById('shelf-q');
    var see=function(){return {halls:[].filter.call(document.querySelectorAll('.shelf-item'),function(i){return !i.hidden}).map(function(i){return i.dataset.hall}),
      count:document.querySelector('.shown-count').textContent,empty:!document.getElementById('shelf-empty').hidden,
      pressed:[].map.call(document.querySelectorAll('.btn.filter[aria-pressed="true"]'),function(b){return b.dataset.filter}).join()}};
    var type=function(v,composing){q.value=v;q.dispatchEvent(new InputEvent('input',{isComposing:!!composing}));return see()};
    var out={start:see(),filters:{}};
    document.querySelectorAll('.btn.filter').forEach(function(b){b.click();out.filters[b.dataset.filter]=see()});
    document.querySelector('.btn.filter[data-filter="all"]').click();
    out.search=type('  OpenLaw ');out.none=type('zzzz-no-such-thing');out.cleared=type('');
    out.midIme=type('法律',true);q.dispatchEvent(new CompositionEvent('compositionend'));out.afterIme=see();
    return out}`);
  const all = items.map((i) => i.hall);
  const check = (s, halls, pressed) => assert.deepEqual(s, { halls, count: String(halls.length), empty: !halls.length, pressed });
  check(got.start, all, 'all');
  for (const [f, s] of Object.entries(got.filters)) {
    check(s, f === 'all' ? all : all.filter((h) => h === f), f);
    assert.ok(s.halls.length, `filter "${f}" leads to an empty shelf`);
  }
  for (const h of new Set(all)) assert.ok(got.filters[h], `hall "${h}" has no filter button`);
  assert.ok(got.search.halls.includes('openlaw') && got.search.halls.length < all.length);
  check(got.none, [], 'all');
  check(got.cleared, all, 'all');
  check(got.midIme, all, 'all'); // composing: the shelf must not move yet
  assert.ok(got.afterIme.halls.includes('openlaw') && got.afterIme.halls.length < all.length);
});

test('analytics: an opted-out or Do Not Track visitor gets no id, no events and no requests', opts, () => {
  const probe = `function(){DA.track('extra');DA.flush();return {events:DA._state.queue.length,sent:beacons,id:localStorage.getItem('dawn-anon-id')}}`;
  const silent = { events: 0, sent: 0, id: null };
  assert.deepEqual(inPage(probe, { before: "localStorage.setItem('dawn-analytics-off','1');" }), silent);
  assert.deepEqual(inPage(probe, { before: "Object.defineProperty(navigator,'doNotTrack',{value:'1'});" }), silent);
});

test('analytics: opting out mid-visit deletes the id and stops tracking', opts, () => {
  const got = inPage(`function(){var before=DA._state.queue.map(function(e){return e.event}),id=!!localStorage.getItem('dawn-anon-id');
    DA.setOptOut(true);var sent=beacons;DA.track('extra');DA.flush();window.dispatchEvent(new Event('pagehide'));
    return {before:before,id:id,later:beacons-sent,queued:DA._state.queue.length,idAfter:localStorage.getItem('dawn-anon-id')}}`);
  assert.deepEqual(got, { before: ['session_start', 'pageview'], id: true, later: 0, queued: 0, idAfter: null });
});
