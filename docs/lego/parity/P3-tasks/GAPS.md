# P3-tasks — what the mockup has and the site cannot (yet) — «Parity»

- **Several clock times with different minutes** (the mockup's `+` chip: 05:00 · 06:30 · 08:00): the site's schedule is a cron with ONE minute field. The chips show and edit several hours that share a minute (09:30 و14:30); a time with another minute is refused with a sentence («الساعات لازم تكون بنفس الدقيقة»).
- **«كل 10 دقايق» / «نص ساعة»** (mockup `every`): the site's periods are 1 · 2 · 3 · 4 · 6 hours (`HOURLY_EVERY`).
- **Task icon change** («غيّر الأيقونة»): the job has no icon column; the card shows the icon of its first piece. The menu does not offer a change that would not be saved.
- **Template counters** («N مهام من مهامك هيك»): not shown (the site does not classify the owner's tasks by shape).
- **The try-run**: the mockup animates piece by piece with timers. The site's «جرّبها» is the dry run (`/api/workflow/:key/try`, touches nothing) shown at once as `.res` lines; the banner says «خلصت التجربة وكل القطع جاهزة» (not «اشتغلت»: nothing ran).
- **«مهمة جديدة»**: the mockup creates the task at once; the site opens «مهمة جديدة» with a DRAFT (sentence, template or empty) for the owner to approve («اعتمد المهمة») — nothing is saved by a tap in the sheet.
- **Characters**: drawn (art.js) — the picture presets of the mockup come with the sheets / pickers lane.
- Shared-file request (lead): `types.ts` `PickSlot.c` is the literal `1`; a closed list has no `c` in data.js — the adapter writes `0 as 1` for closed lists. Please widen to `c: 0 | 1`.
