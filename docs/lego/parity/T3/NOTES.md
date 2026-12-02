# T3 — the office's map starts before React wakes up (target «first 3D frame under 3 s»)

الخلاصة (للمالك): أول إطار 3D حقيقي بالمكتب على الموبايل البطيء المُحاكى (1.6 ميغابت، معالج ×4) نزل من **4.7 ثانية إلى 2.9 ثانية** (قياس لحظة ظهور الكانفاس فعلياً؛ بالقياس القديم 5.5 → 3.7 ث). الفكرة: الصفحة كانت تبني الخريطة بعد ما React يصحى (3–4 ث)؛ هلق السيرفر بيكتب بالصفحة الأولى صندوق الخريطة (مع الصورة الخفيفة) ومعها سكربت صغير بيشغّل المحرّك فوراً ويبني الخريطة قبل ما سكربتات الصفحة توصل، ولما React يصحى «بيستلم» الخريطة الشغّالة (ما بيبني ثانية). الشكل ما تغيّر (الفرق بين الصورتين صفر خارج أماكن حركة الناس) والسلوك نفسه (اللمس، الكاميرا، الانقطاع، الشخصيات، تلاشي الصورة، الحركة المخفّفة، التوقف بالخلفية، سقف الدقة، الخريطة المسطّحة بلا WebGL). **الثمن**: الصفحة بتصير تردّ على اللمس أبطأ حوالي 0.85 ثانية (3.2 → 4.0 ث) وأول رسمة (الصورة) أبطأ حوالي 0.3 ث، لأن المحرّك (185 KB) بينزل قبل سكربتات الصفحة (قرابة 165 KB لازم يعدّوا الخط قبلها). التابات التانية (المهام · القواعد · لوحة التحكم) ما تغيّرت.

What this PR is: **T3a**, «a small /office-specific shell so the map starts before React hydrates». Measured with `scripts/page-load-check.ts` (PR #174) only, slow phone (CDP 1.6 Mbps / 150 ms RTT, CPU × 4, 390×844 @2, SwiftShader WebGL), production build + throwaway Postgres 16 + the real login, service worker blocked, fresh browser per run, median of 3.
Outcome: first 3D frame (the real WebGL canvas drew its first frame of the world, the harness's mutation-observer metric) **4736 → 2935 ms (−1.8 s)**; the old poll reads it **5503 → 3656 ms**. Under 3 s in the official 3-run median (2935 ms; runs 2745 / 2935 / 2953), but with a thin margin: across the four measuring sessions of this work the 3-run medians were 2982 · 3057 · 2935 ms and one 5-run median 2847 ms (14 runs: 2584 … 3072 ms, 11 of 14 under 3 s). See «the floor» below for why it does not go much lower on this line.

## What was built

| piece | where |
|---|---|
| **the island**: the map box (poster, hint, the snapshot as JSON, and a ≈1 KB inline module script) written by the server as plain markup into `/office`'s first HTML; React renders it with `dangerouslySetInnerHTML` (opaque to React: it never reads or rewrites what is inside, so hydration cannot wipe the canvas) and the markup is made once per mount and never changes. The pure parts: the markup, the JSON escape (`<`, `>`, `&`, U+2028/9 never appear), the bootstrap script text, `adoptable()`, the poster's DOM cross-fade | `src/components/ui/world/island.ts` |
| **the engine as a standalone ES module** (no React, no Next): three.js from its per-file sources + the host + the modules, bundled by esbuild into content-hashed files under `public/world/engine/` by `npm run build`'s `prebuild` step; four files before the first frame (28.8 + 80.0 + 31.2 + 42.0 KB gz = 182 KB) and one (the people's model loader, 21.8 KB) asked for after it; `manifest.json` names them. The folder is not in git. Guards: the build stops on React or Next inside the bundle and on a first-frame file over 90 KB gz | `scripts/world-engine-build.mjs` (+ `.d.mts`), `scripts/world-engine-react-shim.mjs` (lucide's icons only need `createElement`/`forwardRef`: a 20-line stand-in, not React) |
| the engine's door `startWorld(node, snapshot, registry, { hold })`: the no-WebGL decision, the lettering's face, the host, the first frame, the poster's fade, the resize watcher; it writes what it did on `window.__mbWorld` | `src/components/ui/world/engine.ts` |
| the host is built in three steps — `prepare()` (the whole scene, no renderer: modules' `init` + the people's stand-ins), `attach(renderer)` (modules' new `attach` hook: the renderer's settings, pixel ratio, the tab/visibility watcher), `mount()` (canvas in the page, first frame) — so the scene is built **while the renderer's file (80 KB: the shaders and the GL state) is still downloading**. `mount({ hold })` draws the first frame and holds the loop and the later builds until `resume()` | `host.ts`, `types.ts` (`canvas`, `attach`), `modules/{env,camera,perf}.ts` |
| the renderer in a file of its own (`createRenderer(canvas, context?)`) | `webgl-renderer.ts` |
| `World3D` is no longer `dynamic(ssr:false)`: it is server-rendered (the island), and its effect **adopts** the running host (`adoptable`) or, when there is nothing to adopt (a development server, a client-side visit, a failed/late/other-rooms bootstrap), builds its own through the same `startWorld` (the engine file first, the page's own copy of the same code as the last resort) — the old behaviour | `world-3d.tsx`, `warm.ts` |
| the manifest the server reads (no env variable), the `Link` header (`rel=modulepreload; fetchpriority=high` for the entry, the renderer and what they share, after the poster's), the head's `<link rel=modulepreload>` | `engine-manifest.ts`, `src/server/world-engine.ts`, `engine-preload.tsx`, `next.config.mjs` (`engineLinks`, `officePreloadRules`), `office/page.tsx`, `office-live.tsx` |
| tests (pure parts + the bootstrap run against a fake page + the server markup + the engine build into a temp folder) | `tests/world-island.test.ts`, `world-engine-manifest.test.ts`, `world-engine-build.test.ts`, `world-engine-bundle.test.ts` |

How the first frame now goes (slow phone, ms from the navigation): the answer's header asks for the engine's files at 0.2 s → the island's script runs when its part of the HTML is parsed (≈ 0.5 s), asks for the lettering's face and makes the **WebGL context** (≈ 60 ms of GPU-process work that used to sit on the first frame's own time; same attributes three.js asks for itself, held equal by a test against three's source; `setClearAlpha(1)` puts back the one thing the renderer would otherwise have derived differently) → the four first-frame files are in at ≈ 2.1 s → `prepare()` (≈ 0.3 s) → renderer attached → **first frame ≈ 2.9 s**, the picture cross-fades in that very task → the page's scripts arrive and hydrate (≈ 4.0 s) → `World3D` adopts the host, `resume()` starts the loop, the people and the street.
`hold`: after the first frame the loop and the later builds wait for the page (at most 12 s; a touch on the map ends it at once). Without it the world's own work took the main thread from React: hydration was at 9–11 s in the first try, 4.0 s with it.

`<EngineHint />` (T2c, kept on Ahmad's decision): its line in `office-live.tsx` is untouched and it still renders when the standalone engine file is not there (a development server, a build without the step). When the file is there `EnginePreload` takes its place — the same job (the engine in the head, at the first bytes) for the standalone files — because both would download the engine twice (≈ 166 KB more on a slow line). Its constant `warmWorld()` is the same: it does nothing when the first HTML already started the world.

## The byte budget — what had arrived when the first 3D frame was drawn (median run, gz KB)

| | before (main) | after T3a |
|---|---|---|
| the document | 58 | 60 (+2: the snapshot as JSON) |
| CSS | 31 | 31 |
| fonts (Baloo ×2 for the shell, Changa ×2 for the map's lettering) | 118 | 118 |
| the poster | 10 | 10 |
| the page's own scripts | 508 (its 351 + the engine's chunks, which came after hydration) | **57** |
| the engine (4 files, in parallel: 29 + 81 + 32 + 43) | (in the 508) | **185** |
| API / prefetch | 16 | 0 |
| **total** | **742** | **461** |

The floor on this line (1.6 Mbps = 209.7 KB/s + 150 ms): 461 KB = 2.2 s + 0.15 s = **2.35 s** for the bytes alone, then the work that cannot start before them: `prepare()` ≈ 0.3 s, the renderer's code ≈ 0.1 s, the first render ≈ 0.4 s (SwiftShader: software GL, 330–400 ms a frame). The engine's last file lands at 2.1–2.2 s (the line is full from 0.2 s: document, 6 CSS files, 4 fonts, the poster, the engine), the first frame at 2.75–2.95 s. Nothing in the 461 KB is dead weight for the first frame except the 72 KB of the shell's own font, which the root layout preloads on every page (S4), and the document's tail.

## Before → after (all four tabs; slow phone, service worker blocked, median of 3; `page-load-t3a-before.*` → `page-load-t3a-after.*`, the same build and the same stack for both, measured back to back)

| | /office | /tasks | /rules | /dashboard |
|---|---|---|---|---|
| FCP (ms) | 924 → **1256** | 816 → 832 | 928 → 876 | 1128 → 1080 |
| LCP (ms) | 924 → **1256** (the poster) | 816 → 832 | 928 → 876 | 1128 → 1080 |
| hydrated: the bar answers (ms) | 3179 → **4026** | 2401 → 2309 | 3273 → 3281 | 3267 → 3197 |
| interactive: first «＋» answered (ms) | 3240 → **4224** | 2592 → 2768 | 3434 → 3409 | 3722 → 3683 |
| JS before hydration (KB gz / files) | 351 / 25 → **516 / 27** (the engine's 4 files arrive before it) | 236 / 19 → 235 / 18 | 266 / 20 | 233 / 17 |
| JS in all (KB gz / files) | 530 / 30 → 538 / 28 | 236 / 19 | 266 / 20 | 292 / 22 |
| fonts (files / KB) | 4 / 119 | 2 / 73 | 10 / 264 | 10 / 264 |
| document (KB gz) | 58 → 60 | 45 | 48 | 52 → 53 |
| all bytes of the visit (KB) | 1121 → 1132 | 403 → 404 | 627 | 665 → 666 |
| CLS | 0.001 | 0 | 0.006 → 0.017 (the same page-to-page spread as before T3: 0.006 / 0.017 measured on untouched builds) | 0.002 |

The three other tabs did not move (every difference is inside the ± 100–200 ms spread of this machine; their scripts, fonts and documents are the same files). `/rules` CLS 0.017 is the value the untouched build showed in T2's own runs; it is the site's own fonts swapping, not the map.

/office, the map:

| | before | after |
|---|---|---|
| **first 3D frame, the canvas in the box, as the mutation observer sees it** (runs) | **4736** (4736 / 4732 / 4866) | **2935** (2745 / 2935 / 2953) |
| first 3D frame by the old 16 ms poll (the poll reads late by the long task that follows the frame) | 5503 | 3656 |
| the map's own mark `first-frame` | 4734 | 2934 |
| poster painted (LCP) | 924 | 1256 |
| full cast (13/13) | 9279 | 9162 |
| cast over time (middle run) | 0/13 at 5503 · 1/13 at 7759 · 4/13 at 8230 · 13/13 at 9823 | 0/13 at 2534 · 11/13 at 8233 · 13/13 at 8761 |
| first character swapped in (mark `cast-first`) | 6999 | 6933 |
| main thread busy until hydrated (ms) · TBT-like | 432 · 172 | 1853 · 1431 (the map's build now sits before hydration instead of after it: the same CPU, in the other order) |
| long tasks from the first frame to the full cast (count · longest · sum) | 12 · 624 · 3256 | 16 · 716 · 4228 |

Marks (median, ms): engine's files in and `startWorld` begins **2174** → font 2179 → new host 2179 → scene built (`prepare`) 2465 → renderer's code in 2542 → attached 2584 → **first frame 2934** → the page adopts the world 4625 → people start 4653 → rooms of the street 4962.
Before: `startWorld` began at 4104 (hydration: the page alive at ≈ 3.3 s, the map's own chunk then), first frame 4734.

### The cost, and why it is the price and not a defect

`hydrated` +0.85 s and the poster +0.33 s. The page's scripts (≈ 350 KB gz that must all arrive before React can hydrate) and the engine (185 KB) share one line; 185 KB at 209.7 KB/s is 0.88 s, and that is what hydration moved by (+0.85 s). Before T3a the engine's bytes came after hydration; now the map is first and the page second. The poster is 0.33 s later because the engine's first two files share the line with the document and the CSS from 0.2 s. Taps on the page (the bar, the sheets) wait for hydration: ≈ 0.85 s longer on this emulation; taps on the map before hydration do nothing, as before. (Ahmad's decision (2) is the first frame; this is its cost, in numbers.) What was *not* paid: the full cast (same), the other three tabs, the bytes of the visit (+11 KB).

### How it got there, and what was tried and **not** kept (measured on the same harness, medians of 3–5 `rt` probes; the first frame by the map's own mark)

| step / tried | first frame (observer) | verdict |
|---|---|---|
| 1. the bootstrap with the engine as ONE 143 KB file (+ the 29 KB entry), asked for from the first bytes | 4.5 s | it shared the line with 27 other requests and came last (2.9 s for the one file) |
| 2. the engine in several files by the bundler (three.js's renderer with its shaders, the rest of three.js and the entry apart; this needs three.js's per-file sources, because its barrel module pulls the whole library into one shared file) + `hold` | 3.2–3.4 s | kept |
| 3. the scene built before the renderer exists (`prepare` / `attach`) | 2.8–2.95 s (5-run median 2847) | kept: the renderer's file lands at ≈ 2.2 s, the scene is built meanwhile |
| 4. the island's WebGL context made at once (the context's 60 ms and the second check of `hasWebGL` off the first frame's chain) and the renderer's file asked for before the scene is built | ≈ −0.05 s | kept (cheap) |
| the renderer's file `fetchpriority=low` (so the scene's files come first) | 3.1 s | the renderer is the long pole: it got the line last and landed at 2.75 s; reverted |
| the renderer's file asked for after the others (order in the header) | 3.0–3.2 s | reverted |
| the shader library as a fifth file (more streams) | 2.9 s, but the poster at 1.4–1.7 s | no first-frame gain, first paint +0.4 s; reverted |
| `hold` (the loop and the later builds wait for the page) | hydration 9–11 s → 4.0 s | kept; without it the trade above is not acceptable |

Looked at and not done: brotli for the engine's files (≈ −27 KB, ≈ 0.12 s; needs a route in front of the static files or a second copy under another path with a `Content-Encoding` rule: more surface than the gain); lighter first-frame shaders / dropping the sun's shadow map (forbidden by Ahmad's decision); moving the shell's font after the engine (changes every page's first text: not T3's); fewer bytes of three.js (its renderer and shader library are ≈ 125 KB gz of the 185 and are not divisible).

## Look check (the map, production builds before and after, 390 × 844 @2, both themes, motion reduced, the loop stopped after the whole cast is in; `scripts/office-crop-diff.ts`, `crop/`)

| theme | before ↔ after (whole box) | noise (two loads of the same build) | outside the places where the people move |
|---|---|---|---|
| light | 0.258 % (also 0.196 % and 0.335 % in two earlier runs) | 0.249 % / 3.807 % | **0 %** |
| dark | 0.460 % | 0.689 % / 4.258 % | **0 %** |

The whole-box number is the people at another moment of their loop (the noise of the same build against itself is as large); the static scene is identical, pixel for pixel. The noise of the new build against itself is larger than the old one's (3.8 % vs 0.25 %) because the loop now starts when the page adopts the world (the time of hydration varies from load to load) instead of at the first frame, so the people stand in different places from one load to the next at the moment of the photo; it masks 30 % of the box instead of 5 % when the outside-the-people number is taken (still 0 %).
`scripts/parity-diff.ts --only office` (the mockup next to the site, dev server `MOCK_MODE=1`, strict 0.40 %): **0.36 % light / 0.37 % dark**, the same as before T3a (in both runs; the map's box is masked there, 209 288 px, the rest of the screen is compared).
Pictures: `shots-before/at-{1.8,3.3,5.5}s.png`, `shots-after/at-{1.8,3.3,5.5}s.png` (the slow phone at those moments: at 3.3 s the old page still shows the empty office, the new one the live map with the people on the rug; the page's own clock still shows «—» there: it is not hydrated yet).

## Behaviour checks (a production build, Playwright, SwiftShader; the script is not in the repository)

all pass: the bootstrapped world is adopted (`window.__mbWorld.state = ready`, one canvas, 13/13 cast, the hint gone) · the picture goes shown → fading → gone · the zoom buttons move the camera (33.2 → 28.2) and «رجّع للمكتب» goes back · a tap on a desk opens its sheet (the taps reach the page's handlers after adoption) · an outage in the polled snapshot reaches the adopted world and the room's floor turns red · reduced motion takes the picture out at once (never `fading`) · the dark theme cookie gives the dark picture in the first HTML and in the `Link` header · no WebGL: the flat map, no picture, no canvas, no error · the engine's files blocked: the page builds its own world from its own copy, one canvas, the picture gone · a client-side visit to /office (no bootstrap) builds after the page is alive, away and back leaves one canvas · a room removed from the snapshot rebuilds the world once, one canvas · renderer settings (`srgb`, ACES, 1.05, shadows on, pixel ratio 2) are what the host set before; the tab hidden pauses the world and seen again resumes it.

## What it does not touch

No server environment variable, nothing in Coolify, no change of the Dockerfile or the compose files: `npm run build` (what the image already runs) now makes the engine first (`prebuild`), `esbuild` is declared as a dev dependency (it was already installed as `tsx`'s dependency; the lock file differs by the one line). A build without the step, and every development server, run the page the way it ran before T3a (`readEngineManifest()` answers «none»; always in development, so a stale file never shadows the source).

## (b) — T3b «a light hand-written first-frame renderer»: NOT done, stopped on the look

The brief's condition (b only if (a) does not reach < 3 s) is met only narrowly (2935 ms in the official median, 3057 ms in another session), so the question was asked on its own: **can a hand-written first-frame renderer match the three.js picture closely enough to hand over without a visible change?** Measured on the live map (`flat.cjs`, not in the repository: the real scene in both themes, the loop stopped, the same 390 × 844 @2 photo, a pixel differs above 10/255):

| the picture compared with the real frame | light | dark |
|---|---|---|
| the real frame twice (noise) | 0.000 % | 0.000 % |
| three.js's own lights but **matte** materials (roughness 1, metalness 0: what a simple Lambert-style renderer would at best compute) | **0.76 %** | **0.84 %** |
| **flat colours** (no lights, no tone mapping: the cheapest hand-written renderer) | **70.5 %** | **71.1 %** |

Even the best case, which still uses three.js's own lighting, tone mapping, anti-aliasing, fog, sky, sprites and textures, is already twice the office gate (0.36 % / 0.37 %); a renderer of ≈ 30 KB that draws boxes, rounded boxes, cylinders, spheres, planes, canvas-textured screens and signs (Arabic lettering in Changa), sprites, a fog, a gradient sky and two lights with ACES tone mapping and MSAA edges would differ more, and the flat one differs by 70 %. A cross-fade can hide a few percent; it cannot hide an unlit office, and a lookalike that is «almost» the map is a change of look, which is Ahmad's decision and not T3's. So: stopped, nothing shipped. (The poster is the lookalike that already exists, at 1.0–1.3 s; it is not the 3D frame and is not counted as one.) Note for Ahmad's own decision on the option he ruled out (the sun's shadow map in the first frame; not touched here): the performance module already turns the sun's shadows off after a few slow frames on this emulation, so at the time of these photos the shadow map was off and the picture the harness compares is a shadowless one; the shadows exist only in the first frames here.

## Files
`docs/lego/parity/T3/`: `page-load-t3a-before.{md,json}` · `page-load-t3a-after.{md,json}` (every run, every request) · `crop/` (before / after / diff of the map, both themes, and `crop-diff-*.json`) · `shots-before/` · `shots-after/`.
