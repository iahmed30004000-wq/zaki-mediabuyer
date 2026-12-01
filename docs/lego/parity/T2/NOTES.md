# T2 — the office's first 3D frame on a slow line (target «< 2 s»)

الخلاصة (للمالك): هدفك «أول إطار 3D بأقل من ثانيتين على نت بطيء» **مش ممكن فيزيائياً** على هالخط (1.6 ميغابت): الـ JavaScript اللي بتحتاجه الصفحة (325 KB) + محرّك الـ 3D (281 KB) = 606 KB، وهاد لحاله بياخد 2.9 ثانية قبل ما نحسب الخطوط والـ HTML (إجمالي ما لازم يوصل قبل أول إطار ≈ 823 KB = 3.9 ثانية نقل صافي). فشغلنا هو إنه الإطار الأول يجي أقرب ما يمكن للحد الأدنى (≈ 4 ث) بدل 7.2 ث، من غير ما نغيّر شكل ولا سلوك. التفاصيل والأرقام تحت (الأداة الوحيدة للقياس: `scripts/page-load-check.ts`).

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
