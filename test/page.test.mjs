// The page's own script in a real headless Chrome: Today's Gain, language, shelf search and filter, and the
// analytics opt-out. All network is blocked, so no analytics event leaves. Run: node --test test/page.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseShelf, pickForDay, reportIssueUrl } from '../social/lib.mjs';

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
// `width` loads the page in a frame that wide: headless Chrome's own window cannot go down to a phone's 320 px.
function inPage(probe, { date = '2026-11-30', before = '', width = 0 } = {}) {
  assert.ok(chrome, 'no Chrome found (set CHECK_SITE_CHROME)');
  const file = join(tmp, `${++n}.html`);
  const setup = `<script>Date.now=function(){return ${Date.parse(`${date}T12:00:00Z`)}};window.beacons=0;
    Object.defineProperty(navigator,'sendBeacon',{value:function(){window.beacons++;return true}});${before}</script>`;
  const report = `<script>(function(){var r;try{r={value:(${probe})()}}catch(e){r={error:String(e&&e.stack||e)}}
    (${width ? 'parent.' : ''}document).documentElement.setAttribute('data-probe',encodeURIComponent(JSON.stringify(r)))})()</script>`;
  const page = html.replace('<head>', () => '<head>' + setup).replace('</body>', () => report + '</body>');
  writeFileSync(file, width ? `<!DOCTYPE html><iframe style="border:0;width:${width}px;height:640px" srcdoc="${page.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"></iframe>` : page);
  const r = spawnSync(chrome, ['--headless', '--disable-gpu', '--no-sandbox', '--no-first-run', '--lang=en-US',
    '--hide-scrollbars', // as on a phone; Linux Chrome's own bar takes 15 px of the width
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

test('OpenMetaphysics: found by eye, by its filter and by search in both languages, and the card leads to it', opts, () => {
  const got = inPage(`function(){var q=document.getElementById('shelf-q'),card=document.querySelector('.shelf-item[data-hall="openmetaphysics"]');
    if(!card) return 'no card';
    var find=function(v){q.value=v;q.dispatchEvent(new InputEvent('input'));return !card.hidden&&card.getBoundingClientRect().height>0};
    var out={eye:find(''),found:{}};
    ['metaphysics','philosophy','What is real','形上學','哲學','咩係真'].forEach(function(w){out.found[w]=find(w)});
    out.other=find('insurance');find('');
    document.querySelector('.btn.filter[data-filter="openmetaphysics"]').click();
    out.filtered=[].filter.call(document.querySelectorAll('.shelf-item'),function(i){return !i.hidden}).length;
    out.href=card.querySelector('a').getAttribute('href');out.report=card.querySelector('a.report').href;return out}`);
  const { report, ...rest } = got;
  assert.deepEqual(rest, { eye: true, other: false, filtered: 1, href: 'https://openmetaphysics.dawnstudio.app/',
    found: { metaphysics: true, philosophy: true, 'What is real': true, 形上學: true, 哲學: true, 咩係真: true } });
  assert.equal(decodeURIComponent(report), decodeURIComponent(reportIssueUrl(items.find((i) => i.hall === 'openmetaphysics'))));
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

test('language: a first visit follows the browser, and blocked storage does not break the page', opts, () => {
  const state = `function(){var before=document.documentElement.lang;document.getElementById('langbtn').click();
    return {first:before,flipped:document.documentElement.lang,cta:document.getElementById('gain-cta').getAttribute('href'),shown:document.querySelector('.shown-count').textContent}}`;
  const browser = (l) => `Object.defineProperty(navigator,'language',{value:'${l}'});`;
  const rest = { cta: pickForDay(items, '2026-11-30').href.replace(/&amp;/g, '&'), shown: String(items.length) };
  assert.deepEqual(inPage(state, { before: browser('zh-HK') }), { first: 'zh-Hant', flipped: 'en', ...rest });
  assert.deepEqual(inPage(state, { before: browser('fr-FR') }), { first: 'en', flipped: 'zh-Hant', ...rest });
  const blocked = "Object.defineProperty(window,'localStorage',{get:function(){throw new Error('blocked')}});";
  assert.deepEqual(inPage(state, { before: blocked }), { first: 'en', flipped: 'zh-Hant', ...rest });
});

test('phone: at 320 px nothing sticks out sideways, in either language', opts, () => {
  const got = inPage(`function(){var see=function(){return {lang:document.documentElement.lang,view:innerWidth,
      wide:[].filter.call(document.body.querySelectorAll('*'),function(e){var r=e.getBoundingClientRect();return r.width&&r.right>innerWidth+0.5}).map(function(e){return e.tagName+'.'+e.className}),
      page:document.documentElement.scrollWidth}};
    var a=see();document.getElementById('langbtn').click();return [a,see()]}`, { width: 320, before: "localStorage.setItem('os-lang','en');" });
  assert.deepEqual(got, ['en', 'zh-Hant'].map((lang) => ({ lang, view: 320, wide: [], page: 320 })));
});

// What an ordinary visitor's browser would send, read from the request bodies.
const visit = (end) => inPage(`function(){
    document.addEventListener('click',function(e){e.preventDefault()});
    document.querySelector('.shelf-item a').click();document.getElementById('langbtn').click();
    ${end}
    return bodies.map(function(b){return JSON.parse(b)})}`,
{ before: "window.bodies=[];window.Blob=function(p){bodies.push(p.join(''))};" }).flatMap((b) => b.batch);
const HIDE = "Object.defineProperty(document,'visibilityState',{value:'hidden'});document.dispatchEvent(new Event('visibilitychange'));";
const LEAVE = "window.dispatchEvent(new Event('pagehide'));window.dispatchEvent(new Event('pagehide'));";

test('analytics: hiding the page sends start, pageview and the outbound host, under this product\'s name', opts, () => {
  const events = visit(HIDE);
  assert.deepEqual(events.map((e) => e.event), ['session_start', 'pageview', 'outbound']);
  for (const e of events) {
    assert.equal(e.properties.game, 'openschool');
    assert.equal(e.properties.product_type, 'site');
  }
  assert.equal(new Set(events.map((e) => e.distinct_id)).size, 1);
  assert.equal(events[2].properties.dest, new URL(items[0].href).host, 'the host only, never the full address');
});

// Known bugs, reported and not fixed here. Drop `todo` with the fix.
test('analytics: leaving the page sends one session_end', { ...opts, todo: 'endSession() clears state.enabled before flush(), and flush() then returns without sending' }, () => {
  assert.equal(visit(HIDE + LEAVE).filter((e) => e.event === 'session_end').length, 1);
});

test('analytics: every event tells PostHog to drop the visitor\'s IP', { ...opts, todo: 'drift D1: the inlined Dawn Analytics is 1.1.0; the IP guard came in 1.2.0' }, () => {
  const events = visit(HIDE);
  assert.ok(events.length);
  for (const e of events) {
    assert.equal(e.properties.$ip, '0.0.0.0', e.event);
    assert.equal(e.properties.$geoip_disable, true, e.event);
  }
});
