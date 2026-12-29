# Every report link asks for a `report` label that the repo does not have

Severity: medium. Source: `.planning/audits/drift-2026-12-29.md` D5, checked at `127a78b`.

GitHub ignores an unknown label in a new-issue link, so reports would arrive unlabelled and a search by `label:report` would find nothing. The repo has no issues yet, so nothing has been lost. GitHub also applies URL labels only for people with permission to label, so public reports will probably stay unlabelled even once the label exists.

## Evidence
`social/lib.mjs:89` (`labels=report`); `README.md:13`; `README.en.md:13`; `social/README.md` (Reportable rule); GitHub API `GET /repos/hectorchanht/openschool/labels/report` returns 404

## Do
Create the label, and use an issue template (`.github/ISSUE_TEMPLATE/`) that sets it, which works for every reporter.
