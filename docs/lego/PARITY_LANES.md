# PARITY LANES — the owner's mockup, on the live site, in parallel

The owner approved the mockup (`docs/lego/world-pack/mockup`). The site must match it: **parity, not redesign**. If the site and the mockup differ, the mockup wins (class names, DOM, CSS, Arabic copy word for word, RTL, tokens light + dark, radii, 4px lips, piece colours, spacing). Decision **D113** in `docs/DECISIONS.md`.

One row per lane. **No path is owned by two lanes** (`tests/parity-lanes.test.ts` fails if it happens, also against the world lanes). A lane edits **only** its owned paths; check yourself with `npx tsx scripts/parity-lane-check.ts <lane-id>`. A folder ends in `/**`. The machine-readable copy is `parity-lanes.json`. Same machinery as `docs/lego/world-pack/LANES.md`.

## The foundation (P3-0, merged first) — what every lane builds on
| File | What |
|------|------|
| `src/lego/lego.css` | The mockup's whole stylesheet under `.lego` (light + dark follow the site's `html.dark`). **Generated** by `scripts/build-lego-css.mjs` from `mockup/src/style.css`; `tests/lego-css.test.ts` fails if it drifts. Imported ONLY by `root.tsx`. |
| `src/lego/font.ts` | Baloo Bhaijaan 2 (`--font-baloo`) through `next/font`; only `.lego` uses it. |
| `src/lego/sprite.tsx` · `icon.tsx` | The mockup's Phosphor sprite (generated, byte-faithful) and `<Icon n="receipt"/>` = the mockup's `I('receipt')`. Every icon the mockup names exists (`tests/lego-sprite.test.ts`). |
| `src/lego/root.tsx` | `<LegoRoot>` = `<div class="lego" dir="rtl">` + sprite + face + css. Screens render inside it. |
| `src/lego/types.ts` | The mockup's DATA SHAPE (FAM · S · A · L · T · tasks · pieces · trig · rules RS · goals · sheets…), field names identical, each documented with its mockup line. |
| `src/lego/adapter.ts` | The barrel: `mapOffice` · `mapTasks` · `mapRules` · `mapGoals` · `mapShared`. Each lane fills ITS file (stub today); the header of each file has the real input types and the field-by-field mapping plan. |
| `/dev/lego` | A sample made of mockup classes (owner only), to eyeball css, face and icons beside the mockup. |

## Rules for every lane
- **Markup comes from the mockup**: copy the structure and classes from `mockup/src/app.js` / `scene2.js` / `art.js` as JSX inside `src/lego/<lane>/`. Raw `<button>`, `<input>`, hex colours, any text size, `.lego` classes are allowed there (D113). **Outside `src/lego`** (route pages, loaders, `src/components`) the CLAUDE.md UI ratchet still holds: `npm run ui:baseline` stays 0.
- **Route pages** (`src/app/(app)/…/page.tsx`) load the data (existing loaders / services, role checks untouched), call the adapter, and render `<LegoRoot>` + the lane's screen. Nothing outside `src/app` and `src/lego` imports `src/lego` (`tests/lego-outside.test.ts`).
- **Real data only**: the mockup's simulated timers (`tasksLive`, `rulesLive`, the walking characters, `runTask` sleeps) are replaced by REAL state (runs, rule catches, the world snapshot). Missing = «—», never 0. Motion: only transform/opacity/light, off under `prefers-reduced-motion`; no scale-pulsing.
- **Never fork a data system.** The adapter maps the existing services to the mockup shape; every write goes through the existing endpoints with `call()` (`src/lib/call.ts`). Role permissions keep working.
- A shared-file change (types, adapter signature, css, root, package, prisma, layout, globals) = write it under «طلب ملف مشترك» in the PR; the lead applies it. Blockers go to `docs/lego/parity/<lane>/GAPS.md` (owned by the lane).
- Each lane: own worktree + branch `lego/parity-<lane>`, PR title as below, tests in its own `tests/lego-*.test.ts`, screenshots (390 px, light + dark, side by side with the mockup) in `docs/lego/parity/<lane>/`.

## Lanes
| # | Lane | Owned paths | May read | PR title |
|---|------|-------------|----------|----------|
| 1 | **P3-office** | `src/lego/office/**`<br>`src/lego/adapter-office.ts`<br>`tests/lego-office.test.ts`<br>`src/app/(app)/office/**`<br>`docs/lego/parity/P3-office/**` | `src/core/office.ts` · `world.ts` · `world-state.ts` · `src/server/office.ts` · the world kit | LEGO PARITY P3-1: the office screen like the mockup |
| 2 | **P3-tasks** | `src/lego/tasks/**`<br>`src/lego/adapter-tasks.ts`<br>`tests/lego-tasks.test.ts`<br>`src/app/(app)/tasks/**`<br>`docs/lego/parity/P3-tasks/**` | `src/core/tasks-view.ts` · `pieces.ts` · `workflow.ts` · `run-state.ts` · `src/lib/tasks-view.ts` | LEGO PARITY P3-2: the tasks list and the builder like the mockup |
| 3 | **P3-rules** | `src/lego/rules/**`<br>`src/lego/adapter-rules.ts`<br>`tests/lego-rules.test.ts`<br>`src/app/(app)/rules/**`<br>`docs/lego/parity/P3-rules/**` | `src/core/sentence-rules.ts` · `goals.ts` · `pieces.ts` · `rule-catches.ts` · `src/server/sentence-rules.ts` · `goals.ts` | LEGO PARITY P3-3: the rules and the goals like the mockup |
| 4 | **P3-sheets-motion** | `src/lego/sheets/**`<br>`src/lego/motion/**`<br>`src/lego/adapter-shared.ts`<br>`tests/lego-sheets.test.ts`<br>`docs/lego/parity/P3-sheets-motion/**` | `src/core/world.ts` · `motion.ts` · `icon-motion.ts` · the char / logo pickers · `src/components/ui/motion/**` | LEGO PARITY P3-4: the sheets, the pickers, the icon motion and the toast |
| 5 | **P3-shell** | `src/lego/shell/**`<br>`tests/lego-shell.test.ts`<br>`docs/lego/parity/P3-shell/**` | `src/lib/nav.ts` · `src/components/shell/**` | LEGO PARITY P3-5: the bottom bar, the header and the desktop sidebar (wired by the lead) |

What each lane owns, in words:
- **P3-office** the office screen (`vOffice` / `officeV2`, the desks `deskH`, the desk sheet `deskSheet`, the approvals strip `askH`) and its adapter `mapOffice`. The 3D / flat map stays the world kit's (`src/components/ui/world/**`, lanes W1–W6) and is mounted where the mockup puts the map.
- **P3-tasks** the tasks list (`vTasks`, `liveH`, `miniOf`, `avsH`), the builder (`vBuilder`, `pieceH`, `sentH`, `trigH`, the tray `dockH`, the try-run banner) and `mapTasks`. `src/app/(app)/tasks/[key]/**` is in the lane when the builder needs it.
- **P3-rules** the rules screen (`vRules`, the rule card, the rule sheets) and the goals strip (`goalH`, `gcalc` from the site's `readGoal`, «كيف نوصل؟»), with `mapRules` / `mapGoals`.
- **P3-sheets-motion** the sheet and pick-sheet chrome (`sheet`, `pickSheet`, the scrim, drag-to-close), the character picker and the logo picker, the icon motion (`ICA`, `fxH`, `axOf`), the toast, and `mapShared`.
- **P3-shell** the visual port of `navH` (bottom bar), the header / clock (`topH`) and the desktop sidebar. It is **wired into the site's layout by the lead** (the navigation and routes are another change: `src/lib/nav.ts`, `src/components/shell/**`, `src/app/(app)/layout.tsx`).

## Owned by the lead only (shared)
`package.json` · `package-lock.json` · `prisma/**` · `src/app/globals.css` · `src/app/layout.tsx` · `src/app/(app)/layout.tsx` · `src/lego/{lego.css, root.tsx, sprite.tsx, icon.tsx, font.ts, types.ts, adapter.ts, index.ts, sample.tsx}` · `scripts/{ui-rules.ts, build-lego-css.mjs, lego-css.ts, build-lego-sprite.mjs, lego-sprite.ts}` · `tests/{kit-look.test.ts, lego-css.test.ts, lego-sprite.test.ts, lego-outside.test.ts, lego-adapter.test.ts, parity-lanes.test.ts}` · `src/lib/nav.ts` · `docs/DECISIONS.md` · `docs/PROGRESS.md` · `next.config.mjs`.
Regenerate the css / sprite only from a lead PR: `npx tsx scripts/build-lego-css.mjs` · `npx tsx scripts/build-lego-sprite.mjs`.

## The merge queue
One reviewer, one merge at a time: reject a PR that touches a path outside its lane (`scripts/parity-lane-check.ts`) → rebase on main → `npx tsc --noEmit` · `npm run lint` · `npm run ui:baseline` (all 0) · `npm test` · build → merge.
