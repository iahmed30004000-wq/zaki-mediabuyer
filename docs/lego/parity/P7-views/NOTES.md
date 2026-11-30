# P7 — more ways to see the tasks

`/tasks` keeps the mockup's cards as the default and adds a switch (`?v=timeline|doer|board|list`, remembered in localStorage): خط زمني · حسب المسؤول · لوحة الحالات · قائمة, with a name search. Same live refresh as the cards (`LiveRefresh`, one query); the clock for the «هلق» marker is a 30 s tick, not a poll.

- Data: `mapTasks` now also returns `day` (the moments of today from `buildDayBoard`, the old «جدول اليوم» rule), `nowIso`, and `CardExtra.doer` (the doer of most pieces). Nothing invented.
- View models (pure, tested): `src/lego/tasks/views/{model,timeline,lanes,board,list}.ts`; components next to them.
- Board: the six columns of the brief plus «مش اليوم» (an enabled task with no moment today) so no task is lost from it.
- Screenshots (390×844 and 1280×800, light and dark, each view) from `/dev/parity/tasks-views?v=…` (fixed day at 13:20 Amman, drawn through the real adapter).
