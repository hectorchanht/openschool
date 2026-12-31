// Default-deny publishing: Cloudflare Pages uploads the whole repo, and functions/_middleware.js is what
// keeps the repo-only files off the site. Run: node --test test/publish-allowlist.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';

// Pages' bundler takes a bare JSON import; Node wants the import attribute.
registerHooks({
  resolve(spec, ctx, next) {
    const r = next(spec, spec.endsWith('.json') ? { ...ctx, importAttributes: { type: 'json' } } : ctx);
    return spec.endsWith('.json') ? { ...r, importAttributes: { type: 'json' } } : r;
  },
});
const { isPublic, onRequest } = await import('../functions/_middleware.js');

const ORIGIN = 'https://openschool.dawnstudio.app';
const root = new URL('../', import.meta.url);
const { exclude } = JSON.parse(readFileSync(new URL('_routes.json', root), 'utf8'));

async function ask(path, method = 'GET') {
  const assets = [];
  const res = await onRequest({
    request: new Request(ORIGIN + path, { method }),
    next: () => new Response('SERVED'),
    env: { ASSETS: { fetch: async (u) => { assets.push(new URL(u).pathname); return new Response('NOT FOUND PAGE'); } } },
  });
  return { status: res.status, headers: res.headers, body: await res.text(), assets };
}

const REPO_ONLY = [
  '/README.md', '/README.en.md', '/.gitignore', '/_routes.json', '/dawn-publish.json',
  '/functions/_middleware.js', '/social/lib.mjs', '/social/README.md', '/scripts/build-icons.mjs',
  '/test/social.test.mjs', '/.smoke/check-site.py', '/.github/workflows/social.yml',
];

test('repo-only files answer 404 with the site\'s own page, never their content', async () => {
  for (const path of REPO_ONLY) {
    assert.ok(existsSync(new URL('.' + path, root)), `${path} is gone from the repo: update this list`);
    const r = await ask(path);
    assert.equal(r.status, 404, path);
    assert.equal(r.body, 'NOT FOUND PAGE', path);
    assert.deepEqual(r.assets, ['/404'], `${path} must fetch only the not-found page`);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.equal(r.headers.get('content-type'), 'text/html; charset=utf-8');
  }
});

test('unlisted paths are denied: drafts, git data, lookalikes of a published path', async () => {
  for (const path of ['/social/out/queue/2026-11-30.json', '/.git/config', '/no-such-page', '/og.png.bak', '/og.pn', '/x/og.png', '/index.html.bak', '/social/', '/%52EADME.md']) {
    assert.equal((await ask(path)).status, 404, path);
  }
});

test('every allowlisted path, and the spellings Pages redirects to one, passes through', async () => {
  for (const path of [...exclude, '/index.html', '/index', '/404.html', '/404/', '/?utm=x']) {
    const r = await ask(path);
    assert.equal(r.status, 200, path);
    assert.equal(r.body, 'SERVED', path);
    assert.deepEqual(r.assets, [], path);
  }
  assert.equal(isPublic('/'), true);
});

test('a denied HEAD request has the 404 status and no body', async () => {
  const r = await ask('/README.md', 'HEAD');
  assert.equal(r.status, 404);
  assert.equal(r.body, '');
});
