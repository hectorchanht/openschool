# The page has no analytics opt-out control, though its comment says it does

Severity: high. Source: `.planning/audits/drift-2026-12-29.md` D3, checked at `127a78b`.

`DA.setOptOut` works and is tested, but nothing on the page calls it. A visitor can opt out only through Do Not Track or by editing localStorage.

## Evidence
`index.html:408` ("opt-out in footer/settings"); `index.html:424`; `setOptOut` appears only at its definition and export (`index.html:586`, `:603`); the footer props in `dawn-chrome.json` have no such link

## Do
Add an opt-out control to the footer through `dawn-chrome.json`, bilingual, wired to `DA.setOptOut`, with a page test that clicks it.
