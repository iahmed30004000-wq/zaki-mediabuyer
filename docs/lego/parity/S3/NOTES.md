# S3 — the office shows a light picture at once, the 3D map comes in after

الخلاصة (للمالك): أول شي بيشوفه الزائر بالمكتب هو **صورة خفيفة للمكتب الفاضي** (9 KB) بتنرسم مع أول رسمة للصفحة (≈1.6 ث على موبايل بطيء مُحاكى)، وبتضل لحد ما العالم 3D يرسم أول إطار، وبعدين بتخفت (220 مللي ثانية) وبتنشال. ما في قفزة بالصفحة (CLS من 0.296 إلى 0). وطلعنا كمان 3.5 ث من أول إطار 3D (11.4 → 7.6 ث) و5.5 ث من الطاقم الكامل (16.9 → 11.4 ث).

## What was built

| piece | where |
|---|---|
| the poster, drawn from the real 3D scene (default camera, zoom 1.75, empty home office: no desks, no characters, no names, no rooms) light + dark, 760×1120 WebP, **9.0 KB / 9.7 KB** | `public/world/poster-{light,dark}.webp`, made by `scripts/world-poster.ts` through the dev page `/dev/poster` |
| pure part: which picture (`mb_theme` cookie on the server, `html.dark` class in the browser, light by default), the three states `shown → fading → gone` (reduced motion: `shown → gone`) | `src/components/ui/world/poster.ts` |
| the `<img>` (size written, `fetchPriority="high"`, Arabic alt, `object-fit: cover`, opacity-only fade ≤ 250 ms), the stand-in the server writes into the first HTML, the hook for the three states | `src/components/ui/world/world-poster.tsx` |
| the map box is the same box for the stand-in and the 3D world (`MAP_BOX_CLASS`), the picture is its first child, the hint «عم نجهّز المكتب…» is a small non-blocking pill over it | `world-3d.tsx` |
| the office page reads the theme cookie with `cookies()` and tells the client part which picture | `src/app/(app)/office/page.tsx`, `office-live.tsx` |
| the answer's HEADER asks for the picture at once (`Link: …; rel=preload; as=image; fetchpriority=high`, dark on a dark cookie, light otherwise) | `next.config.mjs` (`POSTER_PRELOAD_RULES`) |
| the measurement | `scripts/world-poster-check.ts` |
| tests (the cookie → variant, the state machine, the markup, the two files, the header rules) | `tests/world-poster.test.ts` |

No WebGL → the flat fallback as before, no picture. `prefers-reduced-motion` → instant swap, no transition.

## How it was measured

Production build (`next build && next start`, no `MOCK_MODE`, no `AUTH_REQUIRED=0`) against a throwaway Postgres 16 in a temp folder, the first owner made by the real login, 27 starter systems and 13 desks (7 of them wearing a 3D model). Playwright chromium with SwiftShader WebGL, 390×844 @2, CDP `Network.emulateNetworkConditions` 1.6 Mbps down / 150 ms, `Emulation.setCPUThrottlingRate` 4, a fresh browser per run (cold cache), 3 runs, median. `npx tsx scripts/world-poster-check.ts <url> --runs=3 --marks [--sw] [--theme=zaki-dark] [--shots=<dir>]` re-runs it (cookie in `MB_SESSION`).

The site's service worker answers `/_next/static/*` itself and the CDP network emulation does not reach it, so with it on (the QA audit's setting) the scripts of the page are free after the first seconds. Both settings are reported; the **service worker blocked** one is the honest one (a real phone pays for those files).

### Before → after (medians of 3 runs, ms from the start of the navigation)

| | before | after | change |
|---|---|---|---|
| **(a) poster painted** (LCP = the poster) | — (no picture; the box is empty) | **1568** | the first paint of the map box; FCP 1648 → 1568 |
| **(b) first 3D frame** (canvas in the box) | 11378 | **7632** | **−3746 (−33 %)** |
| the picture starts fading | — | 7647 | 15 ms after the first frame |
| the picture is gone from the page | — | 9449 | |
| **(c) full cast** (13/13 characters) | 16878 | **11351** | **−5527 (−33 %)** |
| layout shift up to the full cast (CLS) | 0.296 | **0** | the old «عم نجهّز…» line was replaced by a 560 px box |

Same, with the service worker allowed (as the QA audit): first frame **8563 → 6411**, full cast **18281 → 10464**, poster 1556.

Runs, service worker blocked — before: first frame 11690 / 11378 / 11065, cast 21142 / 16784 / 16878 · after: first frame 7645 / 7570 / 7632, cast 11351 / 11216 / 11385, poster 1608 / 1564 / 1568 (measured on the rebased code that is merged; the runs before the rebase gave first frame 7857, cast 11928).

### Where the saving came from (cumulative builds, service worker blocked, medians)

| build | poster | first frame | fade starts | full cast |
|---|---|---|---|---|
| before | — | 11378 | — | 16878 |
| + poster in the first HTML (img only) | 2440 | 11194 | (late) | 16390 |
| + `Link` header · warm the map's two scripts · model files after the engine chunk | 1720 | 9103 | 13381 | 17133 |
| + the fade committed in the first-frame turn (`flushSync`) · the rest of the build waits one animation frame · props in small turns | 1588 | 8873 | 9055 | 13923 |
| + the rooms of the street built after the first frame, in small turns | 1596 | 7742 | 7753 | 12663 |
| + the office's own screens kept in the first frame (the TV is painted when the map shows, no blue plate) | 1564 | 7857 | 7865 | 11928 |

1. **Poster in the first HTML** — the `loading` stand-in of the `dynamic(ssr:false)` import is rendered on the server (it is in the document). Alone it painted at 2.4 s: the document reaches the `<img>` late (the markup before it is 190 KB) and the file then shared the line with 12 font files.
2. **`Link: rel=preload` in the answer's header** (≈ −0.7 s): the file is requested with the first bytes of the document instead of when the parser reaches the `<img>`. Poster 2440 → 1588–1720 ms = the first paint.
3. **`warmWorld()`** (`world/warm.ts`) asks for the map's shell and the 3D engine (≈ 210 KB gz) when the page's own script is read; before, they were asked for only after hydration (6.1 s) and then shared the line with the five model files (`preload` in render). The engine chunk came down in 0.8 s instead of 3.0 s: **import −2.3 s**, first frame −2.1 s.
4. **The people's model files** are asked for when the engine chunk is here (`preload` moved from render to after the import), not while it is on its way.
5. **The fade is committed in the first-frame turn** (`flushSync` in `World3D`, the state derived while rendering, not in an effect), and the later modules start one animation frame after the first frame, not in the same breath: before, the picture would have stayed 3–4 s over a map that was already drawn (the fade started at 12.7 s, 9 s... after the frame). Now **11 ms** after.
6. **`rooms` moved to the later modules** (the first frame is the office; the street is off-screen at the default camera) and built room by room with `await` between turns of more than 12 ms (same for `room-props`). **−1.1 s** on the first frame (the office's screens stay in the first frame, so the TV and the monitors of the office are already painted when the picture fades; a room's own screen is painted as soon as the room is there); the host now runs the later modules one after the other (each waits for the one before). A fast machine builds in one turn as before. The result after load is identical: a pixel comparison of the zoomed-out street before/after (285 of 329 160 pixels differ, the clock) and the same 13/13 cast.

The world's own notes (`performance.mark("world:…")`, in `marks.ts`; visible in devtools and printed by `--marks`) show where the first frame's time goes now (service worker blocked, ms from the navigation): page alive (hydration) ≈ **6000–6300** → engine chunk in **+690** → environment +134 → home office +128 → people stand-ins +104 → first render +308 → **7632–7857**.

### What is left and why the first frame is not under 2 s

6.3 s of the 7.9 s is the page itself becoming alive (≈ 600 KB of the app's scripts and 12 font files, 300 KB at high priority, over 1.6 Mbps, then hydration at CPU ×4) — the shell and the global fonts are not S3's. The map's own work is now ≈ 1.5 s. That is why the **picture** is what the visitor sees from 1.6 s. What would still help (not done, outside S3): fewer/lighter font files at high priority on the first screen, a lighter first script for `/office`.

`/dev/poster` is a dev page (owner only, 404 on a production site with the demo off like every `/dev/*`), used only by `scripts/world-poster.ts`.

## Screenshots (390×844 @2, slow phone)
- `before/at-1.8s-light.png` — what the visitor sees at 1.8 s before: the box is empty.
- `after/at-1.8s-light.png` · `after/at-1.8s-dark.png` — the picture at 1.8 s.
- `after/at-end-light.png` · `after/at-end-dark.png` — the live 3D at the end (scrolled so the map is whole in the window).
- `before/at-end-light.png` — the live 3D at the end, before.

The picture is the home office seen at the default camera: the live map shows the same scene (pixel-compared side by side, same sign, TV, rug and desk) with the characters on the rug.
