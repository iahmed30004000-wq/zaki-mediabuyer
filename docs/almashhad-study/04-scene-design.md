# 04 — The display: a living brain you can turn and enter

The clickable prototype is `prototype/index.html` (one file, offline, invented data). Screenshots at 390 px and 1280 px are in
`prototype/screenshots/`. This document says what every part means and why it is built this way.

*Update 11/12 (the scene acts).* Ahmad cancelled "viewer only" on 10/12. The scene now gives actions; the brain stays the map
and the identity, and the work itself is done in cards, lists and panels that open from it. That layer is designed in
`10-production-machine.md` (§11 the actions and their guards, §13 the bank as video cards, §14 the short card, §17 the screens),
with a mock-up of its own, `prototype/machine.html`. This document still describes the map, and nothing in it was redrawn.

Ahmad's fixed decisions are taken as given: a 3D brain that turns under a finger; pinch to zoom; the zoom changes the scene itself,
brain → lobe → cluster → neuron; each level has its own look; the cells move smoothly from one look to the next; sound; legendary.

## 1. One sentence

**The brain is the content. Each lobe is a library, each point of light is one item, each thread is "these were used together", and
each moving spark is something happening right now.**

## 2. The four levels

| Level | You see | It answers | Screenshot |
|---|---|---|---|
| 1. الدماغ | the whole brain turning slowly, eight regions in eight colours, sparks running along threads, a warm core | "How big is each library, where are the winners, is anything happening?" | `phone-390-1-brain.jpg`, `web-1280-1-brain.jpg` |
| 2. الفص | one lobe leaves the brain and opens toward you as a sky of clusters; the rest of the brain stays behind as dust | "What is inside this library, by product and by type?" | `…-2-lobe.jpg` |
| 3. العنقود | one cluster opens as a plate of cells, the best in the middle; every cell shows its state by its shape | "Which items are winning, in test, new, tired?" | `…-3-cluster.jpg` |
| 4. العصبون | one cell grows into a body with branches reaching the cells it is tied to; its card opens | "What is this item, where did it come from, what did it bring, what is it tied to?" | `…-4-neuron.jpg`, `…-5-pattern.jpg` |

### Which library sits where

| Region of the brain | Library | Why there |
|---|---|---|
| Front (frontal lobe) | الهوكات | the front of the brain starts things; a hook starts the video |
| Top (parietal) | اللقطات الدخيلة | the widest surface for the largest library |
| Back (occipital, the seeing part) | فيديوهات المنتج | where pictures are seen |
| Sides (temporal, the speech part) | نقاط البيع | words and reasons |
| Below-back (cerebellum, the part that finishes a movement) | النهايات والدعوة للشراء | the ending |
| The stem and the nerves reaching down | الروابط | what comes in from the outside world; the cut, red nerve is the refused duplicates |
| Two small bodies inside | المشاهير | few and special |
| The glowing core | التركيبات | every combination ties pieces from all lobes, so it sits in the middle and all threads meet in it |

A faint dust draws the folds of the brain. It is the shape only, not data, and it disappears the moment a lobe opens. The legend says so.

*Update 10/12:* «المشاهير» left «المشهد» (Ahmad's change): the talk with well-known pages is a task of the media buyer, with its
cards on the results board (`09-results-board.md` §13). The two small bodies of the table above, and the word "celebrity" in the
table below, describe the mock-up as it was drawn; `prototype/index.html` and its pictures were not redrawn. The same day he
also cancelled "view only" for the scene: what can be done from inside it is designed in the task that follows this one.

## 3. What each visual thing means (one meaning each)

| Visual | Meaning |
|---|---|
| A point of light | one item: a hook, clip, product video, ending, call to buy, selling point, link, celebrity or combination |
| Its colour | its library (eight colours, one per lobe) |
| Its size | how much it was used (how many combinations it is in) |
| Its glow | how alive it is: winners brightest, retired dimmest |
| Gold | a winner. Gold is used for nothing else |
| Red | refused as a duplicate. Red is used for nothing else |
| A ring that pulses | in test |
| A dashed ring | planned and not made yet: its place in the bank is taken |
| A hollow grey ring | tired or stopped |
| A thread | "used together" (a combination and its pieces; a clip and its source link). A gold thread = a winning tie |
| A spark running on a thread | an event now: an agent added something, numbers arrived, a combination became a winner |
| A red flash on the cut nerve | the system refused a duplicate by itself |
| Position inside a cluster | rank: the best sit in the heart |

The card of a neuron (level 4) shows, in this order: tags (library, state, product), the line if it is text, **two stills**, the
fingerprint line ("no other copy" or "copy of …"), the numbers with the source of each (ميتا · الطلبات · قاعدتك) and «—» for what does
not exist, a note when the sample is too small to judge, what it is tied to (each row travels there), who added it and when, and the
sentence «المشهد للقراءة بس».

## 4. The zoom is one number

There is one continuous value, the depth, from 0 to 3. Fingers, wheel, buttons and keys all only change the depth. Everything else
follows from it: where each point is, how big, how bright, which labels show, where the camera stands, what the background looks like.

- **Same points, new arrangement.** Nothing is swapped at a level change. The 6,460 points of the prototype are the same objects at
  every level; each one glides from its place on the brain to its place in the lobe's sky, then in the plate, then around the chosen
  cell. That is why there is no jump and nothing to load between levels.
- **The level you enter is the one under your fingers.** Crossing a level picks the lobe, cluster or cell nearest to the middle of the
  pinch (or the tap, or the pointer).
- **Fingers lift, the scene settles.** A clear move goes one level; a long move goes as far as it reached; a small hesitation returns.
- **Going sideways goes through the common level.** Tapping a tied item on a card flies out to the level both share and back in.
- **Each level's arrangement is built facing you**, at the moment you enter it, so it is never seen edge-on.

This is "semantic zoom" in the literature: an object changes what it shows, not only its size, as you approach [R5]; and the order
"overview first, zoom and filter, then details on demand" [R4].

## 5. Hands

| | Phone | Computer |
|---|---|---|
| Turn | one finger | drag |
| Enter / leave | pinch, or tap a light, or the + / − buttons | wheel, click, + / − |
| Jump to a level | the four dots, or the path at the top | same |
| Read as a list | «القائمة» | «القائمة», or the L key |
| Keyboard | — | arrows turn, + and − zoom, Esc goes up, M sound |

On the phone the card rises from the bottom and the scene moves up to stay visible above it. On a wide screen the card is a side
panel and the scene moves aside. The canvas takes over touch gestures (`touch-action: none`) so the page itself never zooms [R13].

## 6. Sound

Off until Ahmad taps the sound button once. Browsers require a tap before any sound can start, and silence by default is also the
accessibility rule [R10][R11]. No audio file: everything is made in the browser.

| Sound | When | Character |
|---|---|---|
| A low breathing hum | always, very quiet | two low notes a fifth apart and soft noise |
| A soft pluck | a spark arrives | one of five notes of a calm scale, never more than about six a second |
| A rising or falling breath and a chord | entering or leaving a level | higher with each level in |
| A small bell | a cell is chosen | each lobe has its own note; a winner gets a brighter chord; a tired one sounds an octave lower |
| A dull thud | a duplicate is refused | low, short |

## 7. Performance budget

Target: smooth on a mid-range phone with thousands of neurons.

| Budget | Value | How the design keeps it |
|---|---|---|
| Work per frame in script | under 4 ms | positions are recomputed only while something moves; at rest the processor only advances time |
| Draw calls per frame | 5 | background, threads, shell, neurons, sparks |
| Points | 6,460 items + 5,440 shell points in the prototype; the design holds to about 30,000 | one buffer, one draw call; a point is a few bytes |
| Threads | at most 2,000 drawn | a sample at brain level; all threads of the chosen cluster and cell |
| Screen resolution | at most 2× | a 3× phone would draw 9 pixels for 1; the three.js manual warns against exactly that [R1] |
| No full-screen effects | — | glow is drawn inside each point; a bloom pass costs 13 full-screen draws and 11 off-screen images per frame [R2] |
| Adaptive quality | automatic | if frames take longer than 25 ms the resolution steps down, and back up when there is room |
| Rest | automatic | no drawing when the page is hidden |
| File | 285 KB, of which about 180 KB is the two embedded fonts | no library |

**Measured in this study:** in a headless browser with software drawing (no graphics chip) at 390×844, script work averaged 0.2–0.5 ms
per frame and the frame rate stayed at 57–60; at 1280×800 it was 36–49. A real phone has a graphics chip and should do better, but
**this was not measured on a real device** and must be, on the cheapest phone Ahmad's team uses, as the first check of step 2 of the plan.
Until Ahmad names that phone, the stand-in is a mid-to-low Android phone with 4 GB of memory from 2021 (answer of 10/12).

When the real data grows past what one screen should show, the brain level draws a sample of each cluster and the full count appears
only inside the cluster. The meaning of size and glow stays the same.

## 8. Accessibility

- **The list is the same map.** «القائمة» walks the same four levels as plain buttons, for a screen reader, a keyboard, or a phone
  that cannot draw 3D (the prototype switches to it by itself when there is no WebGL).
- **Reduced motion** (the phone's own setting): no self-turning, no twinkle, level changes are instant [R9].
- **The brain turns by itself only while idle** and stops at the first touch. The real build adds a visible pause switch, because
  motion that lasts more than five seconds must be stoppable [R10]. The prototype does not have that switch yet.
- **Colour is never the only signal**: every state also has a shape (ring, dashed ring, hollow ring, slash).
- **Targets** are at least 44 px. Text is at least 12 px, light on dark with strong contrast.
- **Sound** starts only on a tap and has its own switch.

## 9. Arabic and right-to-left

- The page is `dir="rtl"`; layout uses logical sides, so the path, chips and cards mirror by themselves [R14].
- Fonts are the two the media buyer already uses (IBM Plex Sans Arabic for text, Changa for headings and numbers), embedded so the
  file works offline. Both are under the SIL Open Font License (`prototype/FONTS-LICENSE.txt`).
- Numbers use Western digits, like the rest of Ahmad's sites. In the real build this must be asked for explicitly: the default digits
  for the Jordanian and Syrian Arabic locales are the Arabic-Indic ones [R15].
- Names of items are short codes in the scene and full text on the card, so nothing long has to fit on a 390 px screen.

## 10. Where it lives

Its own site and address (for example a sub-address of the main domain), not a tab in the media buyer. Reasons: it needs the full
screen; the media buyer's own rules allow no fifth place; and `02-options.md` recommends that the content system is separate. Ahmad adds
it to his phone's home screen like an app.

## 11. Why a small custom renderer and not a graph library

| Candidate | What it is good at | Why not here |
|---|---|---|
| 3d-force-graph | 3D force layouts with moving particles on links, quickly [R3] | one 3D object per node, link and particle in its source, so draw calls grow with the graph; its own maintainer advises pre-computed layouts or the 2D version for thousands of nodes [R3] |
| sigma.js | very large graphs | 2D only [R6] |
| deck.gl | a million points at 60 frames on a laptop [R7] | built for maps and layers; the brain shape, the morph and the shader looks would all be custom anyway |
| cosmos.gl | layout and drawing fully on the graphics chip | its own notes list Android devices where it does not run [R8] |
| three.js | everything, and the media buyer already uses it for the office | fine as a base later; the prototype shows that points, threads and a camera need about a thousand lines and no library |

The decisive point: **here the layout is meaning, not physics.** A force layout decides positions by simulation; in the scene a
position *says something* (which lobe, which rank). So positions are computed once, not simulated, and what is left is drawing points
and lines, which WebGL does directly. WebGL 2 runs on about 97% of browsers in use; WebGPU is not yet everywhere on phones [R12], so the
design targets WebGL with a fallback to WebGL 1.

Known limits accepted on purpose: lines are one pixel wide in WebGL [R1], so threads are thin and their weight comes from brightness;
the largest point a phone can draw is limited by the device, so the big glows are clamped.

## 12. What was learned from creative tools

Motion and Foreplay organise the same world as tables and boards: a library of saved ads, tags per creative element, and rankings by
"hook rate" (3-second plays ÷ impressions) and "hold rate" [R16][R17]. Two things are worth taking: **numbers per element, not only
per ad**, and **a saved reference never disappears when its source is deleted**. One warning: "hold rate" has two definitions in use,
so the scene must fix one and show it. These video numbers come from Meta's insights fields; before any is used, the field must be
checked against the documentation of the API version the media buyer pins (the repo's own rule).

## 13. What the prototype proves, and what it does not

**Proves:** the four looks and the smooth morph between them; turning, pinching, wheel, tap, keys; the meaning table; the card; the
filters; the list fallback; sound from one tap; no network request; Arabic at 390 px and 1280 px.

**Does not prove:** speed on a real cheap phone; behaviour with real, uneven data (one product with 40 items, another with 4,000);
how real stills look in the card. These are the first things step 2 of the plan checks.

## References

How each was checked is stated, because this session could only reach GitHub directly: **[read]** = the page itself was read;
**[source]** = the page's own source file was read in the project's official GitHub repository; **[snippet]** = seen only in search
results and to be opened before quoting.

- [R1] three.js manual, "Responsive Design" and "Optimize Lots of Objects" — https://threejs.org/manual/en/responsive , https://threejs.org/manual/en/optimize-lots-of-objects ; line width note in `LineBasicMaterial` — https://github.com/mrdoob/three.js/blob/dev/src/materials/LineBasicMaterial.js [source][read]
- [R2] three.js `UnrealBloomPass` — https://github.com/mrdoob/three.js/blob/dev/examples/jsm/postprocessing/UnrealBloomPass.js [read]
- [R3] 3d-force-graph README and maintainer answers — https://github.com/vasturiano/3d-force-graph , https://github.com/vasturiano/3d-force-graph/issues/81 ; node objects in https://github.com/vasturiano/three-forcegraph/blob/master/src/forcegraph-kapsule.js [read]
- [R4] Shneiderman, "The Eyes Have It", 1996 — https://doi.org/10.1109/VL.1996.545307 [snippet]
- [R5] Perlin and Fox, "Pad", SIGGRAPH 1993 — https://doi.org/10.1145/166117.166125 [snippet]
- [R6] sigma.js — https://github.com/jacomyal/sigma.js [read]
- [R7] deck.gl, "Performance Optimization" — https://deck.gl/docs/developer-guide/performance [source]
- [R8] cosmos.gl — https://github.com/cosmosgl/graph [read]
- [R9] MDN, `prefers-reduced-motion` — https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/prefers-reduced-motion [source]
- [R10] W3C, WCAG 2.2 (2.2.2 pause, stop, hide; 1.4.2 audio control; 2.5.8 target size) — https://www.w3.org/TR/WCAG22/ [source]
- [R11] Chrome, "Autoplay policy" — https://developer.chrome.com/blog/autoplay [source]
- [R12] Can I use: WebGL 2 and WebGPU — https://caniuse.com/webgl2 , https://caniuse.com/webgpu [source]
- [R13] MDN, `touch-action` and pinch gestures with pointer events — https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/touch-action [source]
- [R14] MDN, `dir` and logical properties — https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/dir [source]
- [R15] Unicode CLDR number systems per locale — https://github.com/unicode-org/cldr-json [read]
- [R16] Motion, hook rate and hold rate — https://motionapp.com/library/glossary/thumbstop-rate-hook-rate , https://motionapp.com/library/glossary/hold-rate [snippet]
- [R17] Foreplay, swipe file and analytics — https://www.foreplay.co/swipe-file [snippet]
- [R18] Neural-network look in three.js (closest open example) — https://github.com/nxxcxx/Neural-Network [read]; Obsidian graph view help — https://obsidian.md/help/plugins/graph [source]

References for the data model (`03-data-model.md`): yt-dlp output fields and archive — https://github.com/yt-dlp/yt-dlp [read];
ClearURLs tracking-parameter rules — https://github.com/ClearURLs/Rules [read]; picture and video fingerprints PDQ, vPDQ, TMK —
https://github.com/facebook/ThreatExchange [read]; FFmpeg `signature` filter — https://ffmpeg.org/ffmpeg-filters.html#signature
[source]; PostgreSQL `INSERT … ON CONFLICT`, partial unique indexes, `SKIP LOCKED`, `bit_count` — https://www.postgresql.org/docs/current/sql-insert.html
[source]; pgvector Hamming distance — https://github.com/pgvector/pgvector [read]; Model Context Protocol specification —
https://modelcontextprotocol.io/specification/2026-07-28 [source]; Thompson sampling tutorial — https://arxiv.org/abs/1707.02038
[snippet]; small-sample shrinkage — http://varianceexplained.org/r/empirical_bayes_baseball/ [snippet].
