# P3-office — the office screen like the mockup

Route `/office` = `src/app/(app)/office/page.tsx` (loaders, roles untouched) → `office-live.tsx` (client: `useOffice` 5 s / 20 s / none hidden, `useWorld`, the site's `World3D` passed in as `renderMap`) → `LegoOfficeScreen` (`src/lego/office/screen.tsx`, mockup `officeV2`).
Order: header + Amman clock · three counters · map («وين كل واحد هلق», World3D, zoom 1.75) with the real lines under it · «مكتبك» + queue at the door · goals (`GoalStrip`, only when there are goals) · الوكلاء · الفريق.
Desk = the mockup's station (`stationH` / `stationSVG`, Humaaans parts generated into `humaaans.ts`), not `deskH`/`.dk` (the mockup's office uses stations).

## Kept from the old office
New desk (`POST /api/team/actors`), «ترتيب» (`POST /api/team/desk-order`), switch a desk off/on (`PATCH /api/team/actors/:key`), character and logo buttons (pickers are the sheets lane's stubs), logo of a room from the map (`onRoom`, owner), search when the office is big (> 12 desks), the error line, the decisions with every rule of the decision card (actions in their order, «متأكد؟», agent options, «أجّل» times, money shown).

## Screenshots (390×844 @2x, light + dark; site beside the mockup)
`compare-{light,dark}-top.png` first screen · `compare-{light,dark}-full.png` the whole page · `site-*-desk-sheet.png` the desk sheet · `site-*-ask-sheet.png` the decision sheet (tap on a figure at the door). `mockup-*` are the mockup alone (its CDN three.js is blocked in the sandbox, so its map is the flat SVG one).

## Differences left
- Demo data: counters 0, no goals, no owner desk (the owner station says «أنت»).
- The site's shell (header, bottom bar) is the shell lane's.
- The sheet is wrapped in a fixed 520px frame (`layer.tsx`) because `#sheet` is absolute inside the mockup's `#app`; pickers (stubs) get their own frame from their lane.
- The 3D map keeps the world kit's own wrapper and controls (not the mockup's `.w3d` + 3 buttons).
- Pull-to-refresh of the old office is gone (the polling keeps the page fresh).
