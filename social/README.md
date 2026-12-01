# OpenSchool social layer — the path to the knowledge

> Knowledge nobody can reach is an island — "like Australia: if you don't have a boat or a flight, you cannot go." (the founder, 2026-11-21)

OpenSchool ships with its path to people: Instagram, X and TikTok, text posts and short videos, modelled on realufo.org's social fan-out. The content source is the canon itself: the shelf in `../index.html` is the single source, and each day's post is the page's own **Today's Gain** (the same day rule).

## What runs

| Step | Command | Output |
|---|---|---|
| Build the drafts | `node social/build.mjs [--date YYYY-MM-DD] [--days N]` | `social/out/queue/<date>.json`: 6 drafts (X, Instagram, TikTok × EN, 繁中) |
| Render the media | add `--render` (needs `ffmpeg`) | `social/out/media/`: X card 1200×675, IG still 1080×1350, vertical short 1080×1920 (8 s), watermark `openschool.dawnstudio.app · <hall>` bottom-centre |
| Publish gate | `node social/publish.mjs social/out/queue/<date>.json` | `HOLD <id>: <reason>` or `SENT <id>` |
| Stamp report links | `node social/stamp.mjs` | every shelf card gets its prefilled "Something wrong? Report it" link |
| Tests | `node --test test/*.test.mjs` | failing-if-broken checks on every seam below |

The `social` GitHub Actions workflow runs the tests on every push, and daily at 06:15 UTC (and on each push to `main`) it builds and renders that day's drafts and uploads them as a workflow artifact for review. It never posts.

## Rules wired into the code

- **PUBLISH RULE.** Every draft is created `status: "draft"`, `approval: { by: null }`. `canPublish()` sends a draft only when `status` is `"approved"`, `approval.by` is `"hector"` (the founder) with a timestamp, the text still carries its source link and the report path, the channel's adapter is wired, and the channel's token is set. Drafts stay verbatim until approved. `social/out/` is git-ignored, so a draft cannot go live by being committed to the site.
- **Curated and sourced.** Each post carries the link to the hall it came from (`source`). The body is clipped to fit a channel; the link, the report path and the tags never are.
- **Reportable (the fix loop).** Every post says "Something wrong? Tell us: openschool.dawnstudio.app/#report". Every shelf card has a prefilled GitHub issue link (label `report`). Dawn reads the reports, fixes them in the open and ships the fix: THINK → DO → FIX → REPEAT.
- **Cadence.** One post a day per platform per language, the cadence chosen for RealUFO (2026-11-01).

## Not wired yet (and why)

- **Channel accounts and adapters.** `ADAPTERS` in `lib.mjs` is empty, and `TOKEN_ENV` names the credentials each one will need (`OPENSCHOOL_X_TOKEN`, `OPENSCHOOL_IG_TOKEN`, `OPENSCHOOL_TIKTOK_TOKEN`). Opening the OpenSchool accounts on Instagram, X and TikTok and granting their tokens is the founder's call; until then even an approved draft is held with `adapter-not-wired`. RealUFO's adapters (`worker/lib/social/{meta,tiktok}.ts` and the X bot) are the template to port.
- **Approval surface.** Drafts reach review as the workflow artifact. Approving one means setting `status: "approved"` and `approval: { by: "hector", at: <ISO time> }` in its queue file.
