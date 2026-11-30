// OpenSchool social layer — the path from the shelf to people (Australia rule).
// Pure functions only: parse the shelf, pick the day's item, compose per-channel
// drafts, and decide whether a draft may be published. No I/O, no dependencies.
// Modelled on realufo.org's fan-out (worker/lib/social/text.ts): the body is
// trimmed to fit, the link, report path and tags never are.

export const SITE = 'https://openschool.dawnstudio.app/';
export const REPORT_PATH = 'openschool.dawnstudio.app/#report';
export const REPO = 'hectorchanht/openschool';
export const PLATFORMS = ['x', 'instagram', 'tiktok'];
export const LANGS = ['en', 'zh'];

// Channel limits (characters; X counts any URL as 23).
export const LIMITS = { x: 280, instagram: 2200, tiktok: 2200 };
export const MAX_TAGS = { x: 3, instagram: 30, tiktok: 8 };
const X_URL_LEN = 23;

const decode = (s) => s
  .replace(/<[^>]+>/g, '')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ')
  .replace(/\s+/g, ' ').trim();

// Text of a fragment in one language: the matching data-lang span if present, else the plain text.
function langText(frag, lang) {
  const m = frag.match(new RegExp(`<span data-lang="${lang}">([\\s\\S]*?)</span>`));
  return decode(m ? m[1] : frag);
}

export const slugify = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);

// The DOM is the single source: every <article class="card shelf-item"> in index.html.
export function parseShelf(html) {
  const items = [];
  const re = /<article class="card shelf-item" data-hall="([a-z0-9-]+)"[^>]*>([\s\S]*?)<\/article>/g;
  let m;
  while ((m = re.exec(html))) {
    const [, hall, body] = m;
    const h3 = body.match(/<h3>([\s\S]*?)<\/h3>/);
    const p = body.match(/<p>([\s\S]*?)<\/p>/);
    const a = body.match(/<a href="([^"]+)"/);
    // The product chip is the plain-text one (the kind chip holds bilingual spans).
    const chips = [...body.matchAll(/<span class="chip kind">([^<]+)<\/span>/g)].map((c) => c[1]);
    if (!h3 || !p || !a) throw new Error(`shelf item in hall "${hall}" is missing title, blurb or link`);
    const title = { en: langText(h3[1], 'en'), zh: langText(h3[1], 'zh') };
    items.push({
      slug: `${hall}-${slugify(title.en)}`,
      hall,
      product: decode(chips[chips.length - 1] || hall),
      title,
      blurb: { en: langText(p[1], 'en'), zh: langText(p[1], 'zh') },
      href: a[1],
    });
  }
  return items;
}

// Same rule as the page's Today's Gain: floor(epochMs / day) mod count — the post IS today's gain.
export const dayIndex = (date) => Math.floor(Date.parse(`${date}T00:00:00Z`) / 86400000);
export function pickForDay(items, date) {
  if (!items.length) throw new Error('empty shelf — nothing to distribute');
  return items[dayIndex(date) % items.length];
}

const seg = (s) => [...new Intl.Segmenter().segment(s)].map((x) => x.segment);
export function clip(s, max, count = (t) => [...t].length) {
  if (count(s) <= max) return s;
  const parts = seg(s);
  while (parts.length && count(parts.join('').trimEnd() + '…') > max) parts.pop();
  return parts.join('').trimEnd() + '…';
}
export const xLength = (t) => [...t.replace(/https?:\/\/\S+|\b[a-z0-9-]+\.dawnstudio\.app\S*/gi, 'x'.repeat(X_URL_LEN))].length;
const countFor = (platform) => (platform === 'x' ? xLength : (t) => [...t].length);

const camel = (s) => s.replace(/[^A-Za-z0-9]+/g, ' ').trim().split(' ').map((w) => w[0].toUpperCase() + w.slice(1)).join('');
export function tagsFor(platform, item) {
  const base = ['#OpenSchool', `#${camel(item.product)}`, '#DawnStudio', '#LearnSomething', '#Knowledge', '#Education'];
  return [...new Set(base)].slice(0, MAX_TAGS[platform]);
}

const COPY = {
  en: { kicker: "Today's gain from the OpenSchool shelf", report: `Something wrong? Tell us: ${REPORT_PATH}` },
  zh: { kicker: 'OpenSchool 書架今日收穫', report: `有錯？話我哋知：${REPORT_PATH}` },
};

export function reportIssueUrl(item, lang = 'en') {
  const title = `Report: ${item.title.en}`;
  const body = `What is wrong (or missing)?\n\n\nWhere: ${item.href}\nShelf item: ${item.slug}\nLanguage: ${lang}\n\n— filed from OpenSchool's report path. Dawn reads every report and fixes it in the open (THINK → DO → FIX → REPEAT).`;
  return `https://github.com/${REPO}/issues/new?labels=report&title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
}

// One channel's copy. Body (kicker + title + blurb) is clipped; link, report path, tags never are.
export function compose(platform, item, lang) {
  if (!LIMITS[platform]) throw new Error(`unknown platform ${platform}`);
  const c = COPY[lang];
  const tags = tagsFor(platform, item).join(' ');
  const link = item.href;
  const suffix = `\n\n${link}\n\n${c.report}\n\n${tags}`;
  const body = platform === 'x'
    ? `${item.title[lang]} — ${item.blurb[lang]}`
    : `${c.kicker}\n\n${item.title[lang]}\n\n${item.blurb[lang]}`;
  const count = countFor(platform);
  const text = clip(body, LIMITS[platform] - count(suffix), count) + suffix;
  return { text, link, tags: tagsFor(platform, item) };
}

// Media spec per channel (RealUFO shorts pattern: vertical clip, watermark bottom-centre).
export function mediaSpec(platform, item, date, lang) {
  const watermark = `openschool.dawnstudio.app · ${item.hall}`;
  const base = `${date}-${lang}-${item.slug}`;
  if (platform === 'x') return { kind: 'image', file: `${base}-card.png`, width: 1200, height: 675, watermark };
  if (platform === 'instagram') return { kind: 'image', file: `${base}-ig.png`, width: 1080, height: 1350, watermark, reel: `${base}-short.mp4` };
  return { kind: 'video', file: `${base}-short.mp4`, width: 1080, height: 1920, seconds: 8, watermark };
}

// All drafts for one day: one per platform per language. Every draft starts as a draft;
// approval is Hector's alone (PUBLISH RULE) and is never set by this code.
export function draftsFor(items, date) {
  const item = pickForDay(items, date);
  const drafts = [];
  for (const platform of PLATFORMS) {
    for (const lang of LANGS) {
      const { text, link, tags } = compose(platform, item, lang);
      drafts.push({
        id: `${date}-${platform}-${lang}`,
        date, platform, lang,
        item: { slug: item.slug, hall: item.hall, title: item.title[lang], href: item.href },
        text, source: link, tags,
        report_url: reportIssueUrl(item, lang),
        media: mediaSpec(platform, item, date, lang),
        status: 'draft',
        approval: { required: true, by: null, at: null },
      });
    }
  }
  return drafts;
}

// Credentials each channel adapter would need. No adapter is wired yet: the accounts and
// their tokens are Hector's to open and grant, so every publish attempt is refused with a reason.
export const TOKEN_ENV = { x: 'OPENSCHOOL_X_TOKEN', instagram: 'OPENSCHOOL_IG_TOKEN', tiktok: 'OPENSCHOOL_TIKTOK_TOKEN' };
export const ADAPTERS = {}; // platform -> async (draft, env) => result; empty until channels exist.

export function canPublish(draft, env = {}, adapters = ADAPTERS) {
  if (!draft || !PLATFORMS.includes(draft.platform)) return { ok: false, reason: 'unknown-platform' };
  if (draft.status !== 'approved') return { ok: false, reason: 'not-approved' };
  if (!draft.approval || draft.approval.by !== 'hector' || !draft.approval.at) return { ok: false, reason: 'no-hector-approval' };
  if (!draft.source || !draft.report_url || !draft.text.includes(REPORT_PATH)) return { ok: false, reason: 'missing-source-or-report-path' };
  if (!adapters[draft.platform]) return { ok: false, reason: 'adapter-not-wired' };
  if (!env[TOKEN_ENV[draft.platform]]) return { ok: false, reason: 'no-channel-credentials' };
  return { ok: true, reason: 'ok' };
}
