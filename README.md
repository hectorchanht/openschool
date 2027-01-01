# OpenSchool

**[繁體中文](README.md) | [English](README.en.md)**

OpenSchool 是 Dawn 各個 Open* 學堂的唯一正門：這所學校的產品，就是獲得知識的喜悅。一開始就上線；典藏則永遠持續增添。

網站：https://openschool.dawnstudio.app/

Hub v1（2026-11-29），Dawn Studio 產品。單一靜態頁面，沒有 tracker。Hub 現有內容：
- **學堂（The Halls）**：六個創校學堂的目錄，附各自真實的上線狀態（OpenTeacher 及 OpenPaper 是真正的 app；OpenLanguage、OpenLaw、OpenHealth、OpenBible 是已上線的創始版，正轉為 app）。
- **書架（The Shelf）**：vault 的種子典藏，已上架：各創始典藏系列（OpenTriad 69 張卡；OpenPaper 論文全文；OpenLaw 8；OpenHealth 8；OpenBible 10；OpenInsurance 11）、OpenTeacher 教學法 playbook、通往 OpenMetaphysics 各課的門，以及各典藏入口（Dawn Canon、OpenCanon、OpenClassics、OpenBook）。可搜尋，可按學堂篩選，EN/繁中。
- **今日所得（Today's Gain）**：每日從書架以 deterministic 方式選出一項，讓每次到訪都有所得。
- **學習路徑 + 修正循環**（2026-11-30）：書架每張卡均有「Something wrong? Report it」連結（預先填好的 GitHub issue，label 為 `report`），`#report` 一節則解釋整個循環：THINK → DO → FIX → REPEAT。

## 社交層

`social/` 把書架內容變成 Instagram、X 及 TikTok 的每日帖文（文字 + 有浮水印的直向短片），做法參照 realufo.org 的 fan-out。每份草稿均附來源連結及回報途徑，並會暫存至獲批為止；不會自行發佈任何內容。見 [`social/README.md`](social/README.md)。測試：`node --test test/*.test.mjs`。

App icon：`node scripts/build-icons.mjs` 負責繪製；`node --test test/icons.test.mjs`（每次 push 由 CI 執行）檢查已 commit 的像素：同一底色鋪滿至邊緣，標誌位於裁切圓形之內。
