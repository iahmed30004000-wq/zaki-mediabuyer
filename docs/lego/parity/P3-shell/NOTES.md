# P3-shell — the bottom bar, the header and the desktop sidebar like the mockup

What was built (all in `src/lego/shell/`, wired by `src/app/(app)/layout.tsx`):
- `bars.tsx` — `LegoBottomNav` (`nav#nav` + `.nv`, the open place on `.nv.on`, the «＋» in the middle slot as an ink key with the 4px lip, the number waiting on the office) and `LegoSidebar` (the same bar upright from 900 px: same icons, names, order; «＋ جديد» is the mockup's `.btn`; the settings at the bottom).
- `top-bar.tsx` — `LegoTopBar` (`#top`: `.tic` + the place's name as the page's one h1, a second line that is the question of the place, or the day and the time in Amman on `/office` `/tasks` `/rules`; buttons are `.ib`: the site's full stop, the bell with its number, «⋯»).
- `panels.tsx` — the four panels as the mockup's sheet (`LegoSheet`, `.opts` / `.opt`): «＋» (what can be started, per capability), the bell (the last 30 notices, «علّم الكل مقروء»), «⋯» (بحث · اسأل المساعد · صاحي/نايم for the owner · شو هاي الصفحة؟ · الإعدادات · تسجيل الخروج), and «شو هاي الصفحة؟» with «فرجيني».
- `data.tsx` — what the layout tells the shell (the role's places, the inbox count, the capabilities, settings, signed-in, role name). `src/lego` may not import `src/components`, so the layout hands plain values, plus the site's `KillSwitch` as a slot (`stop`), and the three window events (`events.ts`) open the site's search box, the assistant and the tour (`TourListener`).
- `offline.tsx` — a line while the browser is offline (the browser's own online / offline events).

Why the page is NOT inside `.lego`: the mockup's stylesheet resets `margin` and `padding` on everything under `.lego` (`.lego *`), and that rule ties with Tailwind's utilities and wins, which strips the spacing of every page of the site's own (settings, inbox, numbers…). So the bars live in one `<LegoRoot className="shl-chrome">` (display: contents; each bar is `position: fixed`) and the page sits beside it in a plain column with room for them. A mockup screen renders its own `<LegoRoot>` (the `.shl-main > .lego` rule makes it full-bleed). The floor behind both is the mockup's `--floor`, written once (light + dark) in `shell.css`.

Removed: `components/shell/{bottom-nav,sidebar,page-header,header-menu,bell,plus-sheet,mode-menu-item}.tsx` (their logic moved to `src/lego/shell`). «مين شغّال» (the agents strip) is no longer in the sidebar: the office screen shows it.

Open points: see the PR («طلب ملف مشترك»).
