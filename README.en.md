# OpenSchool

**[繁體中文](README.md) | [English](README.en.md)**

OpenSchool is the one front door of Dawn's Open* halls — a school whose product is the joy of gaining knowledge. Ship at the beginning; the canon keeps filling forever.

Live: https://openschool.dawnstudio.app/

Hub v1 (2026-11-29) — a Dawn Studio product. Single static page, no trackers. The hub now carries:
- **The Halls** — a directory of the six charter halls with their true live status (OpenTeacher + OpenPaper are real apps; OpenLanguage, OpenLaw, OpenHealth, OpenBible are live founding editions, converting to apps).
- **The Shelf** — the vault's seed canon, shelved: the founding canon collections (OpenTriad 69 cards; OpenPaper full-text papers; OpenLaw 8; OpenHealth 8; OpenBible 10; OpenInsurance 11), the OpenTeacher pedagogy playbook, the door to the OpenMetaphysics lessons, and the canon doors (Dawn Canon, OpenCanon, OpenClassics, OpenBook). Searchable, filterable by hall, EN/繁中.
- **Today's Gain** — one deterministic pick from the shelf per day, so every visit ends with a gain.
- **The path + the fix loop** (2026-11-30) — every shelf card carries a "Something wrong? Report it" link (a prefilled GitHub issue, label `report`), and the `#report` section explains the loop: THINK → DO → FIX → REPEAT.

## Social layer

`social/` turns the shelf into the daily post for Instagram, X and TikTok (text + a watermarked vertical short), modelled on realufo.org's fan-out. Every draft carries its source link and the report path and is held until approved; nothing posts on its own. See [`social/README.md`](social/README.md). Tests: `node --test test/*.test.mjs`.

App icons: `node scripts/build-icons.mjs` draws them; `node --test test/icons.test.mjs` (CI on every push) checks the committed pixels: one field to the edge, mark inside the crop circle.
