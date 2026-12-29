# The "every shelf item fits every frame" test is skipped in CI

Severity: low. Source: `.planning/audits/drift-2026-12-29.md` D9, checked at `127a78b`.

The `test` job installs no CJK font, so the test skips and the job stays green. The `drafts` job does install fonts, but renders one day only and only on main. A card too long for its frame would therefore break a later daily run, not the push that added it.

## Evidence
`test/cli.test.mjs:39-41` (`skip: !FONT`); `.github/workflows/social.yml` (`test` job has no font step, `drafts` has `fonts-noto-cjk`)

## Do
Install `fonts-noto-cjk` in the `test` job and make a missing font fail when `CI` is set, as `test/page.test.mjs` already does for Chrome.
