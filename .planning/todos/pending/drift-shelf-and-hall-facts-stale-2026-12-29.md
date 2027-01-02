# Shelf and hall facts no longer match the sites they link to

Severity: high. Source: `.planning/audits/drift-2026-12-29.md` D4, checked at `127a78b`.

Rendered in headless Chrome on 2026-12-29. OpenLaw: the shelf says 8 cards, the site says 18. OpenHealth: the shelf says 8, the site says 21. OpenTriad: the shelf says 69 cards and "Open the packs", but the linked page shows no cards and says "first release in preparation". OpenLanguage: the hall card says "Founding edition live", the site says "first release in build". OpenPaper: the shelf says every paper is full text; its page also lists eight third-party papers as cards, and the one opened (`/papers/fusion-lh-threshold`) is a plain-language summary, not the paper. OpenBible (10) matches; the OpenInsurance count was not confirmed either way. The social drafts copy this text, so a wrong shelf fact becomes a wrong post.

## Evidence
`index.html:210-257` (shelf cards), `index.html:163-168` (OpenLanguage hall); `README.md:10-11`; `README.en.md:10-11` ("true live status", "OpenLaw 8; OpenHealth 8")

## Do
Correct the cards and both READMEs, then run `node social/stamp.mjs`. Prefer wording without counts, or read the counts from the halls, because the halls grow without telling this repo.
