# Publish gate passes a draft whose text lost its source link

Severity: medium. Source: `.planning/audits/drift-2026-12-29.md` D6, checked at `127a78b`.

The README says the gate requires that "the text still carries its source link and the report path". The code checks that `draft.source` is set and that the text has the report path, not that the text has the link. Harmless while no adapter is wired; it must be fixed before the first one is.

## Evidence
`social/lib.mjs:148` (`!draft.source || ... !draft.text.includes(REPORT_PATH)`); `social/README.md` (PUBLISH RULE); pinned as a `todo` test in `test/cli.test.mjs`

## Do
Also require `draft.text.includes(draft.source)`; drop the `todo` flag from the test.
