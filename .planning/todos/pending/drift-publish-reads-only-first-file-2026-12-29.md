# `publish.mjs` ignores every queue file after the first

Severity: low. Source: `.planning/audits/drift-2026-12-29.md` D7, checked at `127a78b`.

`social.yml` passes `social/out/queue/*.json`. It builds one day today, so nothing is missed yet; with `--days` above 1 the later days would be skipped without a word.

## Evidence
`social/publish.mjs:10` (`process.argv[2]`); `.github/workflows/social.yml` (`publish.mjs social/out/queue/*.json`); pinned as a `todo` test in `test/cli.test.mjs`

## Do
Loop over `process.argv.slice(2)`; drop the `todo` flag.
