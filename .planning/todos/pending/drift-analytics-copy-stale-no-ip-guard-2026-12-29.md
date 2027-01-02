# Inlined analytics module is an old copy that lacks the IP guardrail

Severity: high. Source: `.planning/audits/drift-2026-12-29.md` D1, checked at `127a78b`.

`index.html:410-607` carries Dawn Analytics `$lib_version` 1.1.0. The canonical module (`dawn-analytics` repo, `browser/dawn-analytics.js`) is 1.5.0, and its header says to inline it byte for byte. Since v1.2.0 every event sets `$ip:'0.0.0.0'`, `$geoip_disable:true` and `$process_person_profile:false`; this copy sends none of them, so PostHog receives the visitor's IP with each event. It also still sends `duration_bucket` where the standard now asks for `duration_s`. The live page has the same copy. Not checked: what the PostHog project setting does with the IP.

## Evidence
`index.html:410` ("SINGLE SOURCE, do not fork"); `index.html:484-496` (`baseProps`, no `$ip`); `node <dawn-analytics>/scripts/check-inline.mjs index.html` exits 1, "stale or edited copy ($lib_version 1.1.0)"; added by `2d267c3` (2026-11-30), never updated

## Do
Reuse `browser/dawn-analytics.js` from the `dawn-analytics` repo unchanged, keep the site's own `DA.init` block, and add `check-inline.mjs` to CI so the copy cannot fall behind again. `test/page.test.mjs` must stay green.

## Added by the coverage pass, 2026-12-29
The same old copy never sends `session_end`: `endSession()` disables the module before `flush()`. Both faults are pinned as `todo` tests in `test/page.test.mjs`; both pass with the canonical 1.5.0 module. Drop the flags with the fix.
