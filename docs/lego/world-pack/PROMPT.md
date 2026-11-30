# WORLD_PROMPT — Media Buyer: the living 3D office + motion everywhere

Session: **zaki-mediabuyer** (repo `iahmed30004000-wq/zaki-mediabuyer`, site https://mediabuyer.zakiai.io)

## 1. Role
You are the lead front-end engineer on the Zaki Media Buyer site. You already shipped LEGO blocks L0–L24. You now port the owner's approved mockup "ليغو الميديا باير v13" into the real site, one-to-one in look and motion, wired to real data.

## 2. Context
- This zip is attached with this message. Unzip it to `docs/lego/world-pack/`. It holds:
  - `mockup/index.html` is the approved mockup. It is one self-contained page: open it locally and it runs (three.js r128 comes from cdnjs). In the mockup the 3D models are loaded from `models/NAME.json`. In the site, load the `.glb` files instead.
  - `mockup/src/*.js` and `style.css` are the readable sources for that page. The parts that are new since L24:
    - `world3d.js`: the 3D world, characters, camera and input.
    - `world3fx.js`: electricity, computers, outages, fixes, data packets, steam and swaying trees.
    - `map.js`: the walking state machine.
    - In `app.js`: `ICA`/`fxH`/`axOf` (icon motion), `tasksLive`, `rulesLive`, `charpick`/`charset`/`charup`, `logoup`/`logoBtn`/`logoApply`, `miniOf` with `.mtrack`.
    - In `art.js` and `scene2.js`: `chrIn` and `robot` support an image character (`a.img`).
    - `style.css`: every block after the comment `/* ───── حركة المهام` to the end of the file.
  - `assets/models/*.glb`: Quaternius Ultimate Animated Characters (CC0) and RobotExpressive (CC0, three.js examples). They are already slimmed, and they keep only the clips the code uses.
  - `assets/chars/*.webp`: the owner's character images. They are muse, claude, grok, red, girl, and dot0 to dot11. The owner supplied them himself. Use them as-is, as preset choices.
- Existing site components to extend, never fork: `src/components/tasks/office.tsx`, `office-wall.tsx`, `ui/office-room.tsx`, `piece-chain-view.tsx`, `task-chain.tsx`, `desk-sheet.tsx`, and the rules screen.

## 3. Task — blocks W1→W6, one PR each, auto-merge when green (same flow as L-blocks)
- **W1 Assets + 3D shell.**
  - Copy `assets/models/*.glb` to `public/world/models/` and `assets/chars/*.webp` to `public/world/chars/`.
  - Add `three` from npm, and import `GLTFLoader`, `SkeletonUtils` and `RoundedBoxGeometry` from `three/examples/jsm`.
  - Make a client-only `<World3D>` with dynamic import and `ssr:false`, placed where the office map is now. It needs:
    - the same lights, ACES tone mapping and sRGB output as the mockup;
    - the same sky, ground, streets, trees and lamps;
    - the home room (rug, wall TV, desks, sofa, coffee bar with steam);
    - the room shells with their angled signs.
  - Controls: drag to pan, wheel or the +/− buttons to zoom from 0.6 to 3, default zoom 1.75, and the camera pitch lowers as you zoom in (same formula as the mockup).
  - Fall back to the current 2D map when WebGL is missing.
- **W2 Characters.**
  - Port `w3Model`: Quaternius for people and RobotExpressive for bots, with the same recolouring by role and skin, and no Worker models.
  - Ahmad is `Casual2_Male`: dark grey t-shirt, black hair, dark pants.
  - Clips: walk, idle, work, yes and fail, with cross-fades.
  - Port the image-character billboard `w3Bill`:
    - a desk with an `avatarUrl` renders as a sprite that walks, waddles, floats if it is round, and shakes red when blocked;
    - default presets are muse → `muse.webp`, claude → `claude.webp`, grok → `grok.webp`.
  - Name tags show the desk logo when one is set.
- **W3 Rooms that live on real data.**
  - Port `w3RoomFx`/`w3Fx`: the server rack with LEDs, the desk lamp, 3 standing workstations, the animated canvas screens, the power panel, the pole and the cable with moving pulses, and the overhead power lines between poles.
  - Drive them from the database, not from timers:
    - A room is "working" when a desk is executing a step on that system now. The screens then scroll fast, and the cable and floor take the desk's colour.
    - An **outage** is a real stuck or failed run step on that system, or a link whose reach is `bad` that a run tried to use. Show the red floor, the red "انقطع الاتصال" screens, sparks, the red cable, and the sign `⚡ انقطعت الوصلة`.
    - A **fix** is when Claude's handoff for that step completes. Show the green ring, the "رجع شغّال" screens, and `✓ رجعت الوصلة`.
    - A **data packet** flies from the room to the home office when a step finishes.
  - Read the data through the existing live channel (SSE or poll) that the office already uses.
- **W4 Motion in tasks and rules, driven by real run state.**
  - Port the `ICA` map, `fxH` and all `.ax-*` CSS.
  - The current piece of a live run animates its own icon: the cursor clicks, the calculator floats numbers, the broom sweeps, the bell rings, and so on. Apply this in three places:
    - task cards (`miniOf`);
    - the running piece in the builder's run view;
    - every active rule icon.
  - Task cards get:
    - a conic ring on the current piece;
    - a current flowing through done pieces;
    - a flip-in when a piece completes;
    - a striped belt `.mtrack`;
    - on a failed step, `.zap` on the piece, `.jolt` on the card and the pill «انقطعت · Claude استلم»;
    - `.lap` on finish.
  - Rules get the scan sweep. When a rule actually blocks something in a run log, `.caught` runs with the `.grab` chip showing the real message, the counter rolls, and the ticker line shows the real message.
  - Remove the mockup's simulated `tasksLive` and `rulesLive` timers and feed the same DOM updates from real events.
- **W5 Character and logo pickers.**
  - In the desk sheet for bots, add «اختار شخصية». It opens a grid of presets from `public/world/chars` plus «صورة من عندك»: an upload, resized client-side to 512px high, PNG, stored with the site's existing upload storage.
  - Add «حط شعار …» per system, in the system or room sheet, and per bot. It is shown on the 3D room sign and next to the bot's name.
  - Save to the database: `Desk.avatarUrl`, `Desk.logoUrl` and `System.logoUrl`. Use an additive migration only.
- **W6 Polish and proof.**
  - Pause rendering when the tab is hidden or the canvas is off-screen, and cap the device pixel ratio at 2.
  - Respect `prefers-reduced-motion`.
  - Keep the credits line: «رسومات الناس: Humaaans، Pablo Stanley · شخصيات 3D: Quaternius وRobotExpressive (CC0)».
  - Take screenshots per block to `docs/lego/shots/W1…W6` on a 390×844 viewport, light and dark.

## 4. Constraints
- Match the mockup one-to-one: colours, sizes, timings and Arabic copy, word for word. RTL throughout.
- No scale-pulsing on cards. The owner rejected it. Motion is translate, rotate, opacity and light only. The icon effects in `.ax-*` are already approved.
- Never fake activity in production. Every animation reflects real state. The idle states are the calm ones in the mockup.
- Extend the existing components and data model. Do not create a parallel office, tasks or rules system.
- No new env vars. Any keys or links are set inside the site's settings.
- Do not ask questions; follow this plan. If something truly blocks you, note it in `docs/lego/GAPS.md` and continue with the next block.

## 5. Output format
Use this shape for each block:
- the PR title `LEGO W<n>: …`;
- a short Arabic summary of what changed;
- the list of files;
- the screenshots;
- the test results.

When W6 merges, send one final report with the list of GAPS.

## 6. Quality gates
- There are no console errors. All 19+ characters load, and the 2D fallback works with WebGL disabled.
- On a mid-range Android phone it renders at ≥ 40 fps at the default zoom.
- Forcing a failed step on a system in the test database shows the outage within 3 s. Completing Claude's handoff shows the fix.
- The vitest suite passes, plus new tests for the outage/fix derivation and the avatar and logo save paths.
- The screenshots visibly match `mockup/index.html` side by side.

## 7. Activation
Start W1 now. Continue through W6 without stopping. Merge each block yourself when CI is green.
