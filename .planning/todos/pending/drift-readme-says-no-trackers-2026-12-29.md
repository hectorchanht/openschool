# README says "no trackers", but the page sends events to PostHog

Severity: high. Source: `.planning/audits/drift-2026-12-29.md` D2, checked at `127a78b`.

The claim was true at `8260ec1` (2026-11-24). `2d267c3` added PostHog six days later and left the README alone; `4908ee4` (2026-12-27) then translated the false claim into the Chinese README.

## Evidence
`README.md:9` (沒有 tracker); `README.en.md:9` ("no trackers"); `index.html:430-431` (PostHog key and host); `index.html:612-613` (`DA.init`, `pageview`)

## Do
Say what is true, in both languages: anonymous analytics (PostHog), no cookies, honours Do Not Track. Fix the analytics copy first, so the new wording is accurate.
