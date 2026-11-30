#!/usr/bin/env node
// Stamp a "Report something wrong" link onto every shelf card in index.html (idempotent).
// Run after adding or editing a shelf item: node social/stamp.mjs
// test/social.test.mjs fails if any card is missing its link or the link is stale.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseShelf, reportIssueUrl } from './lib.mjs';

const file = join(dirname(fileURLToPath(import.meta.url)), '..', 'index.html');

export function reportLink(item) {
  const href = reportIssueUrl(item).replace(/&/g, '&amp;');
  return `<a class="report" href="${href}" target="_blank" rel="noopener"><span data-lang="en">Something wrong? Report it</span><span data-lang="zh">有錯？話我哋知</span></a>`;
}

export function stamp(html) {
  const items = parseShelf(html);
  let i = 0;
  return html.replace(/(<article class="card shelf-item"[^>]*>)([\s\S]*?)(<\/article>)/g, (_, open, body, close) => {
    const item = items[i++];
    const clean = body.replace(/<a class="report"[\s\S]*?<\/a>\n?/g, '');
    return `${open}${clean}${reportLink(item)}\n${close}`;
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const before = readFileSync(file, 'utf8');
  const after = stamp(before);
  writeFileSync(file, after);
  console.log(before === after ? 'index.html already stamped' : 'index.html stamped');
}
