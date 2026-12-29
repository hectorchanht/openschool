# Dead code and small mismatches

Severity: low. Source: `.planning/audits/drift-2026-12-29.md` D10, checked at `127a78b`.

(a) CSS for `.headlinks`, `.footbrand` and `.small` has had no element since `e6bb82f` moved the header and footer to Dawn Chrome. (b) The `cta_click` tracker looks for `data-cta`, which no element has ever had, so that event never fires. (c) The roadmap says seven halls; the page and README list six. (d) Today's Gain is 今日收穫 on the page and in posts but 今日所得 in the Chinese README. (e) `dawn-chrome.json`, a build input, is on the public allowlist and answers 200 live; it holds no secrets.

## Evidence
(a) `index.html:35-37`, `:78-80`; (b) `index.html:617-618`; (c) `index.html:310`, `:315` against `README.md:10`; (d) `README.md:12` against `index.html:138`, `social/lib.mjs:83`; (e) `_routes.json:10`

## Do
Delete (a); add `data-cta` to the main buttons or delete (b); choose one number and one name for (c) and (d); for (e), set it `private` in `dawn-publish.json` and run the shared tool's `sync`.
