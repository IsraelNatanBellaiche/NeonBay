# NEON BAY · מפרץ ניאון — 3.0 ULTIMATE REALITY

משחק מאת ישראל בלעיש.

- `dist/index.html` — המשחק המלא בקובץ יחיד (זה הקובץ שפורסם). פותחים בדפדפן או מעלים כ-`index.html` לכל אירוח סטטי (GitHub Pages וכו').
- קוד המקור: `src/` (JavaScript ו-CSS), `assets/author.jpg`, `src/assets/humans.bin` (חבילת האנשים), `build.mjs`.

בנייה מחדש: `npm ci` ואז `node build.mjs` → `dist/neon-bay.html` (`--dev` לגרסה לא מכווצת).
בדיקות: `tools/*.mjs` (Playwright + Chromium). צינור הדמויות: `tools/humans/`.

נכסי צד שלישי: דמויות MakeHuman (CC0) דרך ara3d (MIT); three.js (MIT); meshoptimizer (MIT); גופן Rubik (OFL).
The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.
