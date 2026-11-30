# P3-sheets-motion — notes (lane P3-4)

What the lane ships (all under `src/lego/sheets`, `src/lego/motion`, `src/lego/adapter-shared.ts`; signatures of the lead's stubs unchanged):

- `LegoSheet` — mockup `sheet` / `closeSheet`: scrim click, ×, Escape, drag on the grab bar / title (touch like the mockup's document listeners; mouse and pen through pointer events), a pull in the body only when it is scrolled to its top and not from a field, the sheet follows the finger and closes past 90 px (else slides back in .18 s), the `{sh:1}` history entry (the phone's Back closes it; any other close goes back over it; a pick that opens the next sheet keeps the one entry), Tab trap, focus in / focus back to the opener, `prefers-reduced-motion` through the mockup's own CSS.
- `LegoPickSheet({pick, onClose, renderAv?})` (additive) — mockup `pickSheet(o)` (+ `ACT.opt` / `ACT.cus`). The mockup has no search box and no groups, so neither does this.
- `LegoToastHost` / `useLegoToast()` / `buzz()` — the always-present `#toast` (hidden, polite live region), 5.2 s with an undo, 2.4 s without, a second toast replays the entrance.
- `LegoCharPicker` («اختار شخصية», `.chgrid` / `.chop` / `.chop.up`, «بدون صورة (3D)») and `LegoLogoPicker` («حط شعار …», `.logo-row` / `.mini`) — save through `resizeToPng` → `uploadWorldImage` → `saveWorldAppearance`, invalidate `["world"]` and `["office"]`, toast, `onSaved`. They read the name of the desk / room from the `["world"]` query cache when it is there (title «شخصية <اسمه>» like the mockup), else say «اختار شخصية» / «حط شعار».
- `src/lego/motion`: `ICA`, `FX` (= `fxH`), `axOf`, `AxFx`, `AxIcon({n,on})`.
- `mapShared`: `S`, `ICA`, `CHOPT`, `logo`, `cimg` from the world snapshot (only addresses of the site's own storage, never a data URL).

## Decisions
- `src/lego` may not import `@/components` (tests/lego-outside.test.ts), so the pure helpers of the W5 pickers (`charTiles`, `ownPicture`, `logoPlan`, `logoFileProblem`, `logoErrorSentence`, `saveLogo`, `pickErrorSentence`) and the preset list are ported to `sheets/pick-helpers.ts` / `char-presets.ts`; tests/lego-sheets.test.ts holds them equal to the W5 originals and the presets equal to `ASSETS.chars`.
- The logo picker saves as soon as a picture is chosen (the mockup's `logoup`), not behind an «احفظ» step.
- `#scrim` / `#sheet` / `#toast` get an inline z-index (40 / 41 / 42): the mockup's 20 / 21 / 30 sit below the site's bottom bar (z-30) and header (z-20), which are in the page here but inside `#app` in the mockup.
- `AxIcon` draws its own `.ax` wrapper that fills the box it sits in; the mockup puts the `ax` classes on that box itself. A screen that needs the exact classes uses `axOf(ic,on).c` + `<AxFx g n/>`. (`.lego .pc.caught .pc-ic>.i` is a direct-child rule: the «caught» speed-up applies only in that exact-markup form.)
- `PickOpt.av` (a drawn actor) needs the office lane's `av()`; `LegoPickSheet` takes it as the `renderAv` prop, so there is no dependency between the lanes.
- `tests/lego-sheets.test.ts` already held the Google-Sheets piece tests (L18); the lane's tests are appended to it (it is the lane's owned test file).

## Verified in Chromium (390 × 844 × 2, a temporary local page, not committed)
Focus in / back on the opener · Tab and Shift+Tab never leave the sheet · Escape · Back (URL unchanged, history entry removed) · scrim · mouse drag from the grab bar and the title (60 px = follows then slides back, 130 px = closes) · touch drag by CDP (same) · a pull in a scrolled body does not close, at the top it does · pick sheet option, custom field with Enter, disabled option toast · toast with undo · char upload → the site's own «بلا تسجيل دخول ما بيتغيّر شي» sentence in the demo mode · logo wrong type sentence · 49 animated icons (`.ax` wrapper on each) · reduced motion → `animation-name: none`.
Screenshots: `*-site-vs-mockup.png` (left = the site, right = the mockup), light and dark; `icons-*` the 49 `ICA` icons with `on`; `sheet-dragging-site.png`.

## Visible differences left
- The mockup's character grid shows empty frames in the screenshots (its `chars/*.webp` files are not in the mockup folder); the site's show the real pictures.
- The site's bottom bar / header are the old shell until the shell lane lands, so they differ around the sheet.
