# LANES — the living 3D office, in parallel

One row per lane. **No path is owned by two lanes** (`tests/world-lanes.test.ts` fails if it happens). A lane edits **only** its owned paths; it imports everything else only through the Phase 0 stubs and contracts (`types.ts`, `world.ts`, `world-state.ts`, `motion.ts`, `world-api.ts`). A folder ends in `/**`. The machine-readable copy is `lanes.json`.

- Need a change in a shared file? Write it in the PR description under «طلب ملف مشترك»; do not edit the file. Phase 0 applies it in a small PR after the merge.
- Read for reference: the mockup (`docs/lego/world-pack/mockup`) and, for the W1–W3 lanes, the serial prototype on `origin/lego/w1-prototype` (read only: copy ideas, not files you do not own).
- Each lane works in its own worktree and branch `lego/w-<lane>`; the PR title is the one below; check yourself with `npx tsx scripts/lane-check.ts <lane>`.

## Contracts (Phase 0)
- `GET /api/world` → `WorldAnswer`: `{ ok, world: { at, systems, desks, events: { outages, fixes, packets } } }`, polled every `WORLD_POLL_MS` (3 s). An outage stays listed while it lasts; a fix and a packet are listed for `WORLD_EVENT_MAX_AGE_S` and played once by `id`.
- `roomPhase(world, systemKey)` (`src/core/world-state.ts`) says what a room is doing: idle · working · outage · fix. Props, screens, cable and sign all read it; none re-derives it.
- `WorldModule` / `CharacterFactory` (`src/components/ui/world/types.ts`): a lane implements its one stub file; the order is in `modules/index.ts` and `characters/index.ts`.
- `PATCH /api/world/appearance` (`WorldAppearanceInput`) and `POST /api/world/upload` (`WorldUploadAnswer`); the client calls are in `src/lib/world-api.ts`. Allowed addresses: `isWorldImage`.
- Motion vocabulary: `src/core/motion.ts` (`PieceMotion`, `CardMotion`, `RuleCatch`, `GET /api/rules/catches`).

## Lanes
| # | Lane | Round | Owned paths | May read | PR title |
|---|------|-------|-------------|----------|----------|
| 1 | **W1-assets** | 1 | `public/world/**`<br>`src/components/ui/world/assets.ts`<br>`tests/world-assets.test.ts` | `docs/lego/world-pack/assets/**`<br>`src/components/ui/world/types.ts`<br>`src/components/ui/world/host.ts`… (+ the contracts) | LEGO W1 · assets: the models and the pictures |
| 2 | **W1-scene-env** | 1 | `src/components/ui/world/modules/env.ts`<br>`src/components/ui/world/modules/rooms.ts`<br>`src/components/ui/world/env/**`<br>`tests/world-env.test.ts` | `src/components/ui/world/types.ts`<br>`src/components/ui/world/host.ts`<br>`src/components/ui/world/draw.ts`… (+ the contracts) | LEGO W1 · scene: sky, ground, streets, trees, lamps, lights and the room shells with their signs |
| 3 | **W1-home-room** | 1 | `src/components/ui/world/modules/home.ts`<br>`src/components/ui/world/home/**`<br>`tests/world-home.test.ts` | `src/components/ui/world/types.ts`<br>`src/components/ui/world/host.ts`<br>`src/components/ui/world/draw.ts`… (+ the contracts) | LEGO W1 · home: the office room (rug, TV, desks, sofa, coffee bar) |
| 4 | **W1-camera-input** | 1 | `src/components/ui/world/modules/camera.ts`<br>`src/components/ui/world/camera-controls.tsx`<br>`src/core/world-camera.ts`<br>`tests/world-camera.test.ts` | `src/components/ui/world/types.ts`<br>`src/components/ui/world/host.ts`<br>`src/components/ui/world/draw.ts`… (+ the contracts) | LEGO W1 · camera: drag, wheel, zoom buttons, pitch formula, taps |
| 5 | **W2-gltf-characters** | 1 | `src/components/ui/world/characters/gltf.ts`<br>`src/components/ui/world/characters/gltf/**`<br>`tests/world-gltf.test.ts` | `src/components/ui/world/types.ts`<br>`src/components/ui/world/host.ts`<br>`src/components/ui/world/draw.ts`… (+ the contracts) | LEGO W2 · people and bots in 3D (Quaternius + RobotExpressive) |
| 6 | **W2-billboard-chars** | 1 | `src/components/ui/world/characters/billboard.ts`<br>`src/components/ui/world/characters/billboard/**`<br>`src/components/ui/world/characters/nametag.ts`<br>`src/components/ui/world/characters/bubble.ts`<br>`tests/world-billboard.test.ts` | `src/components/ui/world/types.ts`<br>`src/components/ui/world/host.ts`<br>`src/components/ui/world/draw.ts`… (+ the contracts) | LEGO W2 · picture characters that walk, name tags and bubbles |
| 7 | **W3-room-props** | 1 | `src/components/ui/world/modules/room-props.ts`<br>`src/components/ui/world/props/**`<br>`tests/world-props.test.ts` | `src/components/ui/world/types.ts`<br>`src/components/ui/world/host.ts`<br>`src/components/ui/world/draw.ts`… (+ the contracts) | LEGO W3 · room props: server rack, lamp, standing stations, power panel, pole |
| 8 | **W3-screens-canvas** | 1 | `src/components/ui/world/modules/screens.ts`<br>`src/components/ui/world/screens/**`<br>`tests/world-screens.test.ts` | `src/components/ui/world/types.ts`<br>`src/components/ui/world/host.ts`<br>`src/components/ui/world/draw.ts`… (+ the contracts) | LEGO W3 · the animated canvas screens (working, outage, fixed) |
| 9 | **W3-power-pulses** | 1 | `src/components/ui/world/modules/power.ts`<br>`src/components/ui/world/power/**`<br>`tests/world-power.test.ts` | `src/components/ui/world/types.ts`<br>`src/components/ui/world/host.ts`<br>`src/components/ui/world/draw.ts`… (+ the contracts) | LEGO W3 · the cable, the pulses, the overhead lines, and the outage / fix look of a room |
| 10 | **W3-outage-fix-server** | 1 | `src/core/world-events.ts`<br>`src/server/world.ts`<br>`tests/world-events.test.ts` | `src/components/ui/world/types.ts`<br>`src/components/ui/world/host.ts`<br>`src/components/ui/world/draw.ts`… (+ the contracts) | LEGO W3 · the real outage / fix / packet events from the database |
| 11 | **W3-packets-steam** | 2 | `src/components/ui/world/modules/packets-steam.ts`<br>`src/components/ui/world/packets/**`<br>`tests/world-packets.test.ts` | `src/components/ui/world/types.ts`<br>`src/components/ui/world/host.ts`<br>`src/components/ui/world/draw.ts`… (+ the contracts) | LEGO W3 · data packets to the office, coffee steam, swaying trees |
| 12 | **W4-icon-motion-css** | 2 | `src/components/ui/motion/icon-motion.tsx`<br>`src/components/ui/motion/icon-motion.css`<br>`src/core/icon-motion.ts`<br>`tests/icon-motion.test.ts` | `docs/lego/world-pack/mockup/src/style.css`<br>`docs/lego/world-pack/mockup/src/app.js`<br>`src/components/ui/world/types.ts`… (+ the contracts) | LEGO W4 · icon motion: the .ax-* classes and the icon map |
| 13 | **W4-task-card-motion** | 2 | `src/components/ui/motion/task-card-motion.ts`<br>`src/components/ui/motion/task-card-motion.css`<br>`src/components/tasks/run-card.tsx`<br>`src/components/ui/mini-chain.tsx`<br>`tests/task-card-motion.test.ts` | `src/components/ui/world/types.ts`<br>`src/components/ui/world/host.ts`<br>`src/components/ui/world/draw.ts`… (+ the contracts) | LEGO W4 · task cards that move with the real run |
| 14 | **W4-builder-run-motion** | 2 | `src/components/ui/motion/run-motion.ts`<br>`src/components/ui/motion/run-motion.css`<br>`src/components/ui/run-steps.tsx`<br>`src/components/tasks/piece-chain-view.tsx`<br>`src/components/tasks/task-chain.tsx`<br>`tests/run-motion.test.ts` | `src/components/ui/world/types.ts`<br>`src/components/ui/world/host.ts`<br>`src/components/ui/world/draw.ts`… (+ the contracts) | LEGO W4 · the running piece in the builder's run view |
| 15 | **W4-rules-motion** | 2 | `src/components/ui/motion/rules-motion.ts`<br>`src/components/ui/motion/rules-motion.css`<br>`src/core/rule-catches.ts`<br>`src/server/rule-catches.ts`<br>`src/app/api/rules/catches/**`<br>`src/components/settings/sentence-rules.tsx`<br>`tests/rule-catches.test.ts` | `src/components/ui/world/types.ts`<br>`src/components/ui/world/host.ts`<br>`src/components/ui/world/draw.ts`… (+ the contracts) | LEGO W4 · rules that scan and catch, from the real run log |
| 16 | **W5-char-picker** | 2 | `src/components/tasks/char-picker.tsx`<br>`src/components/tasks/desk-sheet.tsx`<br>`tests/char-picker.test.ts` | `src/components/ui/world/types.ts`<br>`src/components/ui/world/host.ts`<br>`src/components/ui/world/draw.ts`… (+ the contracts) | LEGO W5 · «اختار شخصية» in the bot's desk sheet |
| 17 | **W5-logo-picker** | 2 | `src/components/tasks/logo-picker.tsx`<br>`tests/logo-picker.test.ts` | `src/components/ui/world/types.ts`<br>`src/components/ui/world/host.ts`<br>`src/components/ui/world/draw.ts`… (+ the contracts) | LEGO W5 · «حط شعار …» for a system and a bot |
| 18 | **W5-upload-api** | 2 | `src/app/api/world/upload/**`<br>`src/app/api/world/appearance/**`<br>`src/app/api/world/files/**`<br>`src/server/world-upload.ts`<br>`src/server/world-appearance.ts`<br>`src/lib/world-image.ts`<br>`tests/world-upload.test.ts`<br>`tests/world-appearance.test.ts`<br>`tests/world-image.test.ts` | `src/components/ui/world/types.ts`<br>`src/components/ui/world/host.ts`<br>`src/components/ui/world/draw.ts`… (+ the contracts) | LEGO W5 · upload and save the picture / logo (server + client resize) |
| 19 | **W6-perf-fallback** | 2 | `src/components/ui/world/modules/perf.ts`<br>`src/components/ui/world/fallback.tsx`<br>`src/components/ui/world/credits.tsx`<br>`src/components/ui/world/flat/**`<br>`tests/world-perf.test.ts` | `src/components/ui/world/types.ts`<br>`src/components/ui/world/host.ts`<br>`src/components/ui/world/draw.ts`… (+ the contracts) | LEGO W6 · pause when hidden, pixel ratio cap, reduced motion, the 2D fallback, the credits line |
| 20 | **W6-tests-shots** | 2 | `scripts/world-shots.ts`<br>`tests/world/**`<br>`docs/lego/shots/**` | `src/components/ui/world/types.ts`<br>`src/components/ui/world/host.ts`<br>`src/components/ui/world/draw.ts`… (+ the contracts) | LEGO W6 · proof: end-to-end tests and the screenshots |

## Owned by Phase 0 only (shared)
- package.json · package-lock.json
- prisma/** (schema and migrations)
- src/app/globals.css · src/app/layout.tsx · everything under src/app/(app)/**
- src/components/tasks/office.tsx · office-wall.tsx · src/components/ui/office-room.tsx · src/components/tasks/desk-sheet.tsx is NOT shared (W5-char-picker)
- src/components/ui/world/{types.ts, host.ts, draw.ts, world-3d.tsx, use-world.ts, index.ts}
- src/components/ui/world/characters/{driver.ts, index.ts}
- src/components/ui/world/modules/index.ts
- src/components/ui/motion/index.ts
- src/core/{world.ts, world-map.ts, world-walk.ts, world-state.ts, world-lanes.ts, motion.ts}
- src/server/world-snapshot.ts · src/app/api/world/route.ts · src/lib/world-api.ts
- tests/world-map.test.ts · tests/world-lanes.test.ts
- docs/** (except docs/lego/shots/** — W6-tests-shots) · scripts/ui-rules.ts · next.config.mjs

## The merge queue
One reviewer, one merge at a time: reject a PR that touches a path outside its lane (`scripts/lane-check.ts`) → rebase on main → lint + typecheck + vitest + build → merge. After each merge Phase 0 applies the shared-file requests of that PR in its own small PR.
