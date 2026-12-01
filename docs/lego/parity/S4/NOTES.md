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
