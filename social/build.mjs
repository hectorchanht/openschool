#!/usr/bin/env node
// Build the day's social drafts from the shelf (and optionally render their media).
//   node social/build.mjs [--date YYYY-MM-DD] [--days N] [--render] [--out DIR]
// Writes <out>/queue/<date>.json (status: draft) and, with --render, the media files
// into <out>/media/. Default out = social/out (git-ignored: drafts never go live by
// being committed — they wait for Hector's OK under the PUBLISH RULE).
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseShelf, draftsFor, pickForDay } from './lib.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : dflt; };
const start = opt('--date', new Date().toISOString().slice(0, 10));
const days = Number(opt('--days', '1'));
const out = opt('--out', join(here, 'out'));
const render = args.includes('--render');

const items = parseShelf(readFileSync(join(here, '..', 'index.html'), 'utf8'));
mkdirSync(join(out, 'queue'), { recursive: true });

const FONT = ['/System/Library/Fonts/Supplemental/Arial Unicode.ttf', '/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc', '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'].find(existsSync);

// Greedy wrap by display width (CJK counts double).
function wrap(text, cols) {
  const w = (ch) => (/[\u1100-\uffff]/.test(ch) ? 2 : 1);
  const lines = []; let line = ''; let width = 0;
  const tokens = text.match(/[\u1100-\uffff]|[^\s\u1100-\uffff]+|\s+/g) || [];
  for (const tok of tokens) {
    const tw = [...tok].reduce((a, c) => a + w(c), 0);
    if (/^\s+$/.test(tok)) { if (width) { line += ' '; width += 1; } continue; }
    if (width + tw > cols && width) { lines.push(line.trimEnd()); line = ''; width = 0; }
    line += tok; width += tw;
  }
  if (line.trim()) lines.push(line.trimEnd());
  return lines.join('\n');
}

function renderMedia(draft, item) {
  if (!FONT) throw new Error('no CJK-capable font found for rendering');
  const dir = join(out, 'media'); mkdirSync(dir, { recursive: true });
  const m = draft.media;
  const lang = draft.lang;
  const landscape = m.width > m.height;
  const scale = landscape ? m.height / 900 : m.width / 1080;
  const px = (n) => Math.round(n * scale);
  const margin = px(80);
  // Columns in half-width units: a Latin glyph is ~0.5em wide, a CJK glyph 1em (2 units).
  const colsAt = (size) => Math.floor((m.width - 2 * margin) / (size * 0.5));
  const size = { kicker: px(34), title: px(64), blurb: px(40), mark: px(28) };
  const tmp = join(dir, `.${draft.id}`); mkdirSync(tmp, { recursive: true });
  const put = (name, s) => { const p = join(tmp, name); writeFileSync(p, s); return p; };
  const titleText = wrap(item.title[lang], colsAt(size.title) - 2);
  const blurbText = wrap(item.blurb[lang], colsAt(size.blurb) - 2);
  const kicker = put('k.txt', lang === 'zh' ? 'OPENSCHOOL · 今日收穫' : "OPENSCHOOL · TODAY'S GAIN");
  const title = put('t.txt', titleText);
  const blurb = put('b.txt', blurbText);
  const mark = put('w.txt', m.watermark);
  const esc = (p) => p.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
  const f = esc(FONT);
  const lh = (s) => Math.round(s * 1.35);
  const lines = (t) => t.split('\n').length;
  const blockH = size.kicker + px(36) + lines(titleText) * lh(size.title) + px(50) + lines(blurbText) * lh(size.blurb);
  const top = Math.max(px(70), Math.round((m.height - px(140) - blockH) / 2));
  const yTitle = top + size.kicker + px(36);
  const yBlurb = yTitle + lines(titleText) * lh(size.title) + px(50);
  if (yBlurb + lines(blurbText) * lh(size.blurb) > m.height - px(120)) throw new Error(`${draft.id}: text does not fit ${m.width}x${m.height}`);
  const vf = [
    `drawtext=fontfile='${f}':textfile='${esc(kicker)}':fontcolor=0xf5c86b:fontsize=${size.kicker}:x=${margin}:y=${top}`,
    `drawtext=fontfile='${f}':textfile='${esc(title)}':fontcolor=0xf5f2ea:fontsize=${size.title}:line_spacing=${lh(size.title) - size.title}:x=${margin}:y=${yTitle}`,
    `drawtext=fontfile='${f}':textfile='${esc(blurb)}':fontcolor=0xa7a29a:fontsize=${size.blurb}:line_spacing=${lh(size.blurb) - size.blurb}:x=${margin}:y=${yBlurb}`,
    `drawtext=fontfile='${f}':textfile='${esc(mark)}':fontcolor=0xf5f2ea@0.72:fontsize=${size.mark}:x=(w-text_w)/2:y=h-${px(90)}`,
  ].join(',');
  const target = join(dir, m.file);
  const src = `color=c=0x0a0a0b:s=${m.width}x${m.height}${m.kind === 'video' ? `:d=${m.seconds}:r=30` : ''}`;
  const common = ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', src, '-vf', vf];
  if (m.kind === 'video') execFileSync('ffmpeg', [...common, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', target]);
  else execFileSync('ffmpeg', [...common, '-frames:v', '1', target]);
  rmSync(tmp, { recursive: true, force: true });
  return target;
}

const written = [];
for (let d = 0; d < days; d++) {
  const date = new Date(Date.parse(`${start}T00:00:00Z`) + d * 86400000).toISOString().slice(0, 10);
  const drafts = draftsFor(items, date);
  const item = pickForDay(items, date);
  if (render) for (const dr of drafts) dr.media.path = renderMedia(dr, item);
  const file = join(out, 'queue', `${date}.json`);
  writeFileSync(file, JSON.stringify({ date, generated_at: new Date().toISOString(), item: item.slug, drafts }, null, 2) + '\n');
  written.push(`${file}  (${item.slug}, ${drafts.length} drafts${render ? ', media rendered' : ''})`);
}
console.log(written.join('\n'));
