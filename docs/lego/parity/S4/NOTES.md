# S4 — lighter first load: fewer script bytes and fewer font files (same look)

الخلاصة (للمالك): هاد المجلد بيحكي كم ياخد كل تاب من الأربعة ليفتح ويصير يرد على اللمس على موبايل بطيء مُحاكى، قبل وبعد الشغل. هاي الخطوة الأولى بس: أداة القياس (`scripts/page-load-check.ts`) وأرقام «قبل» — ما تغيّر ولا شي بالموقع.

## The measurement (`scripts/page-load-check.ts`)

```
MB_EMAIL=… MB_PASSWORD=… npx tsx scripts/page-load-check.ts <base-url> <out-dir> [--runs=3] [--timeline] [--theme=zaki|zaki-dark] [--sw] [--label=baseline]
```

Slow phone: Playwright chromium (SwiftShader WebGL), 390×844 @2, CDP `Network.emulateNetworkConditions` 1.6 Mbps down / 750 kbps up / 150 ms, `Emulation.setCPUThrottlingRate` 4, a fresh browser context per run (cold cache), the service worker BLOCKED (the emulation does not reach it), 3 runs per address, median. It writes `<out-dir>/page-load-<label>.json` (every run) and `.md` (the table).

Per address and run: FCP, LCP (+ the element), CLS; **JS** (compressed bytes and number of script files that arrived before the page was alive, and in all); **fonts** (files, bytes, names); the document's bytes; **busy** = the main thread's long tasks (> 50 ms) added up from the start to hydration; **TBT-like** = the part of them above 50 ms between FCP and hydration; **hydrated** = the bottom bar's «＋» button got its React props (it can answer a click); **interactive** = the page itself clicks that «＋» the moment it is hydrated and the time is when its sheet (`[role=dialog]`) is in the page (so a lazily loaded sheet pays its own chunk here — an honest TBT/TTI proxy); `/office` also: poster, first 3D frame, full cast (13/13).

Stack (throwaway, nothing of the real site): Postgres 16 in a temp folder (the data folder of S3's stack, copied, with the owner's password reset), `prisma migrate` already applied, `next build` then `next start -p 3324` (production build, **no** `MOCK_MODE`, **no** `AUTH_REQUIRED=0`), the owner made by the real login, 27 starter systems and 13 desks (7 with a 3D model). The harness signs in through `POST /api/auth/login` (`MB_EMAIL` / `MB_PASSWORD`) or takes the cookie (`MB_SESSION`). The machine has 4 cores: nothing else runs during a measurement.

## BASELINE (origin/main at c8d20eb, before any change) — slow phone, service worker blocked, median of 3

| metric | /office | /tasks | /rules | /dashboard | /tasks?v=timeline |
|---|---|---|---|---|---|
| FCP (ms) | 1564 | 1436 | 1520 | 1448 | 1456 |
| LCP (ms) | 1564 (poster) | 1436 (h1) | 1520 | 1448 | 1456 (h1) |
| hydrated — the bar answers (ms) | 4623 | 4185 | 4206 | 4123 | 4192 |
| interactive — first «＋» click answered (ms) | 4975 | 4382 | 4407 | 4422 | 4443 |
| main thread busy until hydrated (ms) | 677 | 513 | 568 | 647 | 583 |
| TBT-like (ms) | 388 | 297 | 284 | 391 | 374 |
| JS until hydrated (KB gz / files) | 401 / 27 | 328 / 25 | 341 / 24 | 368 / 26 | 328 / 25 |
| JS in all (KB gz / files) | 683 / 32 | 328 / 25 | 341 / 24 | 368 / 26 | 328 / 25 |
| fonts (files / KB) | 12 / 315 | 12 / 315 | 12 / 315 | 12 / 315 | 12 / 315 |
| document (KB gz) | 89 | 76 | 79 | 54 | 76 |
| CLS | 0 | 0 | 0.006 | 0.001 | 0 |

/office: poster 1564 ms · first 3D frame 8800 ms · full cast 12577 ms. Raw runs: `page-load-baseline.json`.

Reading: the time from FCP (≈ 1.5 s) to hydration (≈ 4.1–4.6 s) is mostly the line, not the CPU (the main thread is busy ≈ 0.5–0.7 s): at 1.6 Mbps (≈ 200 KB/s) the 330–400 KB of scripts and the 315 KB of fonts that share the line take ≈ 3.2 s together. So the levers are bytes: fewer script bytes before hydration and fewer font files.


## ITEM 1 — «lighter scripts on first load» (PR S4a)

الخلاصة (للمالك): الصفحة بتصير تردّ على اللمس أبكر بحوالي 0.3–0.4 ثانية على الموبايل البطيء، لأن السكربتات اللي بتنزل قبل ما الصفحة تصحى نقصت 75–90 KB (ضغط gzip) بكل تاب. شو اللي شالناه: المساعد وصندوق البحث ولوحة تخصيص اللوحات ما بينزلوا إلا لما حدا يطلبهم، وكذلك ورقة «مهمة جديدة» وجولة «فرجيني». الشكل والسلوك نفسهم (أول ضغطة على أي منهم بتنزّل ملفه ثواني قليلة على النت البطيء، وبعدين شغّال متل قبل).

### What was in the first script (source-map analysis of a production build, `productionBrowserSourceMaps` on a throwaway local build, not committed; gzip KB, route /tasks before)

| piece | KB gz | why it was there |
|---|---|---|
| Next + React runtime | ≈ 134 | fixed |
| `zod` | 30 | pieces / recipes / workflow / lego-push / rules-v2 / week schemas reached by constants and small functions living beside them, and by the assistant, the new-task sheet and the panel for the boards |
| `decimal.js` | 12 | `currency.ts` (the money math) reached for `mergeMissing` / `missingRateText` by `numbers.ts`, `compare.ts`, `ads-table.ts`… |
| the assistant + its cards + the draft readers (`job-draft`, `recipes`, `workflow`, `pieces`) | ≈ 25 | `Consultant` mounted by the layout on every page |
| the panel for the team's boards and fields | 5 | `EditPanel` mounted by the layout on every page |
| the search box, the tour's `driver.js` style sheets | ≈ 3 + 2 css | `CommandPalette` and `TourListener` |
| the «مهمة جديدة» sheet (sentence reader, templates, `job-draft`) | ≈ 9 | `NewTaskSheet` in the tasks screen |
| react-query, lucide, radix dialog, tailwind-merge, the screens' own code | ≈ 11 + 4–10 + 7 + 6.5 + screens | needed at first paint (not touched) |

### What was done

- **Three boxes that open on a tap are loaded on the first ask** (`src/components/shell/lazy-shell.tsx`): the assistant (`مساعد` in «⋯»), the search box («بحث» in «⋯» or Ctrl/⌘ + K — the browser's own Ctrl+K is still stopped at once) and the panel for the team's boards and fields (`تخصيص اللوحات والحقول`, kept after the first open so it closes with its own motion). Each is a small listener now; the first ask is not lost: when the real box is in the page the same event is sent again (`Replay`). The event names are in `src/components/shell/events.ts` (the lego copy is held equal by `tests/lego-shell.test.ts`).
- **The tour (`driver.js` + its two style sheets) is its own module** (`tour-run.ts`, loaded by `runTour`); the two style sheets are no longer in the first CSS of every page.
- **«مهمة جديدة» sheet**: `next/dynamic` in the tasks screen, drawn from the first tap (`src/lego/sheets/lazy.ts` `useOpenedOnce`: kept after).
- **`zod` and `decimal.js` out of the screens' client code**: the small parts were moved to files of their own and the old files say them again (no importer outside the screens changed behaviour): `workflow-pure.ts` (the words, the statuses, `stepOrder`, the run states) · `assignee.ts` · `watch-metrics.ts` · `missing-currencies.ts` · `ads-levels.ts` · `goal-enums.ts` · `rule-segs.ts` · `rules-v2-text.ts` (the sentences, the missing numbers, the break-even) · `refuse-private.ts`; `weekdayOf` moved to `dates.ts`. `tests/first-load-weight.test.ts` holds the walls (the files a screen takes reach neither library; the layout does not import the three boxes; the old files re-export the very same values).
- Looked at and **not** done: the engine warm-up of the office (`warmWorld()` at module evaluation) stays — moving it after hydration was measured: hydration did not move (4373 vs 4347 ms) and the first 3D frame got 1.8 s later (10386 vs 8564, median of 3), so the early request is the better one; the inline icon sprite (47 KB raw / 14.7 KB gz in every document, 248 symbols): moving it to a cached `<use href="/sprite.svg#i-x">` asset would save ≈ 15 KB of the document per visit, but an external `<use>` paints no icon until the file is there (and the bottom bar and every button are icons at first paint) — rendering parity is not kept, so not done; react-query (11.6 KB) is used by the bell in the shell on every route; the radix dialog is used by the full-stop button (a stop must open at once); `humaaans.ts` (33 KB gz, the people of the office stations) is drawn at first paint; `optimizePackageImports` for lucide-react is already on by default in Next 16 (named imports only).

### Before → after (slow phone, service worker blocked, median of 3; `page-load-baseline.*` and `page-load-after-js.*`)

| | /office | /tasks | /rules | /dashboard | /tasks?v=timeline |
|---|---|---|---|---|---|
| JS before hydration, KB gz / files — before | 401 / 27 | 328 / 25 | 341 / 24 | 368 / 26 | 328 / 25 |
| — after | **324 / 23** | **236 / 19** | **266 / 20** | **290 / 21** | **236 / 19** |
| hydrated (ms) — before → after | 4623 → **4280** | 4185 → **3826** | 4206 → **3875** | 4123 → **3925** | 4192 → **3813** |
| interactive, first «＋» click answered (ms) | 4975 → **4526** | 4382 → **4032** | 4407 → **4088** | 4422 → **4116** | 4443 → **4017** |
| main thread busy until hydrated (ms) | 677 → 613 | 513 → 416 | 568 → 504 | 647 → 495 | 583 → 407 |
| TBT-like (ms) | 388 → 309 | 297 → 250 | 284 → 245 | 391 → 256 | 374 → 249 |
| FCP / LCP (ms) | 1564 → 1596 | 1436 → 1428 | 1520 → 1548 | 1448 → 1404 | 1456 → 1424 |

/office: first 3D frame 8800 → **8400** ms, full cast 12577 → **12048** ms (poster 1564 → 1596, the same picture). FCP/LCP did not move (the first paint waits for the document and its CSS, not the scripts).

### Look check

`scripts/parity-diff.ts` (the mockup next to the site's harness, dev server `MOCK_MODE=1`, 2 % gate) gives the **same numbers with and without this change** (run on origin/main at c8d20eb and on this branch): rules 0.04 / 0.03 %, builder 1.23 %, tasks 47.91 / 49.32 % (the tasks screen's height differs from the mockup's by 133 px in both — a gap that was already there, not this change's), office 0.34 % on the theme that rendered and ≈ 33 % on the other theme (the 3D/canvas frame lands differently from run to run: on main it is the light office that fails, on this branch the dark one). Nothing moved. The tabs were also opened by hand on the production build with Playwright and each box tried: «⋯ → المساعد» (the sheet with «اشرح لي هالشاشة»), «⋯ → بحث» and Ctrl+K (the search box), «شو هاي الصفحة؟ → فرجيني» (the tour with its style sheet), «مهمة جديدة» (the sentence box), «تخصيص اللوحات والحقول» (the panel; it closes with Esc) — all open on the first tap, no console error.
