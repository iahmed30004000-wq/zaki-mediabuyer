# T2 — the office's first 3D frame on a slow line (target «< 2 s»)

الخلاصة (للمالك): هدفك «أول إطار 3D بأقل من ثانيتين على نت بطيء» **مش ممكن فيزيائياً** على هالخط (1.6 ميغابت) بأي تصميم بيعتمد three.js: حتى بعد ما نقّصنا السكربتات لـ 491 KB (قبل: 606)، السكربتات لحالها بتاخد 2.3 ثانية نقل صافي (والـ HTML والخطوط والـ CSS فوقها: إجمالي ≈ 730 KB = 3.5 ثانية). اللي أنجزناه: أول إطار 3D **من 6.2 ث إلى 5.2 ث** (قياس لحظة ظهور الكانفاس فعلياً؛ بالقياس القديم 7.0 → 6.1)، من غير ما يتغيّر الشكل ولا السلوك (الفرق بين الصورتين صفر خارج أماكن حركة الناس)، والشخصيات صارت تطلع تدريجياً بدل ما تبنى كلها دفعة وحدة. التفاصيل والأرقام تحت. **ثمن واحد لازم تعرفه**: صفحة المكتب صارت تردّ على اللمس أبطأ بحوالي 0.25 ثانية (2.9 → 3.2 ث) لأن محرّك الـ3D بينزل بالتوازي مع سكربتات الصفحة.

Measured with `scripts/page-load-check.ts` only (slow phone: 390×844 @2, CDP 1.6 Mbps / 150 ms, CPU ×4, SwiftShader WebGL, a fresh browser per run, service worker BLOCKED, production build + throwaway Postgres 16 + the real login, median of 3). The harness got three additive columns in this work (`castLog`, `before3d`, `longAfter`, `requests`: what had arrived at the first frame, the cast over time, the long tasks after the first frame, every request).

## The byte budget — what has to arrive before the first 3D frame (office, `main` before T2, one run = the median run; gz bytes as transferred)

| what | KB | why it must be there |
|---|---|---|
| the document (`/office`, the server-rendered page + the poster's stand-in) | 57.5 | everything starts from it |
| the 6 CSS files | 31.1 | the first paint waits for them |
| the 4 fonts (Baloo ×2: shell + screens; Changa ×2: the map's lettering) | 118.5 | the signs and name tags measure text when they are built |
| the poster (WebP) | 9.5 | the first paint, **not** the 3D frame |
| the page's own scripts (23 files: Next + React runtime ≈ 134, the shell, the office screen, `humaaans`…) | 324.8 | React must be alive (hydrated) before the map can start: it starts from an effect |
| the 3D engine: three.js chunk 206.7 + the map's shell 64.1 + 3 small files 10.7 | 281.5 | the first frame IS three.js |
| the router's prefetches + two small API calls | 16.5 | not needed, but they share the line at 3.0–4.4 s |
| **total that crosses the line before the first frame** | **≈ 840** | |
| the people's model files (5 distinct files for the 13 desks) | 364 | **not** needed by the first frame (stand-ins are drawn first) but today they are asked for at 5.4 s and share the line with the first-frame work |

**The floor.** The harness line is 1.6 × 1024 × 1024 / 8 = 209.7 KB/s, plus 150 ms before the first byte. 
- all the bytes above except the models: 823 KB ÷ 209.7 KB/s = **3.9 s** + 0.15 s round trip = **≈ 4.1 s**, with the CPU infinitely fast.
- the page's scripts + the engine alone (nothing else at all): 606 KB ÷ 209.7 = **2.9 s**.
- so **< 2 s cannot be reached on this link by any three.js first frame**, whatever the CPU does: the engine alone (281 KB) is 1.3 s of line, the page's scripts (325 KB) 1.5 s. What would be needed to get under 2 s is not an optimisation but a different design (below, «what would be needed»): an inline critical subset of the engine (≈ 60 KB: a hand-written scene with the office only), or a different renderer path (the poster is the first picture today and it is at ≈ 1.0 s; it is not the 3D frame and is not counted as one).
- where the 7.2 s of today goes: the line is full until 2.7 s (page scripts + fonts + CSS), idle 2.7 → 3.3 s (the page is hydrating: `warmWorld()` asks for the engine only when the office's module runs, after hydration), the engine chunk 3.3 → 5.2 s (1.9 s for 270 KB because the five model files are asked for as soon as it lands), then 5.4 → 7.2 s of main-thread work at CPU ×4 (build of the host, the environment, the office, the stand-ins, the first render with its shader compile), with the model files still downloading beside it.

## ITEM T2a — lighter character models (PR «LEGO T2a»)

**What the brief assumed and what is true.** The brief said «meshopt + webp 512 textures». The eight models have **no textures at all**: every material is a flat colour that the world recolours by name (`materialColor`), so the texture plan (256 / 128 px WebP, KTX2 / Basis and its transcoder wasm) has nothing to shrink — KTX2 would only add a ≈ 200 KB transcoder for zero pictures. What the files hold (Casual_Male as the example, meshopt-coded bytes): positions 44.6 KB · normals 10.2 · skin weights 9.4 · joints 4.9 · indices 6.5 · animation 9.5 (rotations) + 6.1 (times) + 4.0 (translations) · inverse bind 1.3 · JSON 109 KB raw (small after gzip). The server compresses a `.glb` with gzip (`Content-Encoding: gzip`, measured), and meshopt-coded data is already near its entropy, so **gz size is the number that counts** and the file size is not.

**What was done** (`scripts/world-models-optimize.mjs`, rebuilt from the artist's files in `docs/lego/world-pack/assets/models`; the recipe is written down so it can be repeated): only the clips the world can play are kept (people: Idle · Walk · Defeat · PickUp; robot: Idle · Walking · Sitting · Yes · No — `SitDown`, `StandUp`, `Victory`, `Dance`, `Standing`, `ThumbsUp`, `Wave` are never played), `dedup` + `prune`, quantized positions 14 bit and normals 10 bit, vertex reorder for size, meshopt `high`. Clip names, material names and bone names are as they were (tests/world-models.test.ts).

| model | file KB before → after | gzip KB (what crosses the line) before → after |
|---|---|---|
| Casual2_Female | 201.5 → 180.3 | 77.9 → 76.4 |
| Casual2_Male | 175.8 → 154.5 | 62.4 → 60.7 |
| Casual3_Male | 187.0 → 165.6 | 69.5 → 67.9 |
| Casual_Female | 201.7 → 180.4 | 79.9 → 78.4 |
| Casual_Male | 201.0 → 179.6 | 78.4 → 76.9 |
| RobotExpressive | 147.9 → 140.2 | 72.2 → 69.8 |
| Suit_Female | 205.6 → 184.3 | 80.1 → 78.7 |
| Suit_Male | 203.8 → 182.5 | 79.2 → 77.7 |
| **all 8** | **1524 → 1367 (−10 %)** | **599.4 → 586.5 (−2.2 %)** |

**What was tried and rejected, with the cost** (all measured by `scripts/world-models-diff.ts`: the same people drawn from the old and the new folder with the world's light and colours, in every pose the world plays, at 150 px (the default zoom on a phone: a person is 60–90 css px tall at 2×) and 260 px (the closest zoom); the number is the share of the figure's pixels that differ by more than 10/255):

| change | gz KB (3 people) | pixels that differ | decision |
|---|---|---|---|
| (the chosen recipe) positions 14 bit · normals 10 bit | 231.9 | **0.000 %** | **kept** |
| normals 8 bit | 231.9 | 0.000 % | no gain, not used |
| positions 12 bit | 222.6 | 1.2 % | rejected (a 0.4 mm grid moves silhouettes by a pixel) |
| positions 10 bit | 215.1 | 3.9 % | rejected |
| `resample` the animations (tolerance 3e-4) | −0.5 | 0.1–0.4 % people, **14.7 % robot walking** | rejected |
| drop animation tracks that equal the rest pose | −5.7 | 0.2–0.8 % | rejected (not exactly the same pose) |
| simplify the hair (the hair is half of the vertices: 4.2–4.7 k of 8.8 k), ratio 0.5 · error 0.01 | −16.8 | 1.2–3.3 % | rejected (a visible hair shape); 0.3 → 4–9 %, 0.2 → 6–21 % |
| simplify the whole mesh | none | — | the body, shirt and face are made of unwelded quads (2 vertices per triangle) and do not collapse |

**Reading.** The models are already near what meshopt + gzip can give without changing a pixel: the saving is real but small (−13 KB of 599 on the line, −157 KB on disk). The weight is hair + body geometry (≈ 60 %) and skeleton animation (≈ 20 %); cutting either shows in the picture, so it needs the owner's word (it would be a look change: e.g. a lower-poly hair, or fewer animation clips per model sharing one skeleton file — the latter also needs a different layout than the one test `world-models.test.ts` holds: eight files each with its own clips). The real lever for the models is not their size but WHEN they come (T2b).

Look check: `models-diff/diff.json` (every model × pose × size: 0.000 % for the seven people; the robot 0.00–0.08 %, from the float rounding of its animation), and three before / after / diff pictures there (`Casual_Male-idle-150`, `Casual_Male-walk-260`, `RobotExpressive-walk-150`).

Harness, /office only (median of 3; `page-load-baseline.*` → `page-load-t2a.*`): all bytes of the visit 1206 → 1197 KB; first 3D frame 7207 → 7280 ms and full cast 10970 → 11076 ms (the same within the noise of this machine, ± 150 ms: the five models are still asked for before the first frame, and the cast waits for the main thread, not for 13 KB). T2a does not move the timing; T2b does.

## ITEM T2b — the people arrive after the first frame, in order (PR «LEGO T2b»)

الخلاصة (للمالك): قبل، ملفات الشخصيات (٥ ملفات ≈ 364 KB) كانت تنطلب قبل أول إطار وبتزاحم الخط والمعالج. هلق ولا ملف موديل ولا صورة شخصية بتنطلب قبل ما أول إطار 3D يترسم؛ بعدها بتنزل الملفات بالترتيب (الأونر أول شي، بعدين الشغّالين بأنظمة، بعدين الأقرب للكاميرا) وكل شخصية بتحل مكان «الستاند-إن» لما تجهز، بدفعات صغيرة (حوالي 24 مللي ثانية شغل بالدفعة) عشان الصفحة ما تعلق.

**What was wrong.** `host.mount()` called `driver.sync()` before the first frame, and `sync()` started every real character at once (`loadAll`), and `world-3d.tsx` added a `preload(…)` of every model file just before. So the line and the main thread were shared with the first frame, and all 13 characters were put together in one go (one 3 s stretch of work, the cast went from 0/13 to 13/13 in a single step at 10.4 s).

**What was done.**
- `characters/driver.ts`: `createDriver(ctx, { released })`. `sync()` only puts the stand-ins in (synchronous, as before: the first frame is never an empty office) and `release()` (called by `host.initLater`, i.e. after the first frame has been given to the screen, one animation frame later) starts the real ones. They are built `BUILD_PARALLEL` (2) at a time, in `buildOrder` (`loading.ts`, pure and tested: the owner's desk · the desks working in a system now · the rest nearest to the middle of the default view first · a switched-off desk last · ties by key); the stand-ins stay until each real one is ready. The stand-ins' name tags (a canvas each; 13 of them were made in the first frame's own turn) are made after it, one by one.
- `characters/gltf/load.ts` + `gltf.ts` + `types.ts`: a factory can `warm()`: after `release()` the model files are asked for in the same order, four at a time (`WARM_PARALLEL`; downloading costs the main thread nothing, and one-or-two-at-a-time was measured to add a main-thread round trip between every pair: files were on the line 3 s apart while the line sat idle), at LOW fetch priority; each file is parsed in a turn of its own. There is **no `preload` hint any more** (the owner's file is the first one asked for after the frame, which is as early as a hint could be without costing the frame).
- `pace.ts` + `idle.ts`: one budget for the whole map. Each step (a file parsed, a character built, a name tag painted) writes its time down (`spend`/`timed`), and `breathe()` gives the page a quiet moment (`requestIdleCallback` with a limit, else the next frame then a timer) only when the steps since the last one add up to 24 ms: a fast machine does several steps per turn, a slow one one. Nothing waits when the budget is not used up.
- `world-3d.tsx`: the render-time `preload(...)` and the imports it needed are gone.

**Look.** The same people, the same models, the same places; the only difference is the order and the time: a stand-in's name tag appears a few frames after the stand-in (before it was in the first frame). The poster (empty office, no names) is on the screen until the first frame anyway.

**Results** (slow phone, service worker blocked, median of 3, `page-load-baseline.*` → `page-load-t2b.*`; the poll that `page-load-check.ts` always used reads the first frame late by whatever long task follows it, so the harness now ALSO writes «seen by the observer» = the moment the canvas went into the box, which is the true time):

| /office | before (main) | after T2b |
|---|---|---|
| bytes that had arrived at the first 3D frame | Other (model files) 62–356 KB, total 901–1195 KB | **models 0 KB**, total 837 KB (the engine, the page, the fonts) |
| first 3D frame (poll, as S3/S4 measured it) | 7207 | **6801** |
| long tasks from the first frame to the full cast: how many · the longest · sum | 9 · 1089 ms · 3465 ms | 12 · 834 ms · 3658 ms (the frames themselves, see below) |
| full cast (13/13) | 10970 | 10798 |
| cast over time | 0/13 until 10456 ms, then 13/13 in one step (all 13 built in one 3 s stretch) | first character 8062 · 2/13 9097 · 12/13 10088 · 13/13 10569 (the models arrive from 7.5 s, the characters are put in two per turn) |

Reading. The first 3D frame moved by ≈ 0.4 s on the poll (and the observer says it was drawn at 5.9 s, so the poll's «6.8» still carries 0.9 s of the long task that follows it), because the line and the main thread are no longer shared with five model files while the engine builds the office. The cast is not faster on this emulation — the five files still need 1.7 s of line (364 KB at 210 KB/s) — but it now rises in steps instead of one jump and never holds the main thread for more than the 24 ms budget: the long tasks that remain are the software renderer's own frames (SwiftShader at CPU ×4 draws one frame in 330–400 ms; every `requestAnimationFrame` is a long task there, which a real phone's GPU does not have), the first frame itself (≈ 0.9 s: shader compile) and the file parses (20–70 ms each).

## ITEM T2c — only the 3D engine the first frame needs (PR «LEGO T2c»)

الخلاصة (للمالك): محرّك الـ3D اللي بتحتاجه أول لقطة نزل من 281 KB إلى 166 KB، وصار الموقع يطلبه من أول بايتات الصفحة (مش بعد ما الصفحة تصحى)، فأول إطار 3D صار أبكر بحوالي ثانية. كل شي ثاني (قارئ الموديلات، نسخ الهيكل، الصور) صار ملف لحاله بينطلب بعد أول إطار.

Where the bytes of the first frame were (source-map analysis of a throwaway production build with `productionBrowserSourceMaps`, not committed; KB raw): `three.module.js` 549 + GLTFLoader 44 + meshopt decoder 22 (all in the engine chunk) · **`react-dom/server` 200** (in the map's shell chunk, only for `renderToStaticMarkup` of a lucide icon) · the map's own code ≈ 25.

What was done, in order of what it saved (gzip KB on the first-frame path):
1. **`react-dom/server` out of the shell** (−58: the shell chunk 64 → 5.7): `iconSvg` (an icon as a white svg string for the canvases) called `renderToStaticMarkup`, which put React's whole server renderer (200 KB raw) into the map's first script. `src/components/ui/world/icon-svg.ts` writes the (pure, hook-free) lucide element tree itself; `tests/world-icon-svg.test.ts` holds that the string is **identical** to React's for every icon the site has (and the fallback of an unknown name).
2. **The loader code is a chunk of its own, asked for after the first frame** (−36 off the engine chunk, 22 KB gz as a chunk of its own, after the frame): `characters/index.ts` (the model loader `GLTFLoader` + the meshopt decoder + the skeleton clone + the pictures' factory, 22 KB gz) is a dynamic import started by `driver.release()` (T2b's trigger), at the same moment as the model files (`characters/gltf/files.ts`: the files are asked for at low priority, five at once, owner's first; the loader takes the bytes). The stand-ins (placeholder, name tag, bubble) stay in the first chunk.
3. **Named imports of three.js** (−32): `scripts/three-named-imports.mjs` (deterministic codemod, kept) turned the 22 `import * as THREE from "three"` into named ones; the bundler now drops what the map never touches (the engine chunk: 678 KB raw / 177 KB gz, from 804 / 209; 139 KB gz once the loader left it). Together the engine's bytes before the first frame: **281 → 166 KB** (three.js 139 + a 19 KB chunk + the 5.7 KB shell + 2.5). No behaviour change (tsc + the whole suite).
4. **The engine is in the page's head, not asked for after hydration** (≈ −0.9 s on the first frame): `world/engine-hint.tsx`, a `next/dynamic` import **rendered on the server** (not `ssr: false`) inside `OfficeLive`: Next writes the map's chunks into the document as preload links (`fetchPriority="low"`), so the browser asks for them with the first bytes of the page (at 0.4 s) instead of at 3.3 s, when the office's module ran (`warmWorld()`), and the line, which was idle between 2.7 and 3.3 s, is full the whole time. It draws nothing.
5. Looked at and **not** done: moving packets / steam / power / outage-look after the first frame (their `init` takes ≈ 5 ms together: `init:power` → `init:outage-look` in the notes below, nothing to gain); deferring the street part of the environment (trees, lamps, section labels ≈ 60 ms; they are in the poster's picture and at its edge, so they would pop in after the fade: a look change); lucide (the map's shell has 40 icons, a few KB).

### Look check (the office's map, production builds before and after, 390 × 844 @2, both themes, motion reduced, the loop stopped after the whole cast is in; `scripts/office-crop-diff.ts`)

| theme | before ↔ after (whole box) | noise (two loads of the same build, the second stopped 0.37 s later) | **outside the places where the people move** (5.6 % of the box) |
|---|---|---|---|
| light | 0.394 % | 0.372 % / 0.282 % | **0.000 %** |
| dark | 0.456 % | 0.186 % / 0.454 % | **0.000 %** |

The whole-box number is the people's idle loop at another moment (the red outlines in `crop/diff-zaki.png` are the figures only); the static scene is identical. `scripts/parity-diff.ts --only office` (the mockup next to the site, 2 % gate): **0.36 % / 0.37 % before and 0.36 % / 0.37 % after** (strict 0.40 % both): not worse.

## FINAL — all four tabs, before (main at 2f81c65, before T2) → after (T2a + T2b + T2c)

Same stack for both (production builds, throwaway Postgres 16, real login, slow phone 390×844 @2, 1.6 Mbps / 150 ms, CPU ×4, SwiftShader, service worker blocked, fresh browser per run, median of 3; the same `scripts/page-load-check.ts` for both): `page-load-before-final.*` → `page-load-after-final.*`.

| | /office | /tasks | /rules | /dashboard |
|---|---|---|---|---|
| FCP (ms) | 1000 → **1008** | 804 → **848** | 952 → **944** | 1148 → **1136** |
| LCP (ms) | 1000 → **1008** (the poster) | 804 → **848** | 952 → **944** | 1148 → **1136** |
| hydrated: the bar answers (ms) | 2915 → **3195** | 2407 → **2371** | 3341 → **3305** | 3202 → **3220** |
| interactive: first «＋» answered (ms) | 3166 → **3410** | 2764 → **2541** | 3517 → **3485** | 3715 → **3728** |
| JS before hydration (KB gz / files) | 325 / 23 → **351 / 25** (the engine's first chunks arrive before it) | 236 / 19 → **236 / 19** | 266 / 20 → **266 / 20** | 222 / 16 → **233 / 17** |
| JS in all (KB gz / files) | 606 / 28 → **530 / 30** | 236 / 19 | 266 / 20 | 291 / 21 → **292 / 22** |
| fonts (files / KB) | 4 / 119 | 2 / 73 | 10 / 264 | 10 / 264 |
| main thread busy until hydrated (ms) · TBT-like (ms) | 554 · 237 → **634 · 273** | 425 · 216 → **453 · 206** | 609 · 205 → **521 · 188** | 400 · 104 → **395 · 100** |
| all bytes of the visit (KB) | 1206 → **1121** | 403 | 627 | 662 → **665** |
| CLS | 0.001 → 0.001 | 0.001 → 0 | 0.017 → 0.006 | 0.002 |

/office, the 3D map:

| | before | after |
|---|---|---|
| **first 3D frame, the canvas in the box, as the harness always measured it (the 16 ms poll)** | 7027 | **6143** (−884) |
| **first 3D frame as the mutation observer sees it (the end of the task that put the canvas in)** | 6159 | **5223** (−936) |
| the map's own mark `first-frame` | 6177 | 5185 |
| bytes that had arrived at the first frame (KB: total · scripts · model files) | 859–901 · 606 · 62 | **763 (730 at the real frame) · 530 (491) · 0** |
| first character swapped in (mark `cast-first`) · full cast 13/13 (harness) | — · 10330 | 7741 · 10768 |
| cast over time (middle run) | 0/13 until 10330, then 13/13 | 0 at 6143 · 1/13 at 8421 · 3/13 at 8931 · 13/13 at 10427 |
| long tasks from the first frame to the full cast (count · longest · sum) | 10 · 987 ms · 3082 ms | 11 · 753 ms · 3793 ms |

Reading. (1) The first 3D frame is **0.9 s earlier**. (2) The office page answers a touch **0.25 s later** (2915 → 3195 ms hydrated): the engine's 166 KB now share the line with the page's own scripts from 0.4 s on; this is the price of (1), it only touches `/office` (the other tabs did not move, within the ± 100 ms spread of the machine), and it goes away by deleting the one line `{world ? <EngineHint /> : null}` in `src/app/(app)/office/office-live.tsx` (the map then asks for its files after hydration again, as before T2c). (3) The full cast is the same, within the spread of the machine (before 10249–10462, after 10427–10986): the people are no longer built in one 3 s blob, but they are still bound by the line (five files, 364 KB = 1.7 s at 210 KB/s) and by the software renderer, whose frames take 330–400 ms each at CPU ×4 and every hop of the cast (a parse, a build, an idle turn) waits for one. (4) Every long task that remains after the first frame is one of those frames, the first frame's own shader compile (≈ 0.9 s) or a file parse (20–70 ms); the work this code does per turn is held to ≈ 30 ms (`pace.ts`).

### The budget now, and the verdict on «< 2 s»

| before the first 3D frame | KB gz |
|---|---|
| document 59 · CSS 32 · fonts 121 · poster 9.7 · router prefetches and API 17 | 239 |
| the page's own scripts (23 files) | 325 |
| the engine: three.js 139 + a 19 KB chunk + the map's shell 5.7 + 2.5 (was 281) | 166 |
| **all, at the real first frame** | **730** (was 859–901; the harness's poll, which reads the frame late, also counts the loader chunk and the router's prefetches: 763) |

At 209.7 KB/s (the harness line) plus 150 ms: **730 KB = 3.6 s**, **the scripts alone (491 KB) = 2.3 s**. The first 3D frame is at **5.2 s** (observer) — 1.6 s above that floor, which is the main-thread work at CPU ×4 that cannot start before its bytes are in: hydrating the office screen (≈ 1 s, from 3.7 s) and building the map (the host 55 ms · the environment 100 · the office 120 · the stand-ins 75 · the first render with its shader compile ≈ 400 ms = 0.8 s). So **< 2 s is out of reach on this link: the page's scripts and the engine alone take 2.3 s of line**, and the best achieved is 5.2 s (6.1 s by the old poll; 7.0 s before).

What would be needed to get below ≈ 3 s (not done; each of them changes how the office is built, so it needs a decision):
1. **Fewer bytes before the first frame**: the page's 325 KB are the whole app's shell (Next + React runtime ≈ 134, the shell, `humaaans`, the office screen); a route-specific smaller shell for `/office` (e.g. the map's host started from a tiny inline script before React) would put the map ahead of hydration. That is a rewrite of how the office page is loaded, not a tuning.
2. **A lighter renderer for the first frame**: three.js is ≈ 139 KB gz of the 166; an office drawn by a hand-written WebGL or 2D path (≈ 30–50 KB) for the first frame, with three.js taking over after it, would put the first real frame at ≈ 3 s. The poster (1.0 s) already is that picture, static.
3. **Render fewer things in the first frame**: the first render's shader compile (≈ 400 ms at CPU ×4) includes the sun's 2048² shadow map; drawing the first frame without shadows and turning them on one frame later would save part of it and changes the look of that first frame (the poster has the shadows). Not done.
4. A real phone over 4G, not this emulation, is still what has to be measured (docs/lego/GAPS.md).
