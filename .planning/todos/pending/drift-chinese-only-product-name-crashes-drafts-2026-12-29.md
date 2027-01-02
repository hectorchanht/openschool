# A shelf card with a Chinese-only product name crashes the draft builder

Severity: low. Source: `.planning/audits/drift-2026-12-29.md` D8, checked at `127a78b`.

`camel()` reads the first letter of an empty string and throws, which would stop the whole daily build. No current card triggers it.

## Evidence
`social/lib.mjs:75`; pinned as a `todo` test in `test/cli.test.mjs`

## Do
Skip the product tag when no Latin letters remain, or allow CJK hashtags; drop the `todo` flag.
