// Failing-if-broken tests on the social layer's seams. Run: node --test test/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  parseShelf, pickForDay, dayIndex, draftsFor, compose, canPublish, xLength,
  LIMITS, PLATFORMS, LANGS, REPORT_PATH, TOKEN_ENV, reportIssueUrl,
} from '../social/lib.mjs';
import { stamp, reportLink } from '../social/stamp.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'index.html'), 'utf8');
const items = parseShelf(html);
const DATE = '2026-11-30';

test('the shelf parses: every card has bilingual title, blurb and an https link', () => {
  const cards = (html.match(/<article class="card shelf-item"/g) || []).length;
  assert.ok(cards > 0);
  assert.equal(items.length, cards);
  for (const it of items) {
    for (const l of LANGS) {
      assert.ok(it.title[l].length > 0, `${it.slug} title.${l}`);
      assert.ok(it.blurb[l].length > 0, `${it.slug} blurb.${l}`);
      assert.doesNotMatch(it.title[l] + it.blurb[l], /<|>/, `${it.slug} has leftover markup`);
    }
    assert.match(it.href, /^https:\/\//);
  }
  assert.equal(new Set(items.map((i) => i.slug)).size, items.length, 'slugs unique');
});

test("the daily post is the page's Today's Gain (same day rule as the page script)", () => {
  assert.match(html, /Math\.floor\(Date\.now\(\)\/86400000\)/, 'page day rule changed — update pickForDay to match');
  assert.match(html, /items\[day%items\.length\]/);
  const day = dayIndex(DATE);
  assert.equal(pickForDay(items, DATE), items[day % items.length]);
  assert.notEqual(pickForDay(items, DATE).slug, pickForDay(items, '2026-12-01').slug);
});

test('every draft: within channel limit, carries source link + report path, starts unapproved', () => {
  // The channels' own caps, pinned here so the code cannot quietly loosen them.
  assert.deepEqual(LIMITS, { x: 280, instagram: 2200, tiktok: 2200 });
  for (let d = 0; d < items.length; d++) {
    const date = new Date(Date.parse(`${DATE}T00:00:00Z`) + d * 86400000).toISOString().slice(0, 10);
    const drafts = draftsFor(items, date);
    assert.equal(drafts.length, PLATFORMS.length * LANGS.length);
    for (const dr of drafts) {
      const len = dr.platform === 'x' ? xLength(dr.text) : [...dr.text].length;
      assert.ok(len <= LIMITS[dr.platform], `${dr.id} is ${len} > ${LIMITS[dr.platform]}`);
      assert.ok(dr.text.includes(dr.source), `${dr.id} missing source link`);
      assert.ok(dr.text.includes(REPORT_PATH), `${dr.id} missing report path`);
      assert.match(dr.report_url, /^https:\/\/github\.com\/hectorchanht\/openschool\/issues\/new\?/);
      assert.equal(dr.status, 'draft');
      assert.deepEqual(dr.approval, { required: true, by: null, at: null });
      assert.ok(dr.media.watermark.startsWith('openschool.dawnstudio.app'));
    }
  }
});

test('a long blurb is clipped, never the link, report path or tags', () => {
  const long = { ...items[0], blurb: { en: 'word '.repeat(600), zh: '字'.repeat(3000) } };
  for (const p of PLATFORMS) for (const l of LANGS) {
    const { text, tags } = compose(p, long, l);
    assert.ok((p === 'x' ? xLength(text) : [...text].length) <= LIMITS[p]);
    assert.ok(text.includes('…'));
    assert.ok(text.includes(long.href) && text.includes(REPORT_PATH));
    for (const t of tags) assert.ok(text.includes(t));
  }
});

test('publish gate: nothing goes out without Hector, a wired adapter and credentials', () => {
  const [draft] = draftsFor(items, DATE);
  const env = { [TOKEN_ENV[draft.platform]]: 'token' };
  const adapters = { [draft.platform]: async () => {} };
  assert.equal(canPublish(draft, env, adapters).reason, 'not-approved');
  const approvedBySomeoneElse = { ...draft, status: 'approved', approval: { required: true, by: 'muse', at: '2026-11-30T00:00:00Z' } };
  assert.equal(canPublish(approvedBySomeoneElse, env, adapters).reason, 'no-hector-approval');
  const approved = { ...draft, status: 'approved', approval: { required: true, by: 'hector', at: '2026-11-30T00:00:00Z' } };
  assert.equal(canPublish({ ...approved, text: 'no report path' }, env, adapters).reason, 'missing-source-or-report-path');
  assert.equal(canPublish(approved, env, {}).reason, 'adapter-not-wired');
  assert.equal(canPublish(approved, {}, adapters).reason, 'no-channel-credentials');
  assert.equal(canPublish(approved, env, adapters).ok, true);
  // The shipped default: no adapters wired, so even an approved draft is held.
  assert.equal(canPublish(approved, env).ok, false);
});

test('every shelf card carries its current report link (run `node social/stamp.mjs` after editing the shelf)', () => {
  assert.equal(stamp(html), html, 'index.html is not stamped — run node social/stamp.mjs');
  for (const it of items) assert.ok(html.includes(reportLink(it)), `${it.slug} missing report link`);
  assert.match(html, /<section id="report"/, 'the public #report section (the path every post points to) is gone');
  assert.ok(decodeURIComponent(reportIssueUrl(items[0])).includes(items[0].href));
});
