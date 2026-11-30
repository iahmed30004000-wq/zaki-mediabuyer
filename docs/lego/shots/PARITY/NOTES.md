# LEGO PARITY P6 — the proof: mockup vs site

What this folder is: the mockup (`docs/lego/world-pack/mockup/index.html`) and the site, side by side, **with the same data**, as pictures and as a number. Everything here is made by two scripts you can run again:

```
MOCK_MODE=1 AUTH_REQUIRED=0 npx next dev -p 3316                      # a dev server (demo data, never bypasses auth)
NODE_PATH=$(npm root -g):$PWD/node_modules npx tsx scripts/parity-diff.ts  http://localhost:3316 docs/lego/shots   # pictures + report.json (exit 1 if any screen > 2 %)
NODE_PATH=$(npm root -g):$PWD/node_modules npx tsx scripts/parity-video.ts http://localhost:3316 docs/lego/shots   # demo-10s.webm + demo-10s.gif
npx tsx scripts/parity-extract-seed.ts                                # re-read the mockup's data.js into src/lego/fixtures/mockup-seed.json
```

## The numbers (390 × 844 wide, the whole length of the screen, 10/255 per channel)

| screen | light | dark | strict (no sub-pixel forgiveness) | note |
|---|---|---|---|---|
| الشركة (office) | **0.34 %** | **0.34 %** | 0.38 % / 0.37 % | the map and the line under it are left out (below) |
| المهام (tasks list) | **0.02 %** | **0.02 %** | 0.02 % | the mockup's «رجّع المثال» link is left out |
| المهمة (the builder, «جولة الليل للحملات») | **1.23 %** | **1.23 %** | 1.40 % | the site's run history is taken out of the page; real differences remain (below) |
| القواعد (rules) | **0.04 %** | **0.03 %** | 0.04 % | «أهدافنا» under the rules is left out |
| لوحة التحكم (dashboard) | — | — | — | the mockup has no screen for it: the site only (`dashboard-*-site.png`) |

All eight are under the 2 % gate. `report.json` has the exact counts per screen and the masks with their reasons.

**How a pixel is counted.** Both screens are drawn at 390 px, the same moment (02:24 in Amman, a Tuesday: `Date` is fixed in both pages), `Math.random` is a fixed sequence, `setInterval` does nothing, animations and transitions are off, both use the same face (Baloo Bhaijaan 2), the same colours (the mockup follows the browser's colour scheme, the site its theme cookie). A pixel differs when any channel differs by more than 10/255. A pixel that differs is forgiven when the other picture has a matching one within **one pixel** (a letter drawn a fraction of a pixel elsewhere) — and the same the other way round, so a line that is in one picture only is **not** forgiven. The «strict» column is the same count without that forgiveness. A page that is longer or shorter than the other counts the missing rows as different (unless they are masked). The percentage is `different / counted`, where counted leaves out the masked area.

## What is left out of the count, and why (the `masks` of `scripts/parity-diff.ts`)

| screen | what | why |
|---|---|---|
| office | the map (`#mapw .w3d`) | the mockup's is a three.js canvas loaded from cdnjs (**not reachable from the sandbox**: the mockup then draws a flat map) and the site's is the 3D world. Both are replaced by the same grey block so that everything around them lines up, and that block is left out of the count. The real 3D map is in `office-*-site.png`. |
| office | the line under the map (`#mlog`) | the mockup writes who walks where from its own timers and `Math.random`; the site writes what the world snapshot says. Both say «الكل بمكانه هلق». |
| tasks | «رجّع المثال متل ما كان» | the mockup's own button to reset its sample data (it keeps its state in the browser). The site has none. |
| builder | «آخر التشغيلات» + «كل التشغيلات والنتائج» | the task's last runs and the link to all of them are the site's own, under the chain; the mockup keeps no run history. Taken out of the page before the shot, so the dock lines up. |
| rules | «أهدافنا» under the rules | the mockup draws the goals in the office only. On the site the «+ هدف» of the office leads to the rules page and every goal is edited there. |

Not masked but different **by design** (the harness switches them off so the cards line up, the buttons stay on the site): «شغّلها هلق» on a task card (`canControl`), «ترتيب» / «مكتب جديد» are on in the office (the owner's), the pencil on a goal is next to «كيف نوصل؟».

## The same data

`/dev/parity/<office|tasks|builder|rules>` draws the **same lego screens** the production routes draw (`LegoOfficeScreen`, `TasksScreen`, `TaskPage`, `LegoRulesScreen`, `GoalStrip`) from `src/lego/fixtures/**` — the mockup's own seed (data.js: the seven tasks, the 40 piece kinds, the 18 rules, the 3 goals, the actors and their links), in the shapes the screens read (`OfficeView`, `InboxItem`, `RuleView`, `GoalView`, the tasks adapter's output). No network, no database. `tests/parity-harness.test.ts` runs the mockup's data.js and holds that the fixtures say the same (every rule's sentence word for word, the goals, the people, the words of the pieces, the file `mockup-seed.json` itself). The routes 404 on a production server unless the owner switched the demo on, `/dev/layout.tsx` gates the folder the same way, and only these routes import `src/lego/fixtures` (tested).

## What the work fixed on the site (found by the diff)

- **letter-spacing** — the site's `body` tightens every letter (`-0.011em`), asks for `optimizeLegibility` and smooths the glyphs; inside `.lego` the mockup's text is plain. Texts wrapped differently (a rule's «اللي» fell on the other line). `.lego` now resets all three (`SITE_ADAPT` in `scripts/lego-css.ts`).
- **`[dir=rtl] …` in the mockup's css** matched nothing on the site (`.lego` carries `dir` itself): the shimmer on a rule card sat in the middle of it. The scoper now writes both.
- **the rules strip (`.rlive.flash`)** — the mockup's icon «flash of light» (`.flash{opacity:0}`) shares a class name with the strip's green flash, so the strip stayed invisible after the first catch (the mockup has the same bug). Fixed in `SITE_ADAPT`.
- **`#top` twice** — the shell's header rules were written for every `#top` inside `.lego`, so the builder's own title row became a second fixed header covering the page (and the first-visit hint under it). They apply to the shell's header only now.
- **the goals** — «لازم 780 باليوم، وإحنا على 562» (whole numbers, no unit: it is in the chip above), «خلص الهدف قبل وقته», «نبّهني بس»; the pencil no longer wraps the sentence.
- **a number test** («تكلفة الطلب أكتر من 5$») is three chips like the mockup's, each opening the same test.
- **the words of the pieces** (the verb on a tile of «شو بعدها؟», what is written on the desk, the line in the tray) are the mockup's (`src/lego/tasks/mockup-words.ts`).
- **the office**: the credits line is at the end of the page (as in the mockup), not under the map; «ترتيب» does not make its row taller; an optional colour on a desk (`DeskView.color`, only the harness sets it) because the mockup's actors have colours outside the site's six tones.

## What still differs (honestly)

- **builder 1.23 %**: the title icon (the mockup draws a moon per task; the site draws a book — the site's jobs have no icon), the figures of the doers (the site draws its robots where the mockup uses the pictures of Claude and Muse; the harness has no avatar for them), and the words of two pieces (the site says «تكلفة الطلب» where the mockup says «تكلفة الطلب الحقيقي (×1.16)»; the metric labels are the site's, computed by code).
- **office / rules / tasks**: single letters and icon edges (a fraction of a pixel); nothing structural.
- The 3D map itself and the mockup's simulated walking/timers are not compared (the site's motion follows real state; the mockup's follows timers).
- **sheets** (the pick sheet, the desk sheet, the pickers) are not in the diff.

## The video (`demo-10s.gif`, `demo-10s.webm`, 390 × 844, 10 s)

Three clips of the real screens, joined: (a) the office loading — the first frame («عم نجهّز المكتب…», the counters, «الكل بمكانه هلق»), then the 3D world with the characters arriving; (b) the card «جولة الليل للحملات» running piece by piece, stopping at the fourth (the red tile, **«انقطعت · Claude استلم»**), Claude finishing it, and the lap closing; (c) a rule catching («مسكت 5 اليوم» rolls, the strip says what was caught).

**The video uses fixture states, not live runs: the sandbox has none.** Each clip is a page of the dev harness (`/dev/parity/live?seg=…`): the same screens, fed a short sequence of real-shaped states (`src/lego/fixtures/live.ts`: a world snapshot per step, a card's lamps and handoff per step, the rule catches) by a timer that lives in the harness route only. The components themselves stay free of timers, and the motion they play is the one production plays for the same states. The page also shows the site's own header and bar; the «وضع تجريبي — الأرقام أمثلة» line is the dev server's.

## Files

`scripts/parity-diff.ts` · `scripts/parity-lib.ts` (pure, tested in `tests/parity-diff.test.ts`) · `scripts/parity-video.ts` · `scripts/parity-extract-seed.ts` · `src/lego/fixtures/**` · `src/app/(app)/dev/parity/**` · `tests/parity-harness.test.ts`.
Per screen and theme (`<screen>-<light|dark>-…`): `mockup` (the mockup's screen, whole length) · `site-crop` (the site's, the same crop) · `diff` (red = differs, grey = left out) · `compare` (the first screenful, mockup left, site right) · `site` (the site's own 390 × 844 screen with its header and bar).
