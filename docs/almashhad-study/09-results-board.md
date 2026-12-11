# 09 — The results board: every task and its latest result, on one board

Mock-up: `prototype/results-board.html` (one file, offline, invented data, Arabic, right-to-left; it is downloaded and opened in a
browser). Four screen recordings of it, in `prototype/video/`:

| Recording | Shows |
|---|---|
| `board-390.mp4` (a phone, 390 px wide, 90 seconds) | a walk through the board: the columns, a card opened, the buttons, a request and its decision, the filter, the list, the timeline, «تخصيص السبورة», the scripted day |
| `board-1280.mp4` (a wide screen, 81 seconds) | the same walk, wide |
| `board-390-stars.mp4` (59 seconds) | the view «المشاهير» of §13 on the phone: a candidate is handed to somebody, a message and a reply are logged, a deal is asked for and approved, the record, the filter, the list and the timeline |
| `board-1280-stars.mp4` (56 seconds) | the same walk, wide |

Screenshots, in `prototype/screenshots/`:

| Picture | Shows |
|---|---|
| `board-390-01-need.jpg` | the phone: the view switch, the saved views, the search, the four counters, and the column «بدها قرارك» |
| `board-390-02-problem.jpg` | «فيها مشكلة»: a danger card, a run that stopped at a step, a slot that was missed |
| `board-390-03-running.jpg` | «شغّالة هلق»: the lamps of the steps and the moving light |
| `board-390-04-done.jpg` | «خلصت»: the latest result of each task; a run that found three things is one pile |
| `board-390-05-buttons.jpg` | «⋯» on a card: its buttons grouped by class, each with one line that says what it does |
| `board-390-06-sure.jpg` | a button that has no way back asks first |
| `board-390-07-full.jpg` | a card opened to the full screen: the things it found, each with its facts, their sources and its own buttons |
| `board-390-08-request.jpg` | «اطلب تيست»: the decision card as it will appear in «بانتظارك», shown before it is sent |
| `board-390-09-decision.jpg` | «شوف القرار»: the decision card |
| `board-390-10-filter.jpg` | the filter sheet, with the line that says how many tasks the choice leaves |
| `board-390-11-list.jpg` | the same results as a list, by day |
| `board-390-12-timeline.jpg` | the timeline: the week on top, then the chosen day hour by hour |
| `board-390-13-customize.jpg` | «تخصيص السبورة» |
| `board-390-14-compact.jpg` | the compact density, the whole page |
| `board-390-15-stars.jpg` | the view «المشاهير»: one card per page, in the column of the stage its talk has reached |
| `board-390-16-star-reply.jpg` | «سجّل الرد»: the reply is one of five fixed choices, never typed text |
| `board-390-17-star-deal.jpg` | «اطلب اتفاق»: the decision card before it is sent, with «سعر الاتفاق —» and «بتشوفه إنت بس» |
| `board-390-18-star-full.jpg` | a page opened: the decision that waits, the stage it reached, its three facts |
| `board-390-19-star-record.jpg` | «سجل التواصل»: every contact with that page, newest first |
| `board-390-20-stars-list.jpg` | the pages as a list, one row a page |
| `board-1280-01-board.jpg` | the wide screen: four columns side by side |
| `board-1280-02-full.jpg` … `board-1280-06-customize.jpg` | the full screen, the decision card, the list, the timeline and the customize sheet, wide |
| `board-1280-07-stars.jpg` … `board-1280-09-stars-timeline.jpg` | «المشاهير» wide: the six columns, the list, and the timeline of every contact |

This is a design and a mock-up. It changes no code, no task and no setting. Building it waits for Ahmad's decision.

**Added 11/12, on Ahmad's words of that day** (three sections; the board's mock-up was not redrawn): §15 «صيد المنتجات» as one
funnel with the «نجرّبه؟» card · §16 «المشاكل» as cards with an owner · §17 the short face (one number, one state, the decision
button) and Telegram as one line with one link. Their before-and-after examples are drawn in `prototype/before-after.html`
(pictures: `prototype/screenshots/before-after-390-01-video.jpg` to `-05-details-open.jpg`, and the same five at 1280). The
mock-up and the recordings listed above are of 10/12: where they show three facts and two buttons on a card's face, §17 is the
rule.

## 1. What Ahmad asked for, and what the results tab is today

His words (10/12): «النتيجة لازم تكون أنظم وفيها تاريخ وفلاتر وقوائم عرض وأكثر تفاعل وأزرار… بس لازم ينظم.» He approved that a result
becomes a card (`08-result-cards.md`) and that results stay in the media buyer, not in «المشهد».

Today «المهام ← النتائج» is one flat list. The page is `src/app/(app)/tasks/results/page.tsx` (95 lines), and the line numbers in
this list are its own:

- the last 60 lines (line 39), each one the task's name, a state and a summary cut at 160 characters (`src/server/reports.ts:34`);
- three filters: الإعلانات or التشغيل, one day, one task (lines 35–37), under the country the person chose for the whole site
  (line 38; `src/lib/tasks-view.ts:373-374`). Nothing can be saved, and there is no search;
- the same result twice in a row folds into one line with «× N» (line 77). That is all the history there is;
- two things that belong to no task: the morning, weekly and monthly reports, as lines marked «دوري»
  (`src/server/reports.ts:61-62`), and one last line that counts the runs left out because they said nothing
  (`src/lib/tasks-view.ts:375-377`);
- a line opens the report. **No button acts on a result.** The buttons that exist (retry, skip, cancel) are on the run's own page;
- a run that waits for a decision, a request nobody took yet and a slot that was missed are lines of the same flat list, each
  with its state as one word (line 76): they are written with a summary like any other run (`src/server/handoffs.ts:280`;
  `src/jobs/watchdog.ts:116`). Nothing sets them apart, and nothing can be done about them from this page. The live picture is
  under «هلق». So "what happened" and "what is happening" are two screens, and neither shows every task at once.

## 2. The design in one page

**Every task appears once, with its latest result, in the column that says what it needs from you.**

1. **Where:** inside «المهام ← النتائج». No new place and no new tab.
2. **Three ways to see the same results**, behind one switch: سبورة · قائمة · خط زمني.
3. **Four columns:** بدها قرارك · فيها مشكلة · شغّالة هلق · خلصت. A fifth, «جاية اليوم», is off until Ahmad switches it on.
4. **The card:** what kind it is, the task, one state, the result in one line, three facts with their sources, at most two buttons.
5. **The full screen:** a card opens to the whole screen with everything about it: what it found, what changed since last time,
   its last runs, who pressed what, and all its buttons.
6. **History on every level:** seven lamps on the card, the last runs and the record inside it, and the timeline for the week.
7. **Filters, search and saved views:** a saved view is a named set of filters with a live count («شو بدّه مني 5»).
8. **Buttons in four classes**, told apart by their first word: «اطلب…» asks for approval, «ابعت…» and «كلّف…» make work for
   somebody, a plain verb acts at once, and a link opens a page.
9. **Motion that means something:** a card arrives, moves to another column, opens, finishes, stops; gold breathes; a running task
   shows moving light.
10. **One setting** holds the board's shape, and Ahmad edits it from «تخصيص السبورة».
11. **«المشاهير»** (his addition of 10/12): talking to pages that could promote a product is a task of the media buyer, and each
    page is one card. A saved view turns the same board into six columns, one for each stage of the talk (§13).

### The choices, and why in one line

| Chosen | Instead of | Why |
|---|---|---|
| The board lives in the tab «النتائج» | a fifth place, or tabs inside the tab | the site's rule is four places and two levels (`CLAUDE.md`; the tab is `src/lib/nav.ts:62`), and it is where he already looks for results |
| One card per task, with its latest result | one card per run | 48 running tasks make about 1,267 runs a week (`07-tasks-review.md`): a board of runs is the wall again. Older runs are one tap away, inside the card |
| Columns by what the task needs from Ahmad | the seven states of the existing «لوحة الحالات» (`src/lego/tasks/views/model.ts:77-85`) | he reads it in the order he acts: decide, fix, watch, read. Four columns fit 1280 px with no sideways scroll |
| «بدها قرارك» first | newest first | the board's job is to say what needs him. Order by time is the timeline's job |
| A run that found several things is one card with a pile | one board card per found thing | three product ideas from one run would push every other task off the first screen. Each thing keeps its own buttons inside |
| At most two buttons on a card, the rest under «⋯» | every button on the card | at 390 px a third button wraps to a second row and the card grows by a third |
| The class of a button is its first word | a colour per class | red and gold are taken (danger, needs you), and a word also works for a screen reader |
| «اطلب…» only makes a decision card | acting at once | the repo's rule: a spend or a change on Meta is approved on the site. The board itself never touches an ad |
| A direct button with a way back shows «تراجع»; one without asks first | a confirm on everything, or a promised undo | the run buttons in the code have no undo (`src/server/run-actions.ts`). A promise the system cannot keep is worse than one question |
| Board, list and timeline behind one switch | three pages | one filter and one saved view work on all three. It is a view switch, like the five views «هلق» already has (`src/lego/tasks/views/model.ts:9-19`), not a tab |
| A saved view is a named filter | fixed sub-tabs per kind | Ahmad makes his own («قائمة التيست», «مشاكل الإعلانات») without a developer, and no second level of tabs appears |
| «المشاهير» is a saved view that changes the board's columns to the stages of a talk | a fifth place, a tab inside «النتائج», or one more wide card in «خلصت» | "who is where" is a question about stages, and a view of the same board keeps the four places and the two levels |
| One versioned setting for the board's shape | values in the code | his rule: nothing fixed in code. The setting store already keeps every version and can go back to any (`src/server/settings.ts:125-175`) |
| Motion only for a real change | decoration | the site's motion contract (`src/core/motion.ts`), and it is what makes a board readable at a glance: the eye goes to what moved |

## 3. The board

### Columns

| Column | A task stands here when | Read from |
|---|---|---|
| **بدها قرارك** (gold) | its latest run waits for the owner's answer, or somebody pressed an «اطلب…» button on one of its results | an open decision that names the task or its run; for «اطلب تكبير», a waiting change set on the card's campaign or ad set (§7) |
| **فيها مشكلة** | its latest run failed, was lost or stopped at a step; or it waits for somebody to hand something over; or it was asked for and nobody took it in time; or its slot passed with nothing; or its latest result is a danger alert | the run's state (`failed · lost · missed`; `waiting` with a failed step or with an open handover; `queued` past the task's grace); the state of the result card |
| **شغّالة هلق** | a run is going, or was asked for and still waits, inside its grace, for its agent to take it | the run's state (`running`, or `queued` inside the grace) |
| **خلصت** | its latest run ended and asks for nothing: it finished, or a person cancelled, closed or dismissed it (the word on the card says which) | the run's state (`ok`, or `skipped` and why it ended); newest first |
| **جاية اليوم** (off by default) | it has a slot later today and nothing from today yet: its latest run ended on an earlier day, or it has no run in the days the board looks back over | the day's plan that «جدول اليوم» already computes |

**One order decides the column: the first line that fits wins.** These five lines are the first lines of the pure function of
step B1. The mock-up follows the first three and the last; its «جاية اليوم» is simpler (§12).

1. A decision is open about the task, its run or one of its results: «بدها قرارك», whatever the run is doing. The card keeps
   what the run says: a danger keeps its red word and its red edge there, and a card that waits never offers «شغّلها كمان مرة».
2. A danger alert, or a run that failed, was lost, stopped at a step, waits on a handover, is stuck in the queue or missed its
   slot: «فيها مشكلة».
3. A run that is going, or that waits to be taken and is still inside its grace: «شغّالة هلق».
4. A slot later today and nothing from today yet (its latest run ended on an earlier day, or it has no run in the days the
   board looks back over): «جاية اليوم», when that column is on. The card keeps the result of its last run and says when the
   next one is due.
5. Otherwise «خلصت»: its latest run ended and asks for nothing. A task that already ran today stays here with today's result,
   even when it has another slot tonight.

**A column that is switched off hides nothing.** «بدها قرارك» and «فيها مشكلة» cannot be switched off; they can be renamed and
moved (decision 26 shows him this). When «شغّالة هلق» or «خلصت» is off, its tasks are counted in the line under the board
(«N مهام بأعمدة مطفية»). When «جاية اليوم» is off, which is the default, its tasks stand in «خلصت» with their last result, and a
task with no run in the days the board looks back over is not on the board: it is in «كل المهام» and in «جدول اليوم».

The columns follow a grouping the site already has. `jobStatus` gives every task one word for its state, the same on every screen,
and `jobCounters` groups those words: a task that is switched on, a run that goes and a run that waits to be taken count
together, and stopped, stuck and missed count as a problem; in its own words, "a request that waits in the queue is not a
problem" (`src/core/jobs.ts:82-95` and `:108-113`). A run that waits on a handover with no failed step is one of those problems
already: the site calls it «واقفة — بدها حدا» (`:89`; the run is written so at `src/server/handoffs.ts:280-281`).

The results board keeps that grouping and adds two splits. A run that waits for the owner's decision leaves the problems and
stands in «بدها قرارك». And a run that waits to be taken moves to «فيها مشكلة» once it is past its task's grace, which is the
moment the site's watchdog calls it stuck (`src/core/watch-plan.ts:208-213`). The board cannot read the watchdog's
verdict: a row is left only when the task's own list asks for that notice (`src/server/events.ts:37`). So the board computes the
same verdict from the same pure plan, and the board and the bell never disagree.

The existing «هلق ← لوحة الحالات» draws seven columns from the same facts (`colOf`, `src/lego/tasks/views/model.ts:93-105`).
Nothing is guessed: a task with no run in the days the board looks back over is not on it (it is in «كل المهام»), unless
«جاية اليوم» is on and it has a slot later today.

Order inside a column: a danger first, then the longest wait, in «بدها قرارك»; danger first, then the newest, in «فيها مشكلة»; the earliest start
first in «شغّالة هلق»; the newest first in «خلصت». «خلصت» shows the last four with «عرض الكل (N)»; the number is Ahmad's setting.

On a phone the board shows one column at a time. Four counters stay on top, each a button with the column's name and its count;
a tap or a sideways swipe changes the column, and the counter that received a card flashes once. At 1024 px and wider the columns
stand side by side. A line under the board says how many tasks are shown, how many a filter hides and how many stand in a
column that is switched off. Nothing is hidden silently.

**How the board stays current.** It adds no new kind of question: it joins the one that the screens of «المهام» which show a
run already share: every 5 seconds while a run is going, every 30 otherwise, and not at all while the tab is hidden (`useLive`,
`src/components/tasks/live.tsx:21-30`; `src/core/jobs-live.ts:152-154`). The cards of «شغّالة هلق» are drawn from that answer, which
carries the steps of each going run. The rest of the board is read again when the answer says something changed, at most once in
30 seconds (`LiveRefresh`, `src/components/tasks/live.tsx:36`; `REFRESH_GAP_MS`, `src/core/jobs-live.ts:168-169`). So a running card
moves within seconds, and the other columns within half a minute for whatever the live answer carries: a run that begins,
changes its state or its step, or goes away. Three moves of a card are not in that answer, because only time moved or the run
had ended: a run that was asked for passes its grace, a slot passes with nothing, and a request is made or answered on a run
that has ended. For those the board reads itself again at a slow pace of its own, every few minutes (§11, B1). No second timer
and no open line to the server are added.

It is a new cost all the same, and step B1 counts it. Today's results page itself asks the server nothing after it loads: it mounts
neither `useLive` nor `LiveRefresh`. Each open board will ask every 5 seconds while any run on the site is queued, running or
waiting, and a run that only waits for the owner's decision counts (`src/core/jobs-live.ts:153-154`), so one card in «بدها قرارك»
keeps that pace for as long as it waits. Each answer is four or five queries over whole rows (`loadLive`,
`src/server/jobs-live.ts:14-26`). §11 says what B1 does about both.

**Who sees what.** The page opens for six roles: the seven that hold `work.view` (`src/core/roles.ts:92`) less the viewer,
whose bar has no work place (`:130` and `:183`). Today's reads already answer by role:
a result only for a role that holds the task's area, the money numbers only with `money.view`, a decision only for a role whose
inbox holds it (`src/core/run-access.ts:10-19`; `src/server/reports.ts:68-70`). Every read the board makes goes through the same
guards, and the counters count only the cards that person may see. Somebody who may not see a decision still sees the card in
«بدها قرارك», with the words «بانتظار قرار المالك» and none of the decision's title, its amount or who asked. The board also
keeps the country the person chose for the whole site, as the page does today (`src/app/(app)/tasks/results/page.tsx:38`): it
shows the tasks under that country.

### The card on the board

| Part | Rule |
|---|---|
| Kind and task | the kind's icon and word (the eight kinds of `08-result-cards.md` §4), and the task's name |
| One state | the site's own word for the run's state (`src/core/jobs.ts:63-75`), or the state of the result from document 08. The mock-up shows «بدها قرارك» (gold) · «خطر» (red) · «واقفة · بدها حدا» · «فاتت» · «شغّالة» · «جديد» · «تغيّر» · «شفناه قبل ×N» · «للعلم» |
| The result | one line: what the run found or where it stands |
| Steps | only while it runs or where it stopped: a lamp per step and one sentence («الخطوة 3 من 5: …») |
| Picture and facts | the card of document 08, as drawn on 10/12: the kind's drawn shape where a picture would stand, three facts at most, each with its source; a missing value is «—». *From 11/12 the face carries one number and the rest opens behind «التفاصيل» (§17). A real picture is not in the eighteen steps (§11, B8).* |
| One warning, one change | «السعر مش منشور» · «تغيّر: +4 إعلانات من آخر مرة» |
| Marks | what somebody already did with it: «بقائمة التيست» · «عند التصميم» · «وافقت» · «مسكّتة لبكرا الصبح» |
| Buttons | two at most, then «⋯» |
| Bottom line | the hour (the day too when it is not today), who ran it, and seven lamps: its last seven runs |

A run that found several things is **one card with a pile behind it** («صيد المنتجات · 3 بطاقات») and one button, «شوف الـ3 وقرّر».
The gold state has a soft halo that breathes; a running card has a thin line of light moving along its top edge; a danger card has a
red edge. Gold and red mean nothing else on the page; §10 lists every place each of them is drawn.

### The card opened to the full screen

A tap anywhere on a card opens it from its own place to the whole screen, and closing sends it back there. Top to bottom:

1. the state, the result's line, and when; when it waits for him, the decision's title, who asked, and «شوف القرار»;
2. **وين وصلت:** the steps, while it runs or where it stopped;
3. **شو لقت (N):** each found thing as its own card of document 08, with its own state, its marks and every button of its kind
   that still applies;
4. **شو تغيّر عن آخر مرة:** the numbers that moved, the old value struck through and the new one beside it;
5. **آخر التشغيلات:** the task's last seven runs, each with its day, its hour and its lamp;
6. **السجل:** the last twelve lines of what happened to it, newest first, runs and people together («إنت: طلبت تيست…»);
7. **أزرار المهمة:** the buttons that act on the task itself (run again, mute, the run's page).

## 4. History and dates

| Where | What it shows | Built from |
|---|---|---|
| Seven lamps on every card | the last seven runs at a glance: good, stopped, waited for a decision, missed | the task's last runs; the kit has the lamp (`src/components/ui/lamp.tsx`) |
| «آخر التشغيلات» | the same seven with day and hour | the runs |
| «شو تغيّر عن آخر مرة» | was → now for each number that moved | the numbers of this run against the run before it; the kit has the part (`src/components/ui/was-now.tsx`) |
| «السجل» | who did what, and when: a retry, a request, an approval, a task sent | the audit log, which every one of these doors already writes (`AuditLog`, `prisma/schema.prisma:83`). Each line is a fixed sentence chosen by the action's name. The row's stored "before" and "after" are never shown: they hold a decision's title and amount, a task's title, a whole setting. A line about a decision or an amount is shown only to a role the guards of §3 let see it |
| «شفناه قبل ×N» · «تغيّر» | the memory of a found thing | the "seen before" table of plan step T5 |
| The timeline | the week as seven days, each with a bar of how its runs ended; then the chosen day hour by hour, with a «هلق» line, what is still to come today, and what he himself pressed | the runs, the day's plan, the audit log. The week's bars are counted in the database; only the chosen day's rows are read |
| The list | the runs by day, with four orders: الأحدث أول · الأقدم أول · حسب المهمة · اللي بدها شي أول. It opens on today and adds one day at a time («يوم أقدم»): a day is about 181 runs and a week about 1,267 (`07-tasks-review.md`) | the runs, one day per read |

A date is always written the way he says it: «اليوم 14:06», «مبارح 21:00», then «الثلاثاء 8/12 10:30».

**Two things of today's page belong to no task, so they are not cards.** The morning, weekly and monthly reports have no run:
they stay lines of the list, marked «دوري», and points of the timeline, for a role that may see money
(`src/server/reports.ts:68-70`). The count of runs that said nothing stays the last line of the list. On the board such a run is
still its task's latest run: the card stands in «خلصت» and its result line is «—».

## 5. Filters, search and saved views

- **Filters** (one sheet): النوع (the eight kinds) · المجال · مين اشتغلها · الفترة (اليوم · آخر 3 أيام · كل الأسبوع). The sheet says how
  many tasks the choice leaves before it is closed. Every filter that is on shows as a tag above the board; a tap on the tag takes
  that filter off, and one «امسح الفلاتر» clears them all. The country is not one of them: it is the site's own choice, made
  once for every page (§3). The filter «النوع» and the view «جديد وتغيّر» read the kind and the state of a result card, which a
  run has only after plan steps T3 and T5, so they arrive with step B8 (§11).
- **Search** over the task's name, the result's line, the kind, who ran it and the names of the found things. It reads Arabic the
  way people type it: «أ إ آ» as «ا», «ى» as «ي», «ة» as «ه», and no marks.
- **Saved views** are the row of buttons above the board, each with a live count: كل شي · شو بدّه مني · جديد وتغيّر · مشاكل ·
  قائمة التيست. «احفظ العرض» saves the filters that are on now under a name he types. A view is deleted from «تخصيص السبورة».
  The views are the owner's: they live in the board's one setting (§9), and «احفظ العرض» is offered to him alone.
- The same filter and the same view apply to the board, the list and the timeline.
- **Where the counting happens.** The counts on the view buttons and in the filter sheet are computed in the browser, over the
  cards the board already holds (one per task: 48 on a schedule today, 54 in the list), so a tap in the sheet asks the server
  nothing. Two counts are the exception, because their things are not all on the board: «قائمة التيست» and the stages of
  «المشاهير» are counted in the database (§11, B8 and B11). The list and the timeline are filtered where their rows are read,
  and their search waits for a pause in the typing. A row's text is folded once, when it is read, with the fold the site
  already has (`fold`, `src/lego/tasks/views/model.ts:34`).
- **How far a search looks.** On the board, through the cards it holds. In the list and the timeline, through the days he has
  loaded, and the line under the box says so («عم ندوّر بآخر N أيام · يوم أقدم»). It never reads further back by itself. A search
  over older results would need the folded text of a run stored when the run is written, and an index on it: that is not in
  this plan, and it is the first thing to add if he asks to search old results.

## 6. The buttons

### Four classes

| Class | Its first word | What happens | Way back |
|---|---|---|---|
| **طلب موافقة** | «اطلب …» | a decision card is made in «بانتظارك». Nothing else happens until he answers it there | «تراجع» withdraws the request while it is open |
| **شغل لحدا** | «ابعت …» · «كلّف …» | a task is made for a person, a team or an agent, with its card in the team's Workspace | «تراجع» takes the task back before it goes out |
| **مباشر** | a plain verb | it is done at once | the ones that can be undone show «تراجع»; the ones that cannot ask first |
| **بيفتح صفحة** | «شوف …» · «افتح …» · a page's name | another page opens. Nothing changes | — |

Before an «اطلب…» button sends anything it shows the decision card exactly as it will appear in «بانتظارك». Before an «ابعت…» button
sends anything it shows to whom, about what, and that the card goes with its numbers and their sources.

### The buttons of each kind of card

These act on **the thing that was found**. Which of them a kind shows, and in what order, is Ahmad's setting; the table is the
default of the mock-up. On the board the first two that still apply sit on the card and the rest are under «⋯»; in the full screen
a found thing shows all of them.

| Kind | Default buttons |
|---|---|
| فكرة منتج | حطّه بقائمة التيست · ابعته للتصميم · ابعته للتسعير · اطلب تيست · مش مناسب |
| مورد | كلّف بعرض سعر · كلّف حدا · مش مناسب |
| منافس | ابعتها للمشهد · ابعته لوكيل |
| روابط مرجعية | ابعتها للمشهد · ابعته لوكيل · افتح بالمشهد |
| مشاهير (one card per page, §13) | كلّف بالتواصل · اطلب اتفاق · سجّل الرد · سجّل تواصل · مش مناسب |
| تنبيه مراقبة | كلّف حدا · ابعته لوكيل |
| جولة إعلانات | صفحة التشغيل · ابعته لوكيل |
| ملخص | صفحة التشغيل · ابعته لوكيل |

*From 11/12 (§15):* the row «فكرة منتج» above is the default of the mock-up of 10/12, and the funnel replaces it. An idea
reaches the board only as a «نجرّبه؟» request, and its decision is the pair «جرّب» · «لا». What «ابعته للتصميم» did is opened by
«جرّب» itself; pricing is a step of the hunt, before the card reaches him; «اطلب تيست» is the test that «جرّب» prepares; and
«مش مناسب» is «لا». «حطّه بقائمة التيست» is no longer shown on an idea: the ideas he said «جرّب» to are his test list, and the
saved view «صيد المنتجات» shows them. The button stays in the catalog for any other kind he wants it on.

The catalog he picks from has eighteen buttons: the fifteen of this table, and «اطلب تكبير», «اطلب توقيف» and «اطلب تواصل», which
no kind shows by default. A button is offered only where it can still do something: a thing already on the test list does not
offer «حطّه بقائمة التيست»; a pause or a raise is offered only on a card that names its campaign or ad set (§7); a thing with
an open request does not offer the same request a second time, and is not put aside with
«مش مناسب» until the request is answered or taken back; a request that was refused can be asked again, and one that was approved
cannot; a thing marked «مش مناسب» offers only «رجّعه»; and the buttons of a talk follow its stage (§13).

### The buttons the state of the run adds

These act on **the task and its run**. They are not a setting, because each exists only for one state.

| The card is | On the card | Under «⋯» as well |
|---|---|---|
| waiting for his decision | شوف القرار · صفحة التشغيل | سكّتها, and «اسحب الطلب» for a request the same person made. No «شغّلها كمان مرة»: the card stays where the decision is until it is answered |
| stopped at a step | أعد المحاولة من هون · تخطّى هالخطوة | سكّر التشغيل · صفحة التشغيل · سكّتها. A task the site runs from a fixed recipe has no «تخطّى هالخطوة»: the code refuses it (§7) |
| waiting on a handover (no step failed) | صفحة التشغيل · ألغِ التشغيل | سكّتها. What it waits for, and «سلّمها لغيره», are on the run's page |
| asked for, and nobody took it in time | صفحة التشغيل · ألغِ التشغيل | سكّتها. Retry and skip do not work on a run that never started (`src/server/run-actions.ts:51` and `:82`); «سلّمها لغيره» is on the run's page |
| a missed slot | شغّلها هلق · تجاهل | صفحة التشغيل · سكّتها |
| a danger alert | اطلب توقيف · كلّف حدا | صفحة التشغيل · سكّتها, which here only says that a danger is never silenced |
| running, or waiting to be taken | ألغِ التشغيل | صفحة التشغيل · سكّتها |
| finished | the kind's own buttons | شغّلها كمان مرة · صفحة التشغيل · سكّتها |
| coming later today (when that column is on) | شغّلها هلق · the kind's own buttons, for the last result the card keeps | صفحة التشغيل · سكّتها |
| a task that is switched off | its last result stays a card, with the site's word «مطفية» beside the task's name, until that result is older than the days the board looks back. The kind's own buttons | صفحة التشغيل. No «شغّلها كمان مرة» and no «شغّلها هلق»: the code refuses to run a task that is off (`src/server/handoffs.ts:451`) |

### Rules that hold for every button

1. **The board never touches an ad and never spends.** Every button that would is an «اطلب…».
2. **A decision is taken on the site only**, on the decision card. Telegram stays a bell with one link (`08-result-cards.md` §5).
3. **A button that hands work to somebody makes the work item and its Workspace card.** The person who gets it is told there.
4. **No customer data and no contact detail** is on a card, in a task that a button makes, or in a request. The rule is kept by
   what a button may send: only the card's checked fields (its title, its three facts with their sources, the site's own link to
   the details), never the run's free text, and no button takes typed text. The filter the site already has (`refuseIfPrivate`,
   `src/core/refuse-private.ts:5`) is the net under that rule, not the rule: it finds a phone number, an e-mail or a key
   (`src/gateway/privacy.ts:6-23`) and would let a name or an address through.
5. **«سكّتها» never covers danger or a decision.** A danger card cannot be silenced, a muted task still rings when it turns to
   danger, and a decision card rings as it always does: a mute is about a task's own run notices, and a decision's notice
   never passes through them (§7).
6. **A number keeps its source** all the way: on the card, in the decision card, in the task's note.
7. **Every direct button has one of three ways back, and the button says which.**
   - *Its «تراجع» stays on the card*, beside the mark it made, for as long as it still works: a mark, a task that has not gone
     out yet, a line of a talk's record. The note that rises after the press carries the same «تراجع», and it is not the only
     place: when the note goes, the way back is still on the card.
   - *It asks first*, because nothing can undo it: «تخطّى هالخطوة», «سكّر التشغيل» and «ألغِ التشغيل» open one question with what
     will happen and two answers, «خلّيها» or the button's own name.
   - *Another button stops it*: «شغّلها هلق», «شغّلها كمان مرة» and «أعد المحاولة من هون» start a run, and a run is stopped with
     «ألغِ التشغيل». That is a stop and not an undo: what the run already did stays done.

   «تجاهل» is the one button that has no way back and asks nothing, on purpose: it changes no data of the task, only takes a
   missed slot out of «فيها مشكلة», and what it gave up is one press away («شغّلها كمان مرة» stays under «⋯»).

## 7. What each button really does in the system

Each line was read in the code of the media buyer on the day of this study. "Today" means the door exists and the board only needs
to call it. "New" means it has to be built; §11 says in which step.

### «اطلب …»: requests for approval

| Button | In the system | Today or new |
|---|---|---|
| **اطلب تيست** (a product idea) | One request for the owner's decision through `requestApproval` (`src/server/approvals.ts:143`), with its own kind, the card's facts as its numbers, and what happens on yes and on no in plain words. Its text passes the customer-data filter before it is stored (`:148`). The board's route builds the `ref` itself, from three parts: the thing's key, the button, and how many requests of this button about this thing have already closed. A second press while the request waits finds the same request (`:144-147`). After a no, a withdrawal or an expiry the next press makes a new one: `ref` is unique for good (`prisma/schema.prisma:1216`) and the lookup returns a row in any state, so without the third part the same thing could never be asked again. After «وافق» nothing is launched: a task «جهّز تيست» is made for whoever launches, and the launch itself goes through the launch wizard as a change set, created paused, with its own trial and its own approval (`test_campaign` waits for a person: `src/core/autonomy.ts:33`) | the door exists; a way to call it from a page is new (today only an agent's tool and the site's own code call it: `src/server/mcp/tools.ts:400`, `src/server/approval-gate.ts:19`, `src/server/engine.ts:155`, `src/server/product-pick.ts:29`); what follows the yes is new, as one more branch beside the existing one in `afterDecision` (`src/server/approvals.ts:277-286`). That branch runs only for a request the board's own route made (§11, B10) |
| **اطلب اتفاق** (a page of «المشاهير» that replied) | The same kind of request, about one page. Its numbers are the page's stored fields: the product, the stage, the reply as one of five fixed choices, how long the talk has run. **No amount and no contact detail is in it.** Every agent reads the open requests with their numbers and their amount (`get_approvals`, `src/server/mcp/tools.ts:411-434`; `src/server/approvals.ts:89-91`), and decision 10 keeps an influencer's price from every model. So the line «سعر الاتفاق» on the decision card reads «—», with the words «بتشوفه إنت بس», and the request's own amount field stays empty. The decision card of a deal has no note box either: a note is stored on the request (`decisionNote`, `src/server/approvals.ts:263`), and an amount typed there would sit where the next read finds it. The route that takes an answer accepts a note for any request today (`:227`), so it refuses one for this kind. Where the price is written and who sees it is decision 37; until the protected field of step B13 exists, the price reaches him outside the system. After «وافق» the page moves to «اتفقنا», and the one who holds the talk learns it from their task. The system pays nobody: the agreement and the payment are a person's work, and the decision only allows them | as above |
| **اطلب تواصل** (a candidate page; in the catalog, on no kind by default) | The same kind of request: talk to this page, or not. It names who would hold the talk. After «وافق» that person or agent gets the task that «كلّف بالتواصل» makes, and the page moves to «نحكي». After «ارفض» the page folds into «ما مشي» with the word «ما وافقت». It is the button of somebody who may not decide this alone: decision 34 says who may | as above |
| **اطلب توقيف** (a danger alert about one campaign) | The same kind of request, with the highest urgency. After «وافق» the campaign is paused by the code that already pauses by hand (`src/app/api/objects/pause/route.ts`): a change set, logged, and checked after it ran. The card then says what really happened: paused, tried only (a change set in trial mode writes nothing to Meta, `src/server/changes.ts:312`), or failed (`:333-339`). A pause that did not happen rings again and the card goes back to danger; today a step that fails after a yes is only written to the server's log (`src/server/approvals.ts:280-284`). The request has an end: it closes when the alert clears, and after a time that is a value of the board's setting (the door has the field, `expires_in_min`, `:47`). And the alert is read again at the moment of the yes, as a change set runs its trial again at its own yes (`src/server/changes.ts:236`): if the danger is over, nothing is paused and the card says so. A yes that comes hours late never pauses a campaign that has recovered. The pause runs inside the answer, so the tap on «وافق» waits for Meta's write and its read-back, as the pause by hand does today, and a failure there never undoes the decision. That wait gets a limit of its own: the write and the read-back are two calls to Meta (`src/meta/write.ts:79-80`), each tried up to five times with up to 60 seconds a try by default (`src/meta/client.ts:91-103`), and the answer waits for what follows it (`src/server/approvals.ts:268`). So this path needs fewer tries and one overall limit. Today's client offers neither: a write takes only a yes or a no for its retries, and the 60 seconds are fixed (`post`, `src/meta/client.ts:130-132`; `:99`). So step B10 gives the client and the write one overall limit, as a signal that also ends the tries: nothing may still be writing to Meta after the answer has returned. When the limit passes, the answer returns, the card says the pause was not confirmed, and that is handled as a pause that failed. Switching the campaign on again is asked with «رجّع» (`rollback`, `src/server/changes.ts:378`); because that spends, it is a new request that waits for approval, not an undo that runs at once (`:397-404`) | the pause door exists and acts at once for whoever may pause (`src/server/changes.ts:201-206`). The request in front of it is new, and it stores the campaign's id when it is made: the branch after a yes acts on that stored id (§11, B10). See decision 28 |
| **اطلب تكبير** (a result about one campaign or ad set; off by default) | `proposeRaise` (`src/server/ads-actions.ts:21`): one step of the ladder on that object's own daily budget, a proposal that "never spends" (the file's first lines). It waits in «بانتظارك» with its money effect, the trial is run again at the moment of the yes (`approve`, `src/server/changes.ts:229-241`), and an account on the adviser level only records it. The step comes from the setting `scale.step_pct`, never from the board. **Unlike the requests above, a raise is not the owner's alone today:** a step inside the cap may be approved by the owner, a manager or an ads manager (`:231-232`; `ads.approve_within_cap`, `src/core/roles.ts:86`), and nothing checks that the one who approves is not the one who pressed. Decision 28 asks whether a raise asked from the board is the owner's alone | exists, behind `ads.propose` (`src/app/api/objects/scale/route.ts:15`). `proposeRaise` itself checks nobody and makes a new change set at every call (`src/server/ads-actions.ts:32-43`), so the board's route keeps that capability and allows one open raise per card. The card must name its campaign or ad set, which is one optional field on the card of plan step T3; the route looks that id up in the site's own rows. A change set names no task, no run and no card (`prisma/schema.prisma:741-769`), so the board finds a card's open raise through that object: a change set that still waits and has an item on it. That is what moves the card to «بدها قرارك», refuses a second raise on it, and lets «تراجع» find it; and the «تراجع» of a raise is the refusal a change set already has (`reject`, `src/server/changes.ts:243-249`) |

Six things about these requests that the code decides, not the board and not the person who presses:

- **Who may answer.** A request the board makes through `requestApproval` is the owner's (`approvalCapabilityOf`,
  `src/core/approval-rules.ts:29`). A raise is a change set, and a change set follows the account's level and the roles
  (`src/server/changes.ts:207-216` and `:229-232`): see the last row of the table.
- **How loud it rings.** Every request carries an urgency (`ApprovalInput`, `src/server/approvals.ts:32-52`), and the urgency
  decides whether the phone rings, sounds once or stays quiet (`deliveryFor`, `src/core/mode.ts:64-68`). The board's route fixes
  it for each kind and never takes it from the caller: the highest for «اطلب توقيف», and the middle one for «اطلب تيست»,
  «اطلب اتفاق» and «اطلب تواصل», the same as a task's own gate (`src/server/approval-gate.ts:24`). Those defaults are values of the
  board's setting (§9), limited to the three words the code has (`src/server/approvals.ts:37`). While he sleeps only the highest rings, and only
  when its kind is on his «يصحّيني» list (`src/server/approvals.ts:151-152`). That list starts empty
  (`src/server/settings.ts:78`), so until he adds the pause kind, a request made at night waits for the morning. Decision 28
  asks about it.
- **What a request is built from.** The route takes two things from the browser: which stored card, and which button. The title,
  the numbers, the kind, the urgency, the labels of the answers and the campaign are written by the server. For a pause or a
  raise, the campaign's name, its state and its numbers come from the site's own tables; the card's facts stand beside them,
  marked as the agent's, because an agent wrote the card.
- **The source of a number.** A number in a request is a label and a value, with no field for where it came from
  (`src/server/approvals.ts:29`). No step of this plan adds one: the source rides in the label
  («صفحات عم تعلن عنه · مكتبة الإعلانات»), inside the label's sixty characters.
- **What an agent does with it.** `get_approvals` hands an agent every open request, and every request answered in the last 48
  hours that nobody marked as carried out, and tells it to carry out what was approved (`src/server/mcp/tools.ts:411-413`;
  `src/server/approvals.ts:206-216`). Only an agent's own answer sets that mark (`ackApproval`, `:316-321`). A request the board
  made is carried out by the site's own branch and never by an agent. So that branch sets the mark itself the moment it has run,
  and the agents' two tools leave the board's kinds out of everything they return. The list behind `get_approvals` has three
  reads (by id, by state, and the default of the open and the lately answered, `src/server/approvals.ts:206-220`), and the tool
  filters all three. `ack_approval` hands back any decided request by its id today (`src/server/mcp/tools.ts:438-446`), so it
  refuses a request of the board's kinds. The filter belongs in the tools and not in that shared list, which «بانتظارك» itself
  reads. Without these, an agent would be told to carry out a pause or a test that a person asked for, and would read the
  decision about a deal.
- **What the bell carries.** A new request rings through `announce` (`src/server/approvals.ts:120-135`): the notice's title is
  the request's title, and its body is the request's reason and, when the amount field is set, the amount. That notice goes to
  his phone and to the group's «الموافقات» topic (`src/core/telegram-topics.ts:402` and `:420-423`); a notice that has a topic
  is kept out of his own Telegram chat (`src/jobs/notify-dispatch.ts:134-136`). The amount is kept in the audit line too
  (`src/server/approvals.ts:173`). So the board's route writes the title and the reason as fixed sentences that the button picks,
  with the thing's name as their only changing part, and leaves the amount field empty for every kind of request it makes.
  That name is an agent's text, and the customer-data filter stops phones, e-mails and keys only
  (`src/core/refuse-private.ts:5-7`). So the name is the one stored when the thing was first seen, and one that carries a
  currency sign or a currency word is refused.

### «ابعت …» and «كلّف …»: work for somebody

| Button | In the system | Today or new |
|---|---|---|
| **ابعته للتصميم** · **ابعته للتسعير** · **كلّف بعرض سعر** · **كلّف حدا** | One task through `createTask` (`src/server/tasks.ts:128`): the title says what is asked, the note carries the card (the title, the three facts with their sources, the link to the details), and the task points back at the result (`linkType`, `linkId`). The same button on the same thing while its task is open returns that task; the site already does this for requests about a video, in that feature's own table (`src/server/video-requests.ts:181-182` and `:205-211`). A task has no such key today: it holds what it is about (`linkType`, `linkId`) and nothing says which button made it (`prisma/schema.prisma:1324-1325`). So the board's route writes the button's word into the link (the thing's key, a colon, the button), and looking for the open task and making it are one transaction: two presses at the same moment make one task. The lookup also asks for the board's own word in the task's `source`, and `createTask` and `updateTask` themselves refuse the board's link word from every caller but the board's route (their callers today are the site's task route, the agents' two task tools and the site assistant's two): a task's link is free text today (`src/server/tasks.ts:34-35`), so without the two, anybody who can make a task could make one that the board takes for its own. A person's open task is pushed to the team's Workspace by the worker every five minutes (`worker/index.ts:226-229`), where its card is made once (`idempotencyKeyOf`, `src/core/workspace-door.ts:69`). The note is built by code from the card's checked fields only (rule 4 of §6) | `createTask` and the push exist. The button, the note built from a card and the "same button, same task" rule are new. `createTask` checks nobody itself; making a task on the site asks for `tasks.manage` today (`src/app/api/tasks/route.ts:29`), which one of the six roles that open the board does not hold (the analyst, `src/core/roles.ts:96`), and the board's route asks for the same. Finding a thing's open task needs an index on the task's link, which the table does not have (`prisma/schema.prisma:1340-1341`) |
| **ابعته لوكيل** | The same task, with the agent as the one who does it. The agent reads it with the task tools it already has (`list_tasks`, `src/server/mcp/tools.ts:521`) and can only propose. Another agent wrote the card, from pages it read on the internet, so the task's title and its instruction are fixed words that the code picks from the button, and the card's words go in as quoted data under a fixed heading: the agent that receives it must never read a card's text as its orders. Three things the task needs and `createTask` does not do. *Telling the agent:* it writes the row and one audit line and tells nobody (`src/server/tasks.ts:140-143`), where the video request sends its own message (`src/server/video-requests.ts:214`). The agent finds the task at its next round, in the list it already reads; the route sends a notice as well only if decision 29 asks for one. *The country:* the task takes the country of the card's own task, so it does not wait in «بدها تحديد بلد» (`src/server/tasks.ts:133-139`). *Its Workspace card follows it:* a task that has a card moves there first when its state changes here, and a move that Workspace refuses does not happen here (`updateTask`, `src/server/tasks.ts:153-154`; `sendMove`, `src/server/workspace-w2.ts:115-132`). So when the agent marks its task done, the card moves by the code that exists, and the agent is told when Workspace said no. Where that stage has no column in Workspace nothing is sent (`:118-119`), and the person who follows the card closes it there | **a gap:** an agent's task is not pushed to Workspace today (`shouldPush`, `src/core/workspace-door.ts:58-62`: only a person's task goes out). Ahmad's rule for this board needs the card to exist for the task's owner, so the rule gains one case. The door's message has no field for a person (`toDoorTask`, `:84-90`), so the card says in its words who follows it. See decision 29 |
| **ابعتها للمشهد** | Until «المشهد» has its door for links (step 8 of `05-build-plan.md`): a task for whoever sorts the library, with the links. After it: the links go through that door, which refuses repeats by itself, and the card shows how many were added and how many refused. Only the links stored on the card are passed, never typed text, and the scene's door takes only an address its link reducer knows, so its worker never fetches an address inside the network. The board never writes into the scene's data | new, in two stages |

### Direct buttons

| Button | In the system | Way back | Today or new |
|---|---|---|---|
| **حطّه بقائمة التيست** | a mark on the found thing. The saved view «قائمة التيست» is the filter on that mark. It spends nothing and tells nobody | «تراجع» clears the mark | new: there is no store of product ideas today and no such list. The site's «الاختبارات» lists the tests of products the site already has, planned ones and ones that ran (`Experiment`, `prisma/schema.prisma:832-844`; `src/lib/launch-view.ts:85-87`), and a product idea is not one of them yet. The mark sits on the "seen before" table of plan step T5 |
| **مش مناسب** | a mark on the found thing: it folds, and it comes back only when one of its facts changes | «تراجع», and later «رجّعه» on the folded card | new, with the same table |
| **شغّلها هلق** · **شغّلها كمان مرة** | one route, `POST /api/workflow/:key/run`, which does one of four things by what runs the task (`src/app/api/workflow/[key]/run/route.ts:29-53`): an agent's task becomes one request the agent takes (`requestRun`, `src/server/handoffs.ts:448`), and a second press while the first waits makes nothing new; one of the site's own recipes runs at once; a task of the site's engine joins its queue, one at a time; and a task in «منفّذ» mode is run by the site itself. In the route's own words it "spends nothing and changes nothing on Meta" (`:20`). A recipe has ended by the time the page answers, so its card shows the result and no «ألغِ التشغيل». A task that is switched off refuses (`src/server/handoffs.ts:451`), and its card does not offer the button | «ألغِ التشغيل», while the run has not ended | today |
| **أعد المحاولة من هون** | the run goes back in the queue from the step that stopped, without repeating what finished (`retryRun`, `src/server/run-actions.ts:48`). One of the site's own recipes has no step to resume from: it is run again, whole, at once, as a new run (`:53-58`). A run the person cancelled is not retried: a new one is started (`:52`) | «ألغِ التشغيل», while the run has not ended | today |
| **تخطّى هالخطوة** | the stopped step is set aside and the run goes on from the next (`skipRunStep`, `:80`). A step that waits for a decision can be skipped only by whoever may give that decision, and the decision is then cancelled (`:94-100`, `:111`). That guard has a gap today: see "Three gaps in today's code" below. The code refuses a skip in one of the site's own recipes, whose steps are fixed (`:84`), so such a card does not show the button | none: it asks first | today, after the gap is closed (B6) |
| **سكّر التشغيل** | the run ends as it is, without its remaining steps; a decision it waited for is cancelled (`closeRun`, `:133`). Nothing here asks who may give that decision: the second gap below | none: it asks first | today, after decision 27 says who may close a run that waits for the owner (B6) |
| **ألغِ التشغيل** | a run that has not ended is stopped; the agent is told by its next answer (`cancelRun`, `:119`). Nothing here asks who may give a decision the run waits for, and that decision stays open: the third gap below | none: it asks first. The task can be run again | today, after the fix (B6) |
| **تجاهل** | a missed slot is marked as seen and leaves «فيها مشكلة» (`dismissMissed`, `:153`). The run is then `skipped` for good, since no action turns it back (`:156`), and the button asks nothing: rule 7 of §6 says why | none: «شغّلها كمان مرة» stays under «⋯» | today |
| **سكّتها** | the bell of this task is silent for a time he picks: لساعة · لبكرا الصبح · لأسبوع. The card stays on the board. «لبكرا الصبح» ends at the owner's own waking hour, the setting that postponing a decision to «الصبح» already uses (`morningAfter`, `src/server/approvals.ts:234-238`) | «رجّع الصوت» | new: a task has a list of what it rings for (`notifyOn`, `prisma/schema.prisma:1103`) but no timed silence. A mute and its end each write one audit line (who, which task, until when), which the card's record shows as a fixed sentence. One empty-by-default column, checked where a run's notice is written (`emit`, `src/server/events.ts:36`). A run has six kinds of notice (`RUN_EVENTS`, `src/core/events.ts:12`), and the silence covers only the kinds decision 30 names. Two things are never on that list: danger, and the hourly reminder that a run waits for his decision (`run.owner_wait`) |

The five buttons that act on a run (retry, skip, close, cancel, dismiss) go through one route, for whoever may control work: the
owner and a manager (`src/app/api/jobs/[key]/runs/[id]/[action]/route.ts:33`; `work.control`, `src/core/roles.ts:93`). «شغّلها هلق»
asks for the same. The file that holds them says what matters here: "The site never runs the steps (the agent does)… Nothing here
touches Meta, spends, or approves" (`src/server/run-actions.ts:3-4`). Its first half has the exceptions the table names (a recipe,
an engine task and a task in «منفّذ» mode are run by the site); no write to Meta and no spend is on any of these paths. The sixth
action of that route, «سلّمها لغيره», stays on the run's page: it needs a choice of who, and «صفحة التشغيل» opens that page.

### Four gaps in today's code

All four were found while reading the code for this section: the third by the second review of this document, the second
door of the close by the third review, and the third door and the fourth gap by the fourth. They are on `main` today. On the site they sit on the run's own page, for whoever may
control work: a signed-in account of the owner or a manager. The close has a second door, which asks for no role: the agents'
`log_run` tool takes a `close` flag and calls the same `closeRun` (`src/server/mcp/tools.ts:163-165`). So a token that may log
a run may close one too (`log_run` asks for the scope `mcp:run`, `src/core/token-scopes.ts:40`; a token with the old full scope
holds every tool, `:59-60`). None of the four opens anything to somebody who holds neither an account nor a token. They were
read in the code, not tried on the live site, and this study changes no code.

1. **«تخطّى هالخطوة» on a step that waits for the owner's decision.** The guard that keeps such a skip for whoever may give the
   decision, and the cancel of that decision, both depend on the step's stored state being `approval`
   (`src/server/run-actions.ts:96-100` and `:111`). A gate the site itself opens is stored as `waiting`
   (`src/server/approval-gate.ts:34`; only a running step is turned into `approval`, `src/core/workflow-pure.ts:170-171`). On such
   a step a manager can skip the gate: the run goes on to the next step, and the decision stays open in «بانتظارك». The test covers
   the `approval` state only (`tests/owner-run-actions.test.ts:139`).
2. **«سكّر التشغيل» on a run that waits for an owner-only decision.** `closeRun` has no guard on who may give the decision
   (`src/server/run-actions.ts:133-146`). A manager on the site, or an agent through `log_run` with `close`, closes the run;
   the decision is cancelled, and the note written on it says that the owner closed the run (`:144`). A third door needs no
   flag at all: `log_run` lets a token report a waiting run as finished (ok, failed or skipped), because that move is open to
   an agent (`agentMove`, `src/core/run-state.ts:171-177`). That end closes the run's handovers only
   (`src/server/workflows.ts:236-239`), so the decision stays open in «بانتظارك», as it does after a cancel.
3. **«ألغِ التشغيل» on a run that waits for a decision.** `cancelRun` has no such guard either
   (`src/server/run-actions.ts:119-126`): the route hands the caller's role to a skip only
   (`src/app/api/jobs/[key]/runs/[id]/[action]/route.ts:45-47`). A manager cancels the run, and its summary says «ألغاه المالك»
   whoever pressed (`src/server/run-actions.ts:123`). Unlike a close, the decision is not cancelled: only the run's handovers
   are closed (`closeOpenRequests`, `src/server/run-actions.ts:39-42`). So the decision stays open in «بانتظارك». An answer
   given later moves nothing on the site, because what follows an answer stops at a run that has ended (`afterDecision`,
   `src/server/approvals.ts:292`). It is still handed to the agents for 48 hours, as a decision that nobody has carried out
   (`listApprovals`, `:210` and `:216`).

4. **A yes or a no to a gate, through a request the gate did not open.** The gate of a run the site drives is answered by
   any request that names that run and that step (`afterDecision`, `src/server/approvals.ts:287` and `:294-299`; `answerGate`
   does not ask which request it was, `src/server/approval-gate.ts:42-49`), and a request written through the agents' tool may
   name both (`src/server/approvals.ts:48-50`). So an agent can put a request of its own beside the gate's, in its own words,
   and whoever answers it has answered the gate. The gate knows its own request (its `ref`, `src/server/approval-gate.ts:21`);
   nothing compares the two.

The board would put the three buttons one tap closer, and step B10 adds requests of its own beside the gates'. So B6 and B10
come after the fix (§11), and decision 27 asks who may close, cancel or skip a run that waits for the owner, and whether an
agent may close or end one.

### Links

«شوف القرار» opens the decision's own page (`/inbox/<id>`), «صفحة التشغيل» the run's page (`/tasks/<key>/runs/<id>`), and «افتح بالمشهد»
the product in «المشهد» once it has an address (decision 8 of `06-decisions-for-ahmad.md`).

## 8. Motion

Ahmad asked for motion as a main part of the look. Every movement below shows something that really changed, which is also the site's
own contract: "Every animation reflects a real state" (`src/core/motion.ts`).

| What moves | It means | How |
|---|---|---|
| A new card drops in from above, and a light passes over it once | a result arrived | position and transparency for the drop, under half a second; the light is painted (a moving background), once, for under a second |
| A card flies from one column to another on a small arc, and the counter of the column that received it flashes | its state changed: started, stopped, finished, asked for a decision | the card is drawn in its new place and moved back to where it was, then released; only its position is animated. The counter's flash is a painted ring, once |
| The cards under it slide up | they took its place | the same |
| A green ring opens around a card, once | a run finished well | a painted ring that grows and fades, under a second |
| A card shakes sideways, once | a run stopped | five small sideways steps in under half a second |
| The gold halo and the gold dot breathe | it waits for him | transparency only, a slow cycle of about three seconds. The card itself never changes size |
| A thin line of light runs along the top of a card; the lamp of the current step glows; three dots between two lamps chase each other | the task is running now, at this step | position for the line; transparency for the glow (a ring of a fixed size behind the lamp) and for the dots |
| A card opens to the full screen from its own place, and closes back into it | he opened it | the covering layer is revealed from the card's rectangle by a clip. It is the one movement that is neither position nor transparency, so step B3 measures it first and replaces it with those two if the assumed phone cannot run it smoothly |
| A sheet rises from below (from the side on a wide screen); a note rises at the bottom | a question, or the answer to a press | position |
| The number in a counter rolls | a column gained or lost a card | position and transparency |
| The cards of «المشاهير» are dealt out of the task's card or of the view's button, one after the other | he opened that view: these pages are the things that one task follows | position and transparency, a short delay between cards; it plays when he enters the view, never when a filter changes. The mock-up also grows each card from half its size; the build drops that, because the kit's card motion never scales a card (`tests/task-card-motion.test.ts:268-270`) |

Rules:

- **Under the phone's "reduce motion" setting nothing moves**: every animation is inside the "no preference" condition, the few
  colour transitions that stand outside it are cut to nothing by one rule for reduced motion, and the moves made by script are
  skipped too. The board is complete without motion: every state is also a word.
- **Ahmad's own switch** («البطاقات بتتحرك») turns it off for everybody, from «تخصيص السبورة».
- **No layout property is animated**, and no card pulses in size: this is the rule of the site's existing card motion
  (`src/components/ui/motion/task-card-motion.css`, its first lines). What repeats (the gold breath, the running light, the
  step's glow, the chasing dots) changes only transparency or position. Three short flashes are painted instead, once each: the
  finish ring and the counter's flash (a shadow), and the light over an arriving card (a moving background). The board's height
  on a phone is set at once, with no transition.
- **A movement plays only for a change of the data.** When he changes what he is looking at (a filter, a saved view, the search,
  «عرض الكل», a setting), cards slide to their new places, and nothing arrives, flashes or counts.
- **A light nobody can see is paused**: the repeating lights of a column the phone is not showing, and of the whole page under an
  opened card. In the build that also holds for a card scrolled out of the screen inside the column that is shown, which the
  mock-up does not do. A card that neither was nor is on the screen does not fly.
- **Nothing moves by itself to draw the eye.** The movements that repeat are states that are true right now (it waits for him;
  it is running), and they stop when the state ends.
- The cheapest phone is still not named (question 2 of `06-decisions-for-ahmad.md`), so the motion step of the plan ends with a
  measurement on the assumed one: a mid-to-low Android phone, 4 GB of memory, a 2021 model.

## 9. The one setting, and «تخصيص السبورة»

Everything about the board's shape is one setting with one key, read through the site's setting store. A new key needs no
migration, every change is a new version, and any earlier version can be put back (`setSetting`, `mutateSetting`,
`restoreSetting`, `src/server/settings.ts:125-175`).

The store itself checks nothing: it returns whatever is stored (`getSetting`, `src/server/settings.ts:120-123`). So five rules
come with the key:

- **One shape, checked twice.** The key has one schema: button keys only from the catalog, column keys only from the five
  (and «بدها قرارك» and «فيها مشكلة» never switched off, §3), stage keys only from the six of §13, and a ceiling on every
  count, on the length of a name, on the days the board looks back, on the days before a page is late and on the length of
  a mute. It is checked when the setting is saved and again when it is read; a stored value that does not pass is read as
  the default.
- **The key exists from the first step.** Step B1 adds it with its default and only reads it, so the columns, their names, how
  many cards «خلصت» shows, the days the board looks back and the motion switch are never values in the code. Until B4 the
  values are the defaults: the settings route answers "not editable" for a key that is not on its list (`EDITABLE`,
  `src/app/api/settings/[key]/route.ts:53-54`), and the board's key joins that list in B4. He gets the sheet in B5.
- **Saved by the owner only**, like every setting a person edits on the site (`src/app/api/settings/[key]/route.ts:55`).
- **One save when «تخصيص السبورة» closes**, not one at each switch as in the mock-up. Every save of the board's shape goes
  through that route, which calls `setSetting` (`:63`): a setting row, a version row and a record row that holds the whole
  value (`src/server/settings.ts:125-138`).
- **The board's key leaves the kept numbers alone.** A save drops the numbers the site keeps ready and makes the home's stored
  summary unusable until the worker writes the next one (`forget("numbers:")` in `setSetting`, `src/server/settings.ts:135`,
  which `restoreSetting` goes through as well, `:174`; the same line is in `mutateSetting`, `:165`; `src/server/memo.ts:31-32`;
  `src/server/dash-snapshot.ts:100-104`). No number stands on the board's shape. So B4 gives the store a short list of keys that
  no number reads, a save of such a key skips that line on every path, and a test holds it.

| He can change | In the mock-up |
|---|---|
| Columns: shown or hidden, their names, their order | yes |
| How many cards «خلصت» shows before «عرض الكل» | آخر 3 · آخر 4 · آخر 6 · الكل |
| Motion on or off | yes; the sheet says when the phone itself asked for less motion |
| Which buttons each kind of card shows, and their order (the first two sit on the card) | which buttons: yes, from the catalog of eighteen. Their order: not in the mock-up, which keeps each kind's stored order and puts a newly ticked button last |
| The stages of «المشاهير»: shown or hidden, their names, their order | yes, in the same sheet when that view is open |
| After how many days with no reply a page is marked late | بعد يومين · 3 أيام · 5 أيام · 7 أيام (an example: the number is his, decision 36) |
| How loud each kind of request rings, and after how long a pause request ends | not in the mock-up (§7) |
| Saved views: add (from the board), delete | yes |
| Comfortable or compact cards | the button beside the filter. It is how one person likes to read, not the board's shape: in the build it is kept on that person's device, as «هلق» keeps its chosen view (`src/lego/tasks/tasks-screen.tsx:166`), and is not in the setting |
| Which of the three views opens first | not in the mock-up, which always opens on the board (decision 25) |
| How many days back the board looks | not in the mock-up, which shows its invented week (decision 26) |
| How long a mute may last | not in the mock-up's sheet: its three lengths are fixed there (decision 30) |
| How long a new task waits before it goes out (the time «تراجع» has), and how many open requests one person may have | not in the mock-up (§11, B9 and B10) |
| «رجّع آخر تعديل» · «رجّع الأصل» | the first puts back the version before the last save, the second the default; each is one more version. The store can put a version back (`restoreSetting`, `src/server/settings.ts:171`), but no route or page calls it today (one demo script does, `scripts/demo-mcp.ts:1295`) and nothing lists a setting's versions, so step B5 adds that door |

What stays in the code, on purpose: the catalog itself (what a button does is a door of the system, not a setting), the class of each
button, the buttons a run's state adds, and the meaning of red and gold. The setting only picks, orders and names.

«تخصيص السبورة» opens from the board, for the owner. In the site's map of settings it is one more row under
الإعدادات ← متقدّم ← التخصيص, beside the boards and fields of the team's tasks. The repo's rule file limits customization today:
«التخصيص (لوحات وحقول مهام الفريق بس، للمالك)… ما في وضع تعديل عام ولا صفحات ولا أزرار مخصّصة» (`CLAUDE.md`). Two parts of that
sentence touch this design, and decision 31 shows him both:

- *«لوحات وحقول مهام الفريق بس».* The results board is a third thing, so the sentence has to gain one clause.
- *«ولا أزرار مخصّصة».* The buttons he could once make himself were taken out of the site (`src/core/customize.ts:3-5`). «تخصيص
  السبورة» does not bring them back: he makes no button and writes no action. He picks, from a fixed catalog that lives in the
  code, which buttons a kind of card shows and in what order. What a button does stays a door of the system. Whether that
  picking is allowed under his sentence is his to say, and if it is not, each kind keeps the buttons of §6 and only the order
  of the columns, the views and the counts stay his.

## 10. How it keeps the rules of the repo

| Rule (`CLAUDE.md`, checked by `scripts/ui-rules.ts`) | In this design |
|---|---|
| Four places and the settings; no fifth place; two levels; no tab inside a tab | the board is the content of the existing tab «النتائج». Board, list and timeline are a view switch; saved views are filters |
| Kit parts only | the card, chip, pill, lamp, run steps, was-now, facts table, sheet, segmented switch, toast, switch and decision card are all in `src/components/ui`. The mock-up draws them by hand because it is one offline file; the build uses the kit and adds no raw control. One kit part is short of the mock-up: the toast takes a message and a kind, leaves after four seconds and sits at the top of a phone (`src/components/ui/toast.tsx:36-41` and `:51`), so it cannot carry «تراجع». The design does not depend on it: the way back stays on the card (rule 7 of §6). Step B8 may give the toast one optional action, as a change to the kit |
| Four text sizes, heights 40/44/48/52, colours from the tokens | the mock-up draws text at 14, 16, 20 and 24 px only (the kit's four everyday sizes, `tailwind.config.ts:18-25`) and uses the theme's colours. Everything a finger presses is 44 px or more on the phone and 40 px on the wide screen, measured in every screen (§12). Not every control of the mock-up has one of the kit's four heights (a day of the timeline's week is 72 px tall); the build's controls have, because they are the kit's parts |
| Red only for danger, gold only for "needs you" | **In the mock-up red** is drawn in four places: the word «خطر»; the edge of a danger card; the number of a counter whose column holds a danger; and the point of a danger alert in a card's seven lamps, in the week's bars and on the timeline (an alert of an earlier day is still a danger that happened). A run that stopped or was missed is amber or hollow there. **Gold** is drawn in five: the word «بدها قرارك» with its dot; the halo of a card, or of a found thing, that waits; the frame of a decision card; the dot on a counter whose column holds a card that waits; and the point of a wait that is still open, in the lamps, the bars and the timeline. A wait that was answered is grey. No button, no class of buttons and no kind of card is gold or red: a class is told by its first word and its icon. **In the build** the lamps are the kit's lamp, which has its own tones: a failed run red, and a wait amber and blinking (`src/components/ui/lamp.tsx:9-10`), because the site's vocabulary already counts a failed run as danger (`failed`, `src/core/jobs.ts:66`). The board takes the kit's lamp as it is, so red keeps one meaning on every screen of the site; a past failure is then a red lamp where the mock-up draws amber. The same holds for the state word of a card: the site's word for a run that failed is «وقفت», in the danger tone, and «واقفة — بدها حدا», in amber, is its word for a run that is stuck (`src/core/jobs.ts:66-67`), where the mock-up draws one amber word for both. The build takes the site's words and tones, so a card whose run failed carries a red word in «فيها مشكلة»; decision 26 tells him. Gold stays what the board adds, and only for what waits for him now |
| Every number with its source, a missing one «—», and «ليش؟» | every fact carries a source tag; «سعر المورد —», «سعر الاتفاق —». Two kinds of number stand on a card. A number the site computes (how long a run has waited, how many runs a day had, the money effect of a raise) is drawn with the kit's number part and opens «ليش؟» (`src/components/mb/num.tsx`, `src/lib/glossary.ts`). A fact an agent wrote is the run's own words: its tag says who said it, and it opens no «ليش؟», because the site did not compute it |
| Every decision through the decision card | an «اطلب…» button only makes one; «شوف القرار» opens it |
| Every button that calls the server goes through `src/lib/call.ts` | all board buttons are plain calls of that kind; no new way of calling is needed |
| Plain words for the owner | no technical word is on the page; the mock-up's text was read line by line (§12) |
| No screen imports demo data | the build reads real rows or shows «—»; the invented day lives only in the mock-up file |
| Every screen has «شو هاي الصفحة · الخطوة الجاية · فرجيني» | the mock-up has all three (the «؟» button), and «فرجيني» plays the scripted day. In the build they extend the guide of «المهام» (`src/lib/guide.ts:49`) |

## 11. Build plan

Eighteen small steps, one pull request each, each with its own way back. The first seven need nothing from the other plans (B6
needs the fix described under the table). B8, B9 and B10 stand on two steps of Track 2 in `05-build-plan.md`: T3 (cards on the
run) and T5 (the "seen before" table). B11, B12 and B13 are the view «المشاهير» of §13. B14, B15 and B16 are the hunting funnel
of §15, B17 is the problem card of §16, and B18 is the short face of §17. No step changes how an ad is launched, paused or
judged by the rules, and no step lets the board act on Meta by itself.

Each step waits for its decision in `06-decisions-for-ahmad.md`: B1 for 25 and 26 · B4 for 31 · B6 for 27 · B7 for 30 · B8 for 27
and 32 · B9 for 27 and 29 · B10 for 27 and 28 · B11 for 35, 36 and 38 · B12 for 34 and 35 · B13 for 37 · B14 for 53 and 56 ·
B15 for 55 and 64 · B16 for 54 and 65 · B17 for 66 · B18 for 62. Decision 33 comes after a month of use. (B11 waits for 35 too, because its agent tool records a message sent and a reply, and decision 35 says
whether an agent sends or reads either.)

**Before B4, one pull request that changes no code:** the customization sentence of `CLAUDE.md` gains its clause (§9, decision
31). A diff is read against the rules on `main` (`.claude/agents/code-reviewer.md:35-36`), and B4 is the first step that stores
something that sentence does not allow today. It is the owner's rule file: the pull request is opened as a draft and is marked
ready only on his word.

| # | Step | What changes | Files | Migration | Way back |
|---|---|---|---|---|---|
| B1 | **The board, read only** | «النتائج» gains the switch and the four columns: each task once, with its latest run (name, state, the summary line, the hour, who, seven lamps). A card opens the run's page that exists today. The list stays as it is, as the second view. The board's setting gets its key and its default, read only. Where the kind's word will stand, a card shows the task's area (الإعلانات · التشغيل) until B8 | `src/app/(app)/tasks/results/page.tsx`; a new pure `src/core/results-board.ts` (the column of a task by the order of §3, the order inside a column) with tests; `src/core/watch-plan.ts` is read for the "stuck in the queue" verdict, not changed; one read in `src/lib/tasks-view.ts`; `src/server/jobs-live.ts` and `src/core/jobs-live.ts` with `tests/p3-live-roles.test.ts` (the live read's `select`, its pace and its signature, which every live screen shares); `src/server/settings.ts` (the key in `DEFAULT_SETTINGS`) and the setting's shape in a file of its own; card components from the kit; the guide's text in `src/lib/guide.ts` | no | the switch still has «قائمة», which is today's page; revert the one pull request. Nothing is stored: a setting row is written only when somebody saves |
| B2 | **The full screen, the history, the timeline** | a card opens to the full screen: the steps, the run's numbers as facts, «شو تغيّر عن آخر مرة» (this run's numbers against the run before), the last seven runs, the record from the audit log. The timeline view | the same page; `src/core/results-board.ts` (was → now, the record's lines); a new `src/server/results-board.ts` for the reads | no | revert |
| B3 | **Motion** | the movements of §8 as one lane of the kit, beside the existing card motion; every rule under "no preference" and under the owner's switch; measured on the assumed cheapest phone | new `src/components/ui/motion/board-motion.css` and `.ts`; `src/core/motion.ts` (the contract gains the words "waits for you", "arrived" and "moved"; its card states at `:7` have none of them) and the kit's list `src/components/ui/motion/index.ts`, both of which say "Owned by Phase 0 only" in their first lines and are changed as kit parts; a test for the new lane beside `tests/task-card-motion.test.ts`; the board components | no | revert; on one phone, that phone's own "reduce motion" setting stops it at once. The owner's switch can be saved from B4 and gets its control in B5 |
| B4 | **Filters, search, saved views** | the filter sheet, the search box, the view buttons with their counts, «احفظ العرض». The filter «النوع» and the view «جديد وتغيّر» wait for B8, which brings the kind of a result | `src/app/api/settings/[key]/route.ts` (the board's key joins `EDITABLE`, the list of settings a person may save; owner only, `:55`); `src/server/settings.ts` (the short list of keys that no kept number reads, §9); the board | no (a setting row is written on first save) | revert. A saved view is deleted from «تخصيص السبورة», which arrives with B5; until then, by saving the setting without it through the same route |
| B5 | **«تخصيص السبورة»** | the sheet of §9, with «رجّع آخر تعديل» and «رجّع الأصل»; a row for it under الإعدادات ← متقدّم ← التخصيص | the board; the row in `src/lib/settings-nav.ts:25` and the screen `src/components/settings/customize-hub.tsx` (the page file only draws it), with `tests/settings-nav.test.ts`, which reads that map; one route for the owner that lists the versions of the board's key and puts one back (`restoreSetting`, `src/server/settings.ts:171`, has no caller in the site today) | no | «رجّع آخر تعديل»; «رجّع الأصل»; revert |
| B6 | **The run buttons** | أعد المحاولة من هون · تخطّى هالخطوة · سكّر التشغيل · ألغِ التشغيل · تجاهل · شغّلها هلق · شغّلها كمان مرة · صفحة التشغيل · شوف القرار, on the card and under «⋯». The three with no way back ask first. It comes after the fix of the four gaps of §7 | board components only: the routes exist | no | revert; the routes are untouched |
| B7 | **«سكّتها»** | the timed silence, the mute sheet, «رجّع الصوت». It skips a named list of a run's notices and never the others (see "What each step must keep"). A mute and its end each write one audit line | `prisma/schema.prisma` (one empty-by-default column on the task); `src/server/events.ts` and the eight places that call it, in four files, each already holding the task's row; `src/jobs/topic-feed.ts`; one route | **yes** (one nullable column, additive) | «رجّع الصوت» empties the column; revert leaves the column unused |
| B8 | **Things on the board, and the two marks** (needs T3 and T5) | a card shows the result card of document 08: the kind's drawn shape where its picture will stand (a real picture is a later step, see "What each step must keep"), three facts with sources, جديد · تغيّر · شفناه قبل. A run with several things becomes a pile; the full screen gains «شو لقت». «حطّه بقائمة التيست» and «مش مناسب», the view «قائمة التيست», the filter «النوع» and the view «جديد وتغيّر» | T5's table gains the two marks; board components; one route, for whoever decision 27 names; optionally `src/components/ui/toast.tsx` (one action, §10) | **yes** (two nullable columns on T5's table and an index on the test-list mark, additive) | «تراجع» and «رجّعه» clear a mark; revert |
| B9 | **«ابعت …» and «كلّف …»** (needs B8 for the buttons on a thing) | a work button makes one task from the card, once; the note passes the customer-data filter; the Workspace rule gains its one case (decision 29); the push waits a minute so that «تراجع» comes first. «ابعتها للمشهد» in its first stage | a new `src/server/result-actions.ts`; `src/core/workspace-door.ts` with its tests and the contract's note; `src/server/workspace.ts:65-66` (the push's own read, where the minute's wait belongs: `shouldPush` reads no clock); the comment on a card that already went out, which needs the door's `tasks.comment` right (`src/server/workspace-jobs.ts:7`); `src/server/tasks.ts:128` (the closed list of a task's sources gains one word, and `createTask` refuses the board's link word from every other caller; `updateTask` takes no link, `:41-52`); `prisma/schema.prisma`; one route; the two sheets | **yes** (one index on the task's link, additive; `Task.source` and `Task.linkType` are text and gain one word each) | «تراجع» archives the task before it goes out; a card that already went out stays in Workspace (its door cannot delete) and receives a comment; revert |
| B10 | **«اطلب …»** (needs B8) | the request buttons: the preview of the decision card, one route that calls `requestApproval` for a signed-in person who holds what the button asks for and may open the board itself (the capability and the place, see the rules of B10 below), what follows a yes for each kind, «تراجع» that withdraws an open request (decision 27), and «اطلب تكبير» calling `proposeRaise` | `src/server/result-actions.ts`; `src/server/approvals.ts` (the branches in `afterDecision`; a narrow door for the withdrawal beside `decideApproval`, whose own check at `:249-250` stays as it is; the list an agent reads); `src/server/mcp/tools.ts` (the agents' tools refuse the board's kinds, to ask, to read and to mark as carried out, and the step of a run the site drives); `src/server/changes.ts` (`approve`, `:229-232`: where the answer of decision 28 for a raise is enforced); `src/meta/client.ts` and `src/meta/write.ts` (one overall limit for the pause that follows a yes); `prisma/schema.prisma`; one route; the card's optional campaign field in T3's shape; `docs/DECISIONS.md` (the new rule: who may withdraw) | **yes** (one nullable column on the decision, written by the board's route only: who asked and, for a pause, the campaign's id; and one nullable column on the change set, the board's mark on a raise. Both additive. `Approval.kind` is text) | withdraw the request; a paused campaign is switched on again by «رجّع» on its change set, which is a new request that waits for approval; revert |
| B11 | **«المشاهير», read only** (needs B8) | a page is a found thing with its stage, its product and who holds the talk; the saved view «المشاهير» with its six columns, its list (a row a page) and its timeline (a line a contact); the filters of the view; a page opened with its record; the mark «بلا رد من N أيام». The standing task's runs write candidates and what they read, through an agent tool that takes fixed fields only | `prisma/schema.prisma` (T5's table gains the stage, the holder and the page's latest facts; one new table for the lines of the record, with its two indexes); a new pure `src/core/outreach.ts` (the stages, the move each line makes, "late", the orders) with tests; `src/server/results-board.ts`; `src/server/mcp/tools.ts` and `src/core/token-scopes.ts` (one tool behind a scope of its own: a candidate, a message sent, a reply as one of the five choices; no free text, no link, no number); the board's setting (the stages and the days before "late"); the board components | **yes** (nullable columns on T5's table, one index on it by the kind and the stage, and one new table with its two indexes; additive) | delete the saved view; revert leaves the columns and the table unused |
| B12 | **The buttons of a talk** (needs B9, B10 and B11) | «كلّف بالتواصل» · «سجّل تواصل» · «سجّل الرد» · «مش مناسب» and «رجّعه» · «اطلب اتفاق» · «اطلب تواصل», each offered only in its stages; «تراجع» beside the last move only. The note of a talk's task is the one the code built, and no door changes it | `src/server/result-actions.ts` (the talk's task through B9's route, the two requests through B10's, the record's lines); `src/server/tasks.ts` (the fixed note); `src/core/outreach.ts`; `src/server/approvals.ts` (the two kinds in the branch after a yes); the sheets | no | «تراجع» beside the last move; «رجّعه»; withdraw a request; revert |
| B13 | **The price of a deal, protected** (only if decision 37 picks it) | one field for the amount of a deal: written on the site by the one who holds the talk, shown to the owner alone on the decision's page; never in a tool's answer, in the stored values of the audit log, in Telegram or in Workspace | `prisma/schema.prisma` (one small table of its own, so that no existing read returns it); a new `src/server/outreach-price.ts` with its guard; `src/app/(app)/inbox/[id]/page.tsx`; tests that the agents' tools, the audit line and the bell never carry it | **yes** (one table, additive) | revert; the table stays unused, and the price is again told to him outside the system |
| B14 | **«صيد المنتجات»: the one list and its three doors** (needs B8) | every hunting source writes its finds through one agent tool that takes fixed fields only; a find lands on its idea's row, or makes one; the word door, the link door and the idea door refuse a repeat and name what already holds it; the sources are rows of the setting; the list with its filters; «ممكن نفس الفكرة» is answered in the list. Nothing reaches Ahmad yet | `prisma/schema.prisma` (T5's table gains the idea's fields; one table of searched words, unique per source); a new pure `src/core/idea-funnel.ts` (the reducers and the merge) with tests; `src/server/mcp/tools.ts` (the tool); the list's page | **yes** (additive) | the tool is a switch of the setting: off, and the tasks post as they do today |
| B15 | **The score, the weekly pick, and «نجرّبه؟»** (needs B10 and B14) | a pure function scores an idea from its counted facts with the weights of the setting, and «ليش؟» shows the parts; once a week the strongest ideas he has not answered become requests in «بانتظارك», up to his number; the card with its four facts and its two answers; «لا» folds the idea and remembers it; the bell is one line and a link | `src/core/idea-funnel.ts` (the score, the pick); `src/server/approvals.ts` (a kind for the question, and its branch in `afterDecision`); one job for the weekly pick; the board's view «صيد المنتجات» | no (setting rows) | the pick is a switch: off, and no card is made while the list stays |
| B16 | **What «جرّب» opens, and the card that walks by itself** (needs B9 and B15) | a yes opens the videos task and the page task, each once, each with its Workspace card under decision 29; when both are done the test is prepared by the site's own change-set steps, paused, and switched on after the settings check, by itself or after a second yes (decision 65); the states عم يتجهّز · بالتيست · the result are computed; a winner offers «ابعته للتصنيع» | `src/server/result-actions.ts`; `src/server/approvals.ts`; the read of the tests page (`src/app/(app)/ads/tests/page.tsx`); a new pure `src/core/idea-state.ts` with tests | no | the switch of decision 65 set to "a second yes"; then revert |
| B17 | **«المشاكل»** | the mark and the two-state face on a board «المشاكل» of the team's tasks; the look-alike check before a problem is opened; an agent tool that opens a problem with a subject from a short list, and adds a line to an open one; the line «مشاكل مفتوحة» on the home place; the bell for a problem with no owner, or open past his number of days | `src/core/tasks.ts` (the board, the key); `src/server/tasks.ts`; `src/server/mcp/tools.ts`; the home place's page | **yes** (one nullable column for the key, additive) | revert; the board stays an ordinary board of tasks |
| B18 | **The short face** (needs B8) | a card's face shows one number, one state and one main button; the other facts, the picture and the tags move behind «التفاصيل»; the one number of each kind is a row of the board's setting; the Telegram message becomes one line and a link; a test counts the main buttons of every card and fails on two | the board's card; `src/core/results-board.ts` (which number, per kind); `src/core/notify-plan.ts` and the text the bell sends | no | the setting's earlier version brings the three facts back |

**One fix that does not wait for the board.** The four gaps of §7 are in today's code, with or without a board. Their fix is
one small pull request: `src/server/run-actions.ts`, the route that calls it, the agents' tool that calls the close
(`src/server/mcp/tools.ts`), the place where a run's reported end is written (`src/server/workflows.ts`), the gate's branch
(`src/server/approvals.ts`), and the tests `tests/owner-run-actions.test.ts` and `tests/p3-server.test.ts`, no migration, way
back by revert. The skip guard is keyed on
a decision that is still open for the step, whatever the step's stored state, with a test for a gate the site opened. Closing
or cancelling a run that waits for an owner-only decision follows decision 27. That guard sits inside `closeRun` and
`cancelRun`, not in the page's route, so that the agents' tool meets it too, with a test for a close that an agent's token
asks for. The same holds for the door that needs no flag: an end that an agent reports for a run that waits for an
owner-only decision is refused or allowed by the same answer of decision 27, and when it is allowed it closes the decision as
a close does. A cancel closes the decision the run waited for, as a close does. The gate's branch answers only the request the
gate itself opened, with a test for a second request that names the same run and step. And the words written on the run and
on the decision name whoever pressed, not always the owner. B6 and B10 come after it.

After a month of use there is one more thing to decide, with no code until then: «هلق» keeps its own «لوحة الحالات». Whether two
boards stay is decision 33.

### What each step must keep

This plan was read against today's code twice, once for safety and once for speed. What those two readings ask for is part of
each step.

**B1 · the read.**

- One query for the runs, and never a query per task: for each task its newest seven, through the index on task and start
  (`prisma/schema.prisma:1209`; written as a lateral join, so that it never walks the whole table), together with the runs
  that are still queued, running or waiting, however old, as today's «هلق» read takes them (`src/lib/tasks-view.ts:208`),
  and under a ceiling, as that read has one (800 there). The days the board looks back are then applied in memory, to decide
  whether a task is on the board. So the newest-seven part is seven rows a task whatever he picks in decision 26: 378 at most
  for the 54 tasks of today's list, because a task that is switched off keeps its card (§6). The runs that are still open
  come on top of that number, few on a working day and under their own ceiling (*corrected 11/12: the 378 was written as the
  whole read*). A window on the start would read about 181 rows for every day of it and would drop a run that has waited since
  before it. The look-back setting has an upper bound all the same. The board's read does not go through today's helper
  either (`runsWhere`, `src/lib/tasks-view.ts:172-173`), which adds a read of the open requests to every read of runs: the
  board reads the open handovers once, below.
- It selects only what a card, a lamp and the "stuck" verdict use: the run's id, its task, its `ref`, its state, its start and
  end, when it was due, when it last changed and when it last gave a sign of life (the verdict reads those,
  `src/core/watch-plan.ts:199-213`), why it ended, who ran it and the summary line, plus the steps of the runs that are going or
  stopped. Never the report: a run's row carries up to 6,000 characters of it and four JSON columns
  (`prisma/schema.prisma:1177-1183` and `:1203`).
- One opening of the board is six reads of its own, whatever the number of tasks: the tasks (the fields a card uses, not
  whole rows as `src/lib/tasks-view.ts:114` takes them), the runs above, the open handovers with the time each one ends
  (today's read at `:168` selects three other fields), the open decisions, the setting, and the names of who ran what
  (`directoryNames`, `src/server/directory.ts:36`). The names are new for this page (*corrected 11/12: they were counted as
  a read the page makes already*): today's results page does not read them (`src/app/(app)/tasks/results/page.tsx:38-39`;
  `loadResults`, `src/lib/tasks-view.ts:371-387`), and the shell's read of the directory asks for the active people only
  (`src/app/(app)/layout.tsx:38`), which the once-a-request memory keeps apart from the read with everybody in it
  (`src/server/directory.ts:25-33`). What the page reads around the board today stays: the two reads that count the tasks
  with no country (`src/server/country-assign.ts:15-18`). B8 adds three reads: the cards of each task's latest run, their rows in T5's table,
  and «قائمة التيست» by its mark. B9 adds one, the tasks' links, and B10 one, the waiting change sets; the open requests of
  B10 come with the open decisions that are read already. Never one read per task, per card or per thing.
- The runs read is raw SQL: this schema's client has no join of that kind (`prisma/schema.prisma:4-6`). A raw read goes
  around the short memory the site keeps for runs and decisions (`src/server/db.ts:33`; `src/server/read-cache.ts:16`), so it
  runs at every opening of the board and at every re-read. That is why it is one bounded query, and why the re-read below is
  kept rare. The other four reads stay inside that memory.
- A test holds the number of reads, as `tests/d197-home-read-once.test.ts` holds the home's, and another holds a time budget
  for the pure file over a full board, as `tests/d197-perf-budget.test.ts` does for «هلق». The tests' stand-in database does
  not run raw SQL (`tests/helpers/fake-db.ts:267`): the runs read sits behind one function that the count test watches, and
  B1 says how its SQL is checked against a real database, which CI already starts for the migrations
  (`.github/workflows/ci.yml:46`).
- The latest run and the seven lamps of each task are worked out in memory by the pure file. The browser receives one card per
  task with seven lamp words, not the rows.
- Every read keeps the four rules today's page reads by: the country the person chose for the site
  (`src/app/(app)/tasks/results/page.tsx:38`; `src/lib/tasks-view.ts:373-374`), the areas the role may look at and the money
  numbers only with `money.view` (`src/server/reports.ts:68-70`), and a decision only for a role whose inbox holds it (§3). One
  test for each role.
- The column of a task is the pure function of §3, first line first. "Stuck in the queue" is computed with the watchdog's own
  plan (`src/core/watch-plan.ts:208-213`), never read from a notice.
- The page gains `<LiveRefresh />`, and «شغّالة هلق» is drawn from the live answer (§3). That is the new cost §3 names, so B1
  does three things about it. The first two are in the two files every live screen shares (`src/server/jobs-live.ts` and
  `src/core/jobs-live.ts`), so they change those screens too, with the test that pins them
  (`tests/p3-live-roles.test.ts:18-23` and `:29-35`). The live read gets a `select` (it takes
  whole rows today, `src/server/jobs-live.ts:14-26`). The 5-second pace is kept for a run that is running or was just asked
  for; a run that only waits (for the owner's decision, for a handover, at a failed step) is asked about every 30 seconds.
  Today any run that is queued, running or waiting holds the fast pace (`src/server/jobs-live.ts:16`;
  `src/core/jobs-live.ts:153-154`).
- The third thing is the board's alone: the signature it compares leaves the heartbeat out. With it
  (`src/core/jobs-live.ts:165`), every sign of life of any running run makes the whole board read itself again, once in 30
  seconds (`:169`), and every line a run logs is a sign of life (`src/core/run-log.ts:157`). It is an option the board
  passes, never a change of the shared signature (*corrected 11/12*): the page of one task and the page of one run follow a
  run's new lines through that same signature (`src/app/(app)/tasks/[key]/page.tsx:103`;
  `src/app/(app)/tasks/[key]/runs/[id]/page.tsx:78`), and «هلق», the day and the home place keep theirs as it is. A test
  pins that the default has not moved.
- What leaving the heartbeat out costs is named here, not hidden: nothing the board compares changes when only time moves.
  Three moves of a card are of that kind. A run that was asked for passes its grace (§3). A slot passes with nothing: the
  «فاتت» run the watchdog writes is written as already ended (`src/jobs/watchdog.ts:113-118`), and an ended run is not in the
  live answer the screens ask for (the route can add the runs that changed after a moment, `src/server/jobs-live.ts:16`, and
  no screen asks for that today). And a request that another person made or answered on a run that has ended. The heartbeat
  never covered these either: with it they only ride on whichever run happens to be speaking, and arrive at no time when none
  is. So the board has a slow re-read of its own. `LiveRefresh` takes a second pace that the board alone passes, a few
  minutes, a constant beside `REFRESH_GAP_MS`. It is counted from the board's last read whatever caused it, it waits while the
  tab is hidden, and it rides on the live answer's own tick (each answer asks whether the slow pace has passed), so no second
  timer appears. Its price is the board's own reads once per slow pace for each open board, and nothing for a closed one.
- If the owner picks option ج of decision 25 (each person's last view), that view is kept on the person's device, as «هلق»
  keeps its chosen view (`src/lego/tasks/tasks-screen.tsx:166`). Nothing about a person is stored on the server.

**B2 · the full screen, the history, the timeline.**

- The full screen's data is read when a card opens, for that task only: its last runs through the index on task and start
  (`prisma/schema.prisma:1209`), then one query on the audit log for those ids, selecting the action, the actor and the time. The
  audit log has no column that names a task, so the record is never read for every task at once.
- A line of the record is a fixed sentence by the action's name, behind the same guards (§4).
- The list reads and draws one day at a time, with the board's narrow select. Today's list asks for 60 rows, under a ceiling
  of 100, and takes whole rows (`src/app/(app)/tasks/results/page.tsx:39`; `src/server/reports.ts:47` and `:51-60`), because
  «said nothing» is decided from the report's text (`runReportIsEmpty`, `:38-42`); a day here is about 181 rows. Only a run
  with no summary line can be one that said nothing, so the day's read takes the report of those runs alone, and no row that
  has a summary carries its report. If that is still heavy when it is measured, the yes or no is stored when the run is
  written: one nullable column, a migration this step does not have today.
- A refresh reads today's rows only. An older day that he loaded is read again when he opens it again.
- The week's bars are one grouped query by day, not seven counts. «What he himself pressed» on the timeline is one query on
  the audit log inside the chosen day (the log's index on time serves it, `prisma/schema.prisma:95`), kept to the board's own
  action names and to that person. The log has no index by who acted (`:94-95`), so it is never searched by person alone.

**B3 · motion.**

- Cards are keyed by task: a change of state redraws that one card, so the gold breath and the running light do not start again
  at every step of another task.
- A move is two passes: every card's place is read first, then every animation starts. A card that was just made is never
  measured in order to start its animation.
- The rules of §8 hold: no layout property, a movement only for a change of the data, a light nobody sees is paused.
- The measurement is named: the board at its real size (54 cards, since a task that is switched off keeps its card, §6),
  each row of §8's table once, the processor slowed to the
  assumed phone. Two findings hold the step back: a forced layout for each card, and an animation that needs the main thread
  while nothing changes. The opening of the full screen is measured first.
- Two heavier cases are measured as well, because the plans create them. Many cards gold at once: plan step T1 sends one
  advice for each task into «بانتظارك» (`05-build-plan.md`), and if each names its task, up to 54 halos breathe in one column. And a
  burst: the board is read again at most once in 30 seconds, so the changes of half a minute land together, each with its
  flight and its flash.
- The layout sizes the board on a phone, or its height is measured once for each drawing. The mock-up reads and writes it
  from the scroll handler at every change of column, which the build does not copy (§12).
- The new lane's test refuses a layout property and a scale, and checks both halves of the reduced-motion rule: animations
  inside the condition, transitions cut by the one rule. The existing lane's test checks colours, the reduced-motion condition
  and scaling, not which properties move (`tests/task-card-motion.test.ts:254-271`).

**B4 and B5 · the setting.**

- The five rules of §9: one schema checked on save and on read, the key present from B1, saved by the owner only, one save when
  the sheet closes, and the board's key leaves the kept numbers alone.
- The clause of `CLAUDE.md` is merged before B4, in a pull request of its own (above).
- The schema is in a file of its own. `src/core/results-board.ts` stays free of the schema library and joins the list of the
  first-load weight test (`tests/first-load-weight.test.ts:64-81`), which exists to keep that library out of a page's first script.
- The counts are computed in the browser (§5).
- The list of versions in B5 selects the version's number, who saved it and when, the newest few. A version's value is read
  only for the one he puts back: each version row holds the whole setting, and every save adds one for good.

**B6 · the run buttons.** After the fix above, and after decision 27.

**B7 · «سكّتها».**

- A run has six kinds of notice: missed, lost, stuck, waiting for the owner, failed and done (`RUN_EVENTS`,
  `src/core/events.ts:12`). The silence covers the ones decision 30 names, by name, in the code that writes a notice. The
  reminder that a run waits for the owner is never on that list (`run.owner_wait`, `src/jobs/watchdog.ts:286`).
- No notice of a danger alert exists among those six: the alert comes with the result cards. So "a danger is never silent" is
  kept in two places: an alert does not pass through a run's notices at all (next line), and the step that brings the danger
  card (B8) adds its notice outside the mute.
- A decision's notice and an alert do not pass through `emit` (`src/server/approvals.ts:123`, `src/jobs/alerts.ts:115`) and are
  not touched. In the topic feed only that task's run lines are dropped, never a decision's line
  (`src/jobs/topic-feed.ts:176-184`).
- The mute column joins the one `select` of the topic feed that reads tasks (`src/jobs/topic-feed.ts:127`), so its loop over the
  runs asks for no task per run.

**B8 · things and marks.**

- The cards column of T3 is read for the latest run of each task only, then one query on T5's table for all their keys; the two
  marks come with those rows. Never a lookup per card: T3 allows ten cards a run, so one board can show 480 things.
- The marks route names who may press it: question 2 of decision 27. «مش مناسب» folds a thing for everybody until one of its
  facts changes, so it is not a button for every role that can open the page.
- With the board travel, for each thing, its name, its kind, its state and its marks: what the search, the pile's count and
  the views' counts read. Its facts, its warning and its links are read when the card opens, and so is its picture once a
  later step gives it one (the last rule of B8).
- «قائمة التيست» is read from T5's table by its mark, newest first, with a ceiling and «عرض الكل», through the index this step
  adds. So a thing stays on the list after its run is no longer its task's latest, and the count on the view's button is
  counted in the database, not over the cards the board holds (§5).
- A picture is never loaded from the address an agent wrote: that address is only checked for `https://`
  (`08-result-cards.md` §8), a phone would fetch originals of any size from other hosts, and each of those hosts would learn
  when he opens the board. The site keeps two kinds of pictures today. One is what the owner uploads himself, in the
  database, under ceilings on their bytes and their count (`src/app/api/world/upload/route.ts:17`;
  `src/server/world-upload.ts:14-18`). The other is the stills that its own worker cuts from the ad videos it takes in
  (`src/jobs/creative-intake.ts:101-105`, `src/media/probe.ts:65-74`), which it serves to signed-in people who may see the ads
  (`src/app/api/creatives/[code]/thumb/[n]/route.ts:7-19`). Neither is a picture fetched from an address that somebody wrote.
  The site does hold a guarded download for an outside address (`src/server/safe-fetch.ts`), and its image optimizer is off
  (`next.config.mjs:93-94`). So B8 ships with the kind's drawn shape on the card, and a real picture is in none of these
  eighteen steps. *(Corrected 11/12: this paragraph said that the owner's uploads were the only pictures the site keeps.)* If he wants one, it is a step of its own, with its own row,
  migration and limits: the worker fetches the picture once, only from an address that resolves to a public host and
  without following a redirect, under a ceiling on bytes; it keeps a small copy that it encoded again itself, under a
  ceiling on their count; and the site serves that copy in a fixed box, loaded lazily.

**B9 · work for somebody.**

- The route asks for `tasks.manage`, or for what decision 27 picks, and never for less than making a task asks for today.
- The task's link gains an index (`@@index([linkType, linkId])`), and the marks «عند …» of a whole board are one query. The
  link holds the thing's key and the button's word, and finding the open task and making it are one transaction (§7).
- That lookup asks for the board's own word in the task's `source` as well. The board's link word is refused inside
  `createTask` itself (`src/server/tasks.ts:128`), not in its callers, because the callers are several: the site's task
  route (`src/app/api/tasks/route.ts:41`), the agents' task tool (`src/server/mcp/tools.ts:560`), the site assistant's
  (`src/server/assistant/tools.ts:408`), and three inside the server: the quick line (`src/server/tasks.ts:177`), the task
  that a new scheduled task opens (`src/server/jobs-create.ts:78`) and a video request (`src/server/video-requests.ts:207`).
  Only the board's own route passes it (§7). `updateTask` needs no such refusal (*corrected 11/12: this rule named both
  writers and five callers*): its input is closed and carries no link at all (`TaskUpdateInput`, `src/server/tasks.ts:41-52`),
  so nobody changes a task's link after it is made: not the site's route (`src/app/api/tasks/[id]/route.ts:26`), not the
  agents' tool (`src/server/mcp/tools.ts:544`), not the assistant's (`src/server/assistant/tools.ts:424`) and not a video
  request (`src/server/video-requests.ts:155`). One test pins that the update's input stays without a link.
- An agent's task takes the country of the card's task, the agent finds it in the list it already reads, and when it marks the
  task done its Workspace card moves first, by the code that exists (§7).
- No button's request waits for Workspace beyond that one move. The move itself can be three calls of up to 15 seconds each:
  the look at who is linked when the site's memory of it is old, the move, and one more try after a server error (`sendMove`,
  `src/server/workspace-w2.ts:120-127`; `peopleStats`, `:77-82`; the limit, `:35`). The comment on a card that already went
  out is written by the five-minute round, inside the ceiling its calls already share: the door allows 60 calls a minute for
  one token (`src/core/workspace-door.ts:11-13`; `src/server/workspace-jobs.ts:39`).
- The note is built by code from the card's checked fields; an agent's task carries the card as quoted data under a fixed
  heading (§7).
- The Workspace push puts its rule and the one-minute wait into the query's own conditions. Today it takes the 200 oldest open
  tasks that have no card and tests each one in memory (`src/server/workspace.ts:65-66`), so tasks that never go out can fill
  those 200 and hide a newer one. The wait is a date read by the five-minute push, never a timer in the site's process.
- «ابعتها للمشهد» passes only the card's stored links (§7).

**B10 · requests.**

- A raise asks for `ads.propose`, the capability of the door behind it (`src/app/api/objects/scale/route.ts:15`), whatever
  decision 27 picks for the other requests.
- The route asks the question the page asks: the capability **and** the place. A page is closed to a role by both
  (`canOpenPath`, `src/core/roles.ts:180-186`), and a route's usual check looks at the capability alone
  (`requireCapability`, `src/server/auth.ts:43-48`). The two differ by one role today: seven roles hold «يشوف خريطة المهام»
  and six of them have the tasks place (`src/core/roles.ts:92` and `:121-131`). The «مشاهد» holds the capability, has no tasks
  place and never sees the board. A route that asked for the capability alone would still let that role put a decision card
  before the owner. So "the six" of decision 27 is true of the request route too, whichever option he picks, and one test
  holds it for each role.
- The route takes the stored card's id and the button's key, and nothing else. Every field of the request is built on the
  server (§7). It checks again that the button still applies to that card, allows one open request per card and button (a raise
  too), and has a ceiling per person: at the ceiling the button says so and makes nothing.
- The branch after a yes runs only for a request the board's route made, never for one an agent wrote. It acts on the target
  the request stored when it was made: the campaign's or the ad set's id, looked up in the site's own rows at the press and
  shown on the decision card. It never takes the target from what the card says at the moment of the yes, because an agent
  can log a run's cards again. For the same reason T3 gains one rule: the cards of a run that has ended are not rewritten
  (`08-result-cards.md` §8).
- The kinds the site itself carries out after a yes are one closed list in the code: the board's kinds, and today's
  `product_pick`, which is applied for any request of that kind, whoever made it (`src/server/approvals.ts:279-286`). The
  agent's tool, which takes any kind and any `ref` today (`request_approval`, `src/server/mcp/tools.ts:392-400`), refuses every
  kind on that list and the board's `ref` prefix.
- One thing more that the site carries out is keyed on a step, not on a kind, and belongs beside that list. The gate of a run
  the site drives is answered by a yes or a no to any request that names that run and that step (`afterDecision`,
  `src/server/approvals.ts:287` and `:294-299`; `answerGate` does not ask which request it was,
  `src/server/approval-gate.ts:42-49`), and a request written through the agent's tool may name both
  (`src/server/approvals.ts:48-50`). It is on `main` today, read in the code and not tried. The rule: that branch answers only
  the request the gate itself opened (its `ref`, `src/server/approval-gate.ts:21`), and the agent's tool refuses the step of a
  run the site drives.
- The answer of decision 28 for a raise is enforced where a change set is approved (`approve`, `src/server/changes.ts:229-232`):
  the owner alone under its first option, anybody of the three but the one who asked under its second (the change set
  carries who asked in `sourceRef`, `src/server/ads-actions.ts:35`), and nothing new under its third. Either rule needs the
  change set to say that the board made it, and nothing on it can today: it has `source` and `sourceRef` only
  (`prisma/schema.prisma:744-745`), and `proposeRaise` writes the same two from the ads page (`src/server/ads-actions.ts:34-35`).
  So the mark is a nullable column of its own, and `source` stays `user`: a new word there would fall into the branch that
  runs a raise with no approval on an account of level 2 or 3 (`propose`, `src/server/changes.ts:211`; `raise_step`,
  `src/core/autonomy.ts:31`). The rule covers a raise asked from the board only: the same raise proposed from the ads page
  follows today's rule, which decision 28 tells him.
- The open requests of the board's kinds come with the one read of open decisions that B1 makes (the index on state and time
  serves it, `prisma/schema.prisma:1253`), and are matched to things in memory. The waiting change sets of all the cards'
  campaigns and ad sets are one read more (`:788`). The count of a thing's closed requests is read only at a press.
- Who asked is stored. «تراجع» touches only a request that is still open and that the same signed-in person made through the
  board; for a raise that is the change set whose `sourceRef` is that person (`src/server/ads-actions.ts:35`), found through
  the card's campaign or ad set (§7). Answering a decision stays as it is: the withdrawal is a narrow door of its own, which
  can only cancel, and the capability check of `decideApproval` is not loosened.
- The `ref` of a request is built by the route from the thing, the button and the count of that thing's closed requests (§7).
- The branch that carries a request out marks it as carried out. The agent's tool leaves the board's kinds out of all three
  of its reads, and `ack_approval` refuses them; the shared list behind «بانتظارك» is not filtered (§7).
- The title and the reason of a request are fixed sentences, and its amount field is empty: the bell carries all three (§7).
- A pause request ends when its alert clears and after the time the setting gives, and the alert is read again at the yes (§7).
- After a yes the card shows what really happened, and a pause that did not happen rings. The pause has its own time limit,
  and a pause that was not confirmed inside it is handled as one that failed (§7).

**B11 and B12 · «المشاهير».**

- A page is read like any found thing: the pages of the view are one query on T5's table, and the record of a page is read
  when that page is opened, never for every page at once. The timeline reads one day of lines at a time.
- So that the card's face, the order of a column and the list never need the record, the page's row carries its latest
  facts: the time, the kind and the actor of the last move, the time of the last message, and the reply's choice. They are
  written in the same transaction as the line, like the stage. The table of lines has two indexes: page and time, for an
  opened page; and time, for a day of the timeline.
- The view has bounds. «ما مشي» and «مرشّح» show their newest few and then «عرض الكل», as «خلصت» does; the list is read a page
  at a time; the counts of the stages are counted in the database; and T5's table gains the index the view reads by (the
  kind and the stage).
- The agent's tool sits behind a scope of its own (a new word in `MCP_SCOPES`, `src/core/token-scopes.ts:6`), given to the
  agent that runs the standing task, and it writes for that task's pages only. A token with the old full scope holds every
  tool, a new one too (`toolAllowed`, `:59-60`), so the tool itself also checks that the token's agent is the one that runs
  the standing task. It has a ceiling on new candidates for a run and for a day (what is over it is refused with a count,
  never dropped silently), and it checks every field: the page's key by the shape of T5's keys, the platform from a closed
  list, the reply from the five choices, and the public name by its length and through the customer-data filter.
- The stage of a page is written only by the pure function that takes the stage and a new line, in the same transaction as
  the line. Nothing sets a stage by hand, so the column and the record cannot disagree.
- A line of the record holds fixed fields only: its kind from a closed list, the reply from the five choices, who, when, and
  pointers to the task and to the decision. It has no text field. That is what keeps a phone number, a handle of a private
  account or an amount off the card: there is nowhere to type one. A line about a message says that a message went, and
  nothing about what was in it (§13).
- A task has a note, and a note is a place where a price can end up: the holder can type in it (`src/server/tasks.ts:45` and
  `:159`), and an agent reads tasks with their notes. So the note of a talk's task is the one the code built, and no door
  changes it. `updateTask` itself refuses a new note on such a task, whoever calls it: the site's route, the agent's tool or
  the site assistant's (`src/server/assistant/tools.ts:424`). And joining two tasks, which writes the kept task's note by
  itself (`mergeTasks`, `src/server/tasks.ts:224-236`), refuses a talk's task on either side.
- The agent's tool writes the same fixed fields, and it cannot move a page to «نحكي» or to «اتفقنا»: those two moves belong to
  «كلّف بالتواصل» and to a yes of the owner.
- «تراجع» is offered beside the last line only, to the person who wrote it, inside the minute a task's «تراجع» has. The line is
  marked as taken back, never deleted, and the audit log keeps both.
- The bell of the standing task carries only the six fields §13 lists for a page, and nothing else about it.

**B13 · the price.** The amount lives in a table of its own that no existing read touches: not the card, not the request (whose
numbers and amount every agent reads, and whose bell carries them), not the task's note, not the audit log's stored values.
One function reads it, for the owner's role only, and a test for each other door proves the amount is absent there. Four
rules more:

- A price is a new row each time, never an edit of an old one. The decision points at the one row it showed him, so the
  amount he approved cannot change under his yes.
- The amount is a number inside bounds, with a currency from a closed list.
- It is typed by a signed-in person on the site, never written by a tool or a token.
- The rows of a page whose talk ended are deleted after a time that is his to set, or kept: decision 37 asks which.

**What Ahmad sees, and when.** After B1 he opens «النتائج» and sees every task once, in four columns, on his phone. After B2 and B3 a
card opens to the full screen with its history, and the board moves. After B4 and B5 it is his: his views, his columns. After B6 and
B7 the cards have their first buttons. B8–B10 arrive when the result cards of document 08 do. After B11 he opens «المشاهير» and
sees every page in the column of its stage; after B12 the talk is run from those cards. After B14 the hunt writes into one
list instead of the topics; after B15 the first «نجرّبه؟» card reaches him; after B16 a «جرّب» is all a test asks of him. After
B17 every problem has an owner, and after B18 every card has the short face.

**What the plan costs the running site.** Every merge to `main` redeploys the media buyer (`.github/workflows/release.yml`), so
eighteen steps are eighteen redeploys on top of those counted in `05-build-plan.md`; the fix of the four gaps and the clause
of the rule file are two more. The pull requests of this study redeploy it too, though no running code reads their files:
the merge job reads the changed paths only to hold back deploy files (`.github/workflows/release.yml:71-72`), and no deploy
is skipped for a merge of documents alone. Eight of the eighteen steps carry a migration, all additive: one nullable column in
B7, two and an index in B8, one index in B9, two nullable columns in B10, the page's columns with an index and one table in
B11, one table in B13, the idea's columns and one table of searched words in B14, and one nullable column in B17. And while a board is open it asks the live question that §3 describes, and reads itself again
when that answer changes; B1 keeps both small.

## 12. What the mock-up is, and what was checked

It is one HTML file of about 389 KB with no outside request: the fonts are embedded (the same two as the other mock-ups, licences in
`prototype/FONTS-LICENSE.txt`), the pictures are drawn shapes, and the data is an invented Thursday with seventeen invented tasks,
their week of runs, and ten invented pages of «المشاهير», each named by a topic and a letter. No name of a person, no contact
detail, no amount of money and no real link is in it.

What works in it: the four columns and their counters; the full screen; every button of §6 with its sheet, its note and its way
back; requests that move a card to «بدها قرارك» and the decision card that answers them, several at once on one task; runs that go
step by step, stop, are retried and finish; the filter sheet, the search, the saved views with «احفظ العرض»; the list with its four
orders; the timeline with its week; «تخصيص السبورة» with the settings §9 marks as in the mock-up; the two densities; the «؟» guide;
«يوم تجريبي», a scripted half hour (14:30 to 15:00 in about 24 seconds) in which cards arrive, move, stop, are retried and one lands
in gold; and the view «المشاهير» of §13, whole: its six columns, its buttons stage by stage, its record, its filters, its list
and its timeline.

What it is not: nothing is saved (a reload starts the Thursday again); no button reaches any system; a run starts the moment it is
asked for (in the system it first waits for its agent); a «تراجع» lasts one minute by the mock-up's own clock; the people and
agents in it are roles, not names; the «خطر» card and the decision cards are drawn like the site's but are not its components; and
the facts on its cards are placeholders, not the three facts document 08 fixes for each kind.

It shows the look and the behaviour, not how the build works inside. It draws the whole board again at every change, and its whole
invented week in the list; it changes the setting at every switch; and its runs move by its own timers. §11 says what the build
does instead of each. Its motion does follow the rules of §8, and that was checked (below).

**Where the mock-up differs from this document.** The second review of this study found these. The mock-up was not changed
for them: the document is the rule for the build.

- *Columns.* Every column can be switched off, a task in a switched-off column is not counted in the line under the board,
  and a task of «جاية اليوم» is not shown at all while that column is off (§3).
- *States.* A run that failed and a run that is stuck share one amber word (§10). The invented day has no card that waits on
  a handover without a failed step, and none that was asked for and left untaken (§6).
- *«سكّتها»* writes no line in «السجل» (§7).
- *The record of a page.* «تراجع» removes the line instead of marking it as taken back. Two invented lines say what was sent,
  which a line of the build cannot hold. And the lamps of the stages follow the order of the columns, where the build keeps
  the order of the talk (§13).
- *«اطلب تواصل»* names nobody who would hold the talk (§7).
- *«تخصيص السبورة».* The buttons of a kind cannot be reordered. While the view «المشاهير» is open, the kind whose buttons he
  edits goes back to «مشاهير» after each change. And «رجّع آخر تعديل» puts back what the board was when the sheet opened (§9).
- *Motion.* The green ring also opens when he says yes to a request; in the build it means one thing, a run that finished
  well. The cards of «المشاهير» grow as they are dealt. The lights of a card scrolled out of the screen keep running. The
  board's height on a phone is read and written from the scroll handler. And the search draws the whole view again at each
  letter (§8 and §11).
- *The filter «المجال»* has a third area, «البحث»; the site's tasks have two today.
- *A card* is one pressable element with its buttons inside it. The build takes the kit's card, where the touch of the row and
  the buttons are separate.
- *The file* sets no content-security rule of its own. It makes no request, and a page of the build gets the site's headers.

Checked on the final file, by script, at 390 px and at 1280 px (Chromium, with the network switched off). Five scripts hold 439
checks between them, and every one passes. The scripts are not in the repository: they ran on the study's machine against this
file, and the build's own tests take their place (§11). What they check:

- it opens with no request to anywhere and no console error or warning, through every screen and every sheet;
- no sideways overflow at either width; four columns and eleven cards when it opens (the counters say 2 · 3 · 2 · 8, and «خلصت»
  shows its last four); the four fonts loaded;
- the buttons: a mark shows «تراجع» beside it, and that «تراجع» takes it back; «تخطّى هالخطوة» and «ألغِ التشغيل» ask first, and
  «خلّيها» changes nothing; «تجاهل» asks nothing and leaves «شغّلها كمان مرة» under «⋯»; a found thing shows every button of its
  kind, and after «مش مناسب» only «رجّعه», on the board card too; a button the owner switched on in «تخصيص» appears on that
  kind's cards;
- requests: a request moves its card to «بدها قرارك»; two requests on one task wait side by side, each with its own decision
  card and its own «اسحب الطلب»; a card that waits offers no «شغّلها كمان مرة»; a danger card that waits is still drawn as
  danger and cannot be muted; a no leaves the danger where it was and the pause can be asked again; a yes ends it, and no
  counter stays red;
- «المشاهير»: six columns hold the ten pages; exactly the two pages with an open request are gold; one page is walked from
  «مرشّح» to «اتفقنا» (handed over, a message logged, a reply logged, a deal asked for and approved), with one «تراجع» on the
  screen at a time and a record of six lines at the end; a talk he refuses folds the page with «ما وافقت», and «رجّعه» brings
  it back; the days before "late", the names of the stages and a hidden stage follow «تخصيص»; the filters, the search and a
  saved view of pages work; the list has ten rows in each of its four orders; the timeline shows the lines of each day; and
  no card, sheet or line of that view holds a run of six digits, a currency, a link or an address sign;
- the scripted day ends at 15:00 with nothing left running, and «رجّع البداية» returns to 14:30;
- with the phone asking for less motion, and with the owner's switch off, no animation runs anywhere and every button still works;
- the rules of §8: no animation and no transition touches a layout property; on the phone only the shown column's lights run, and
  the page's lights pause under an opened card; clearing the search and «عرض الكل» bring cards back with no arrival, and a task
  that starts in the scripted day arrives once; after a swipe the counter's mark and the board's height follow the column;
- in thirty-four screens at 390 px nothing a finger presses is smaller than 44 px in either direction, and in twenty-six screens
  at 1280 px every control is 40 px or more; the only text sizes drawn anywhere are 14, 16, 20 and 24 px;
- all visible text of the seventeen cards and the ten pages, each opened with its sheets (1,039 lines), holds no Latin word, no
  amount of money, no phone number and no link.

The four recordings are walks through that file with a script pressing the buttons; the round dot is the script's finger and is
not part of the mock-up. A browser records in page pixels, so for the phone videos the file was shown inside a 390 × 844 frame drawn
at twice its size: the page inside sees a 390 px screen, and the video is 780 × 1688 with sharp text.

Not checked: a real phone (the plan's step B3 does it), and a screen reader beyond the labels and the roles in the markup. No
frame was timed: every line here about what motion costs comes from reading the code and from the checks above.

## 13. «المشاهير»: one card per page, with the history of every contact

Ahmad's addition of 10/12: talking to well-known pages so that they promote a product is a task of the media buyer, and it gets
its own kind of card on this board. It left «المشهد». One card per page: the product, whether we talk to it or not, whether we
talked, its reply, the outcome, and the history of every contact. A deal or an amount is a request for his approval, never a
direct action. No phone number and no contact detail is on a card's face or in Telegram.

### What the site has today

- **Two tasks**, kept as chains of steps (`src/core/job-chains/muse-jobs.ts`). The outreach task (`:67-75`) reads a list of
  candidates, asks its agent for new replies "from the approved channel only", writes the follow-up "from the approved text
  only" for "the fixed list only", stops at an approval for "any money agreement or offer", and ends with two lines on where
  each one stands. The task's own list of what nobody defined yet has two lines: the candidates, the text of the message and
  the ceiling of the offer; and the channel the replies come from. The report task (`:147-153`) writes a short report whose
  fields and place are undefined too.
- **One Telegram topic**, «المؤثرين» (`src/core/telegram-topics.ts:37`).
- **No table.** Nothing in `prisma/schema.prisma` holds a page, a contact or a stage. "Where each one stands" exists today only
  as two lines of a run's summary, written again every day. Nobody can open one page and read what happened with it.

### The design in five lines

1. **One standing task, and the pages are the things it follows.** «التواصل مع المشاهير» has one card on the board like any
   task: its latest run and its column. A page is a found thing with a stable key, the platform and the account
   (`08-result-cards.md` §4), and it lives from run to run. The task's card says how many pages stand in each stage; it does
   not draw them.
2. **A view of the same board.** The saved view «المشاهير» (the one with a star) turns the board into one card per page, in
   columns that are the stages of the talk. The switch, the filter sheet, the search and «تخصيص السبورة» are the same ones. It
   opens from its button in the row of views, or from «شوف المشاهير» on the task's card.
3. **Six stages**, his to rename, reorder or hide.
4. **The history is a record.** Every contact is one line, with who and when. The list shows a row a page, and the timeline a
   line a contact.
5. **Nothing private can be typed.** A reply is one of five fixed choices. No card, sheet or line of the record has a text box.

Why a view and not a place of its own: "who is where" is a question about stages, which is what columns are for, and a saved
view of the same board adds no fifth place and no tab inside «النتائج». Ten pages as ten things inside one card of «خلصت» would
hide exactly what he asked to see.

### The six stages

| Stage | A page stands here when | What moves it |
|---|---|---|
| **مرشّح** | a run found it, or somebody added it, and nobody decided yet | «كلّف بالتواصل», or a yes to «اطلب تواصل» → «نحكي». «مش مناسب» → «ما مشي» |
| **نحكي** | somebody holds the talk, and nothing was sent yet | «سجّل تواصل» (the first message) → «حكينا» |
| **حكينا** | a message went, and we wait for the page | «سجّل الرد» → «ردّ»; or → «ما مشي» when the reply is «رفض» or «ما في رد». After a number of days with no reply the card says «بلا رد من 3 أيام», in amber, and stays here: the number is his setting |
| **ردّ** | the page replied: قبول مبدئي · طلب تفاصيل · طلب مبلغ | «اطلب اتفاق» and his yes → «اتفقنا». More talk is logged here with «سجّل تواصل» and «سجّل الرد» |
| **اتفقنا** | he approved the deal | the rest is the work of whoever holds the talk; «سجّل تواصل» keeps the record going |
| **ما مشي** | it ended: رفض · ما في رد · مش مناسب · ما وافقت. One column for all four, and the reason is the word on the card | «رجّعه» puts the page back in the stage it was in |

A page with an open request is gold **in the stage where it stands**. It does not jump to another column: the column says where
the talk is, the gold says that it waits for him, and the counter of that stage carries the gold dot. In the main view the
task's own card stands in «بدها قرارك» for as long as one of its pages waits, with «شوف القرار» and «شوف المشاهير».

### The card of a page

- **On the board:** the page's public name, with the product under it; one word (بدها قرارك · بلا رد من N أيام · اتفقنا · جديد ·
  the stage's name · the reason it ended); one line that says where the talk stands; two facts, each with who said it
  (آخر تواصل · الرد); «عند …», the one who holds the talk; two buttons, then «⋯»; and at the bottom the last move and who made it.
- **Opened:** the decision, when one waits; «وين وصل التواصل», a lamp for each stage with one sentence («المرحلة 4 من 5: ردّ»),
  in the order of the talk whatever order he gives the columns;
  the three facts of the kind (المنتج · الرد · النتيجة), each with its source and «—» while it is not known; «سجل التواصل», every
  line newest first; and every button that still applies.
- **The three views.** The board orders a column by what needs him: a request first, then the late ones, then the latest move.
  The list is one row a page (آخر حركة · الصفحة · مين ماسك · المنتج · وين وصل · الحالة), in four orders: حسب المرحلة · حسب المنتج ·
  آخر حركة أول · اللي بدها شي أول. The timeline shows every line of every record under its day; the word beside a line says what
  the line is (ترشيح · تكليف · رسالة · رد · طلب · موافقة), and gold marks only a request that still waits.
- **Three surfaces, one row.** The board's face, the opened card and the bell show different fields on purpose, all from the
  page's one stored row. The face shows what changes from day to day (آخر تواصل · الرد), because the product and the holder
  already stand on it as its second line and its «عند …». The opened card shows the three facts document 08 gives the kind
  (المنتج · الرد · النتيجة). The bell shows what he needs before he opens the site (المنتج · آخر تواصل · ماسكها). No surface
  shows a field that the row does not hold.
- **The filters of this view:** المرحلة · المنتج · مين ماسك التواصل (with «لسا ما حدا») · شو بدها (بانتظارك · بلا رد من فترة · جديد) ·
  آخر حركة. The search reads the page's name and the product. A filtered set is saved as a view of its own («سيروم الشعر») and
  keeps the star.

### The buttons of a page, and what each really does

| Button | Class | Offered in | In the system | Way back |
|---|---|---|---|---|
| **كلّف بالتواصل** | شغل لحدا | مرشّح | one task through the route of «كلّف …» (§7), for the person or the agent he picks, with the page as its subject and its card in Workspace. The page moves to «نحكي» and shows «عند …». An agent that holds a talk may send the approved text only, on the approved channel only; today's task has neither defined (above), so until decision 35 fills them the choice is a person | «تراجع» beside the mark, until the task goes out |
| **سجّل تواصل** | مباشر | نحكي · حكينا · ردّ · اتفقنا | one line in the record: a message was sent. **The button sends nothing.** The message goes out where the holder talks to the page, and the line only says that it did; it holds no word about what was in the message (whether a short closed list of "about what" is added is a question under decision 38). From «نحكي» the page moves to «حكينا» | «تراجع» beside the line, for a minute |
| **سجّل الرد** | مباشر | حكينا · ردّ | one line with the reply as one of five choices. قبول مبدئي · طلب تفاصيل · طلب مبلغ move the page to «ردّ»; رفض · ما في رد close it into «ما مشي». «طلب مبلغ» records that a price was asked, never the price | «تراجع» beside the line, for a minute; «رجّعه» for a page that closed |
| **اطلب اتفاق** | طلب موافقة | ردّ | the request of §7: a decision card about this page, with no amount on it. A yes moves the page to «اتفقنا». A no leaves it in «ردّ», and the deal can be asked for again | «اسحب الطلب», while it waits |
| **اطلب تواصل** (in the catalog, off by default) | طلب موافقة | مرشّح | the request of §7: talk to this page or not, naming who would talk. A yes hands the talk to that one and moves the page to «نحكي». A no folds it into «ما مشي» with «ما وافقت» | «اسحب الطلب», while it waits |
| **مش مناسب** | مباشر | every stage but «اتفقنا», and not while a request about the page waits | the page folds into «ما مشي» | «تراجع», and later «رجّعه», which puts it back where it was |

**«تراجع» stands beside the last move only.** A page's moves are a chain: the hand-over, then the message, then the reply. Taking
back an older move while a later one stands would leave a record that never happened. So the card shows one «تراجع» at a time,
beside the last line, and an older move is taken back after the one that followed it.

**Who decides "talk or not".** With the default buttons, «كلّف بالتواصل» is the decision: whoever may press it has said yes.
«اطلب تواصل» is for somebody who may not decide it alone. Which roles hold which is decision 34.

### What is never on a card, and where the amount goes

- **Contact details.** The system keeps the page's public name, its platform and its public address, the last so that the
  holder can open the page from the site. A phone number, a private account or an e-mail address is stored nowhere: it stays
  where the holder talks to the page. The record has no text field, so none can be typed into it by mistake.
- **The amount.** It is not on the card, not in the record, not in the request (whose numbers and amount every agent reads,
  §7) and not in a task's note. The decision card says «سعر الاتفاق —» with «بتشوفه إنت بس». Decision 37 asks where the amount
  is written: nowhere in the system, or in the protected field of step B13, which the owner alone reads.
- **Telegram** gets one message for a run of the standing task, and only when something changed since the run before (the
  rule of `08-result-cards.md` §5: one message a run, and silence means all is well). For a page it carries six fields and
  no more: its public name, its product, its stage, the reply's choice, when the last contact was, and who holds the talk:

```
المشاهير · صفحتين بدهم شي
صفحة عناية (أ) · ردّت: طلب مبلغ
• المنتج: سيروم للشعر
• آخر تواصل: اليوم 10:40
• ماسكها: مسؤولة التواصل
و1 كمان: بلا رد من 3 أيام
التفاصيل والقرار عالموقع: رابط واحد
```

  Never an amount, a phone number, the address of the page or the words of a message. A decision still rings the way every
  decision does: with its title and its reason, on his phone and in the group's «الموافقات» topic (§7). Both are fixed
  sentences that the board's route writes, and the amount field of a deal request is empty, so that bell names the page and
  says nothing else about it.

### What it does to today's two tasks

Nothing, in this study. In the build, what the outreach task keeps follows decision 35: under its first option the agent no
longer reads replies or writes a follow-up, so those steps leave the task; under the other two it keeps its steps and its
approval. In each case its last step writes the lines of the record through the tool of step B11 instead of two lines of
free text. The report task would have nothing to say that the view does not already show; whether it stays is decision 17.
(If the merge that `07-tasks-review.md` proposes for these two is approved, the one task that remains carries the contact,
and the same holds for it.) The four things the outreach task still lacks (the list of candidates, the approved text, the
ceiling of an offer, the channel of the replies) are not designed here: they are his to give, in decision 35.

### Built in three steps

B11, B12 and B13 of §11: the view read only, then its buttons, then the protected amount if he wants it in the system. Each
has its files, its migration and its way back in that table.

## 14. Decisions for Ahmad

Fourteen, written in his language with their options in `06-decisions-for-ahmad.md` (25–38). For the board (25–33): what
«النتائج» opens on; the columns, their names and how far back the board looks; who may press each class of button, who may
withdraw a request, and who may close, cancel or skip a run that waits for him; whether a pause from the board is always a request,
whether it may wake him, and who answers a raise; the Workspace card for an agent's task; what a mute never silences; the
customization sentence of the rule file; the buttons of each kind and who receives each; and whether two boards stay. For
«المشاهير» (34–38): who decides "talk or not"; who talks, a person or an agent, and the four things today's task still lacks;
after how many days a page is late and what happens then; where the amount of a deal is written and who sees it; and the names
of the stages. One question is added there too: where his standing test list is written today. No business value is decided
in this document.

**Added 11/12**, for the funnel, the problems and the short face: 53 (the names of an idea's computed states), 54 (who says
that a test won), 55 (whether a «لا» holds for good or for a time), 56 (what becomes of the Telegram topics, now that a bell is
one line), 62 (the one number of each kind of card), 64 (how many ideas a week reach him, the weights of the score, and
whether an idea with a «—» may reach him), 65 (whether «جرّب» is also his yes to the test's launch), 66 (after how many days an
open problem reaches him, and who may close it) and 67 (whether a card ever carries a real picture). Decisions 53, 55 and 56
were written on 10/12 for a board of five columns and are rewritten in place, with the date. Decisions 61 and 63 belong to
the bank and its border and are listed in `10-production-machine.md` §21.

## 15. «صيد المنتجات»: one funnel, and one question for Ahmad

Two messages from Ahmad on 11/12. The first came with a description of how the work is organised today, three Google Sheets
and four Telegram groups: «ابعتهم بس عشان ياخد فكرة. أنا ما بدي شيتات لأنها معجوقة، بدناش عجقة بأي مكان». The second came with the
list of all fifty-four tasks and his question about the hunting ones: «صيد المنتجات، شو هدول كلهم؟ شو ح بعمل فيهم؟». What he asked
for: **one funnel.** Every source pours into one list of ideas. Only the strongest few a week reach him, each as a card that
asks «نجرّبه؟» with two buttons, «جرّب» and «لا». «جرّب» opens the videos task, the page and the test. A repeat is stopped by
code and not by a column. This section is that design. It moves no data and deletes no sheet: both wait for his word.

### What there is today

Described from his two files. No sheet was opened in this study, and the tabs that hold old orders were not looked at.

- **Fifteen tasks** hunt and research, and every one of them posts into Telegram: the private research group and the management
  group. Ten of them hunt product ideas (the ad library, Instagram trends, TikTok, three for China, the morning hunt, pricing, the
  weekly harvest, and the daily hunt that also designs a product). The other five are not ideas: the market and the competitors,
  the suppliers, and the talk with well-known pages. Those have their own kinds of card on this board already (§6, §13).
- **One workbook, twenty-five tabs.** Two gather ideas (735 rows from every source; 129 numbered ideas that came from people's
  complaints). Each hunting source has a tab of finds and, beside it, a tab of the words already searched: the Facebook ad
  library (323 finds, 403 advertising pages, 321 words), X, TikTok, Instagram trends, the morning hunt, and three for China
  (reels, Meta, Temu). Then a run log, a rules tab, one source that is switched off, and tabs about materials and suppliers.
- **The same four columns everywhere:** «قرار أحمد», a tick «انجرّب ✓», a bank of words that must not repeat, a run log.
- **On the site:** a found idea already has a kind and a key (`08-result-cards.md` §4: «فكرة منتج», keyed by its normalised
  name), and the site has a page of tests, each "with its hypothesis, status and result"
  (`src/app/(app)/ads/tests/page.tsx:7`).

What goes wrong with it, in his own words: a lot of talk in topics that never reaches a decision. And in his example of the same
night: the bank sheet said «جاهز» on sixty videos that had already been used. A cell that somebody types can be wrong and nobody
notices. So the rule of this section: **a person presses a decision; a fact is computed.**

### The funnel

```mermaid
flowchart TD
  A1["مكتبة الإعلانات"] --> L
  A2["تيكتوك · ترندات انستا · X"] --> L
  A3["الصين: ريلز · ميتا · تيمو"] --> L
  A4["شكاوى الناس · فكرة باليد"] --> L
  L["One list of ideas<br/>three doors refuse a repeat<br/>the same idea is one row"] --> R["The code ranks it<br/>a score from counted facts"]
  R -->|"the strongest few a week"| Q["«نجرّبه؟»<br/>the one card that reaches Ahmad"]
  R -.->|"the rest"| K["stays in the list, silent"]
  Q -->|"جرّب"| W["Three things open by themselves<br/>the videos task · the page · the test"]
  Q -->|"لا"| F["Folded<br/>found again, it does not come back"]
  W --> T["بالتيست, then the result<br/>computed from real orders"]
```

1. **One list.** Every source pours into it. The same product seen by three sources is one row that says «شافوها 3 مصادر».
2. **Three doors refuse a repeat, in code:** the word that was searched, the link, and the idea itself.
3. **The code ranks.** The score is computed from facts that can be counted, with weights that are his settings. An agent's own
   opinion of an idea is never the rank (the rule of `08`: no rule acts on an agent's mark).
4. **Only the strongest few a week reach Ahmad**, each as a «نجرّبه؟» card. How many is his number (decision 64).
5. **Two buttons:** «جرّب» and «لا». Nothing else is asked of him until there is a result.
6. **After «جرّب» the card walks by itself.** Preparing, in the test, the result: each is computed, and nobody ticks a box.

His first wording of the stages, «الفكرة ← محتمل للتيست ← تصميم ← تيست ← نتيجة», is this same walk: «الفكرة» is the list;
«محتمل للتيست» is the card that reached him; «تصميم» is the preparing; then the test and its result.

### The «نجرّبه؟» card

The four facts are the ones he named.

| On the face | What it is | Where it comes from |
|---|---|---|
| **الدرجة**, the card's one number | the computed score, out of ten | code, from the counted facts below; «ليش؟» opens its parts and their weights |
| الدليل | how many sources saw it: «4 مصادر» | the finds of the sources, counted. Behind the tap: which sources, how many ads and pages run it and for how long |
| السعر من علي بابا | the price at the source, with its day. «—» while nobody found it | the pricing step of the hunt. A price is a fact with a source, never a guess |
| فيديوهات متوفرة؟ | how many reference videos exist for it | the reference links kept for this idea; from the scene's door once the scene exists |

Its state is the one word «نجرّبه؟». Its decision is the pair «جرّب» · «لا». It is the one card of this study whose face carries
three small facts beside its number, because Ahmad listed them himself; they stand as one quiet line under the number (§17).

Behind «التفاصيل»: what each source saw; the problem it answers, in one line; ideas that look like it; whether it was seen or
refused before; and exactly what «جرّب» will open. Picture: `prototype/screenshots/before-after-390-03-hunting.jpg`.

**The card is a decision of the site.** When an idea reaches him the funnel makes a request in «بانتظارك», where every decision
already lives; the card on the board is that request, and its two buttons are its yes and its no. So it is answered on the site
and never from Telegram, by the owner only.

### «جرّب» and «لا»: what each really does

**«جرّب»** is his yes. Three things open, each a real thing in the system:

1. **The videos task:** a task for whoever makes the videos (a role named in the setting, not a name in the code), for five
   videos of this product, with the idea's reference links and its Workspace card. Five is his number of 11/12 and a setting.
   Once the scene's machine exists (`10-production-machine.md`) the same press is an ask to the scene instead: videos for this
   product, in this market.
2. **The page task:** a task for whoever builds the landing page, with the product's facts and their sources.
3. **The test:** prepared by the media buyer's own steps, as every change to Meta is: a change set, created paused, switched on
   after the settings check, with the test budget of his standing rules. It is prepared when the videos and the page are done.

His words are «وتيست تلقائي». So the first reading is that «جرّب» is also his yes to that test, at the standing test budget,
which the confirmation shows him before the press goes through. The other reading is that the test comes back to him once, as
one more card, «التيست جاهز: أطلقه؟», because days can pass between the press and the launch. Both are built as one switch, and
which one is on is decision 65. This document does not choose.

**«لا»** refuses the request and folds the idea. An idea he refused and that is found again does not come back as new: its row
counts one more sighting and says «شفناه قبل · قلت لا». Whether a no holds for good or for a time he picks is decision 55.

### After «جرّب»: the card walks by itself

| State, one word | Means | Its one number | Computed from |
|---|---|---|---|
| **عم يتجهّز** | the videos and the page are being made | «3 من 5 فيديوهات» | the two tasks' own states; the scene's bank count for the product once it exists |
| **التيست جاهز** | only when decision 65 asks for the second yes | — | the two tasks are done and the change set is prepared |
| **بالتيست** | the test runs | confirmed orders so far; «—» before the first | the site's tests page and the OMS numbers |
| **رابح · ما مشي · لسا ما بيّن** | the test was judged | confirmed orders | his rule for a test's verdict (decision 54), on confirmed and delivered orders |

A winner shows one button, «ابعته للتصنيع»: a task for whoever runs manufacturing, with the card's facts and their sources. That
is the last stage of his own list, «تصنيع». Until then Ahmad presses nothing.

**On the board** the saved view «صيد المنتجات» shows four columns, the four states above from «نجرّبه؟» on, with one card per
idea, exactly as «المشاهير» does for pages (§13). No new place, and no tab inside «النتائج». The list itself is not on the board:
one line under it says «القائمة: 512 فكرة» and opens it for whoever wants to read, search or filter it (المصدر · الشكل · البلد · من
إيمتى), and «رجّعه» brings a folded idea back.

### The sources

A source is a row of the setting, not a place: its name, the task that feeds it, on or off. A card carries the tag of every
source that found it.

| Source | What a find brings to the idea's row, each fact with this source's tag |
|---|---|
| مكتبة إعلانات فيسبوك | the form, the symptom, the claim, the ingredient, the country, how many ads and pages, the age of the oldest ad |
| X · ترندات انستا · صيد الصبح | the idea, the problem, the link |
| تيكتوك | the hook, the form of the ad, how it did |
| الصين (ريلز) · الصين (ميتا) · تيمو | the link, the likes, the price at the source |
| شكاوى الناس | how many complaints, and one quote with no name on it |
| يدوي | «فكرة جديدة»: Ahmad or the team adds one by its name, its form and its problem, from short lists |

A source that is switched off stays a row that is off (the one that is stopped today). A new source is a new row. A mark an
agent gives an idea («مؤشر القوة») is kept as *that agent's* opinion, with its name, behind the tap. It is no part of the score.

**The ten hunting tasks become one.** `07-tasks-review.md` already merges them into one host with a different source each day.
The host no longer posts a report anywhere: it writes its finds into the list through a tool that takes fixed fields only, and
the list does the rest. `11-from-to-ar.md` has the row of each of the fifty-four tasks.

### The three doors against a repeat

1. **The word.** Each source keeps the words it has searched. A word is stored reduced (letters unified, marks dropped, spaces
   and case folded) under a unique index per source. The agent's tool hands out only words not yet searched, and logging a word
   a second time is refused with the day it was searched and what it found. This replaces the five word-bank tabs.
2. **The link.** A reel, an ad or a product page is stored by its reduced address: the reducer this study designed for the scene
   (lock 1, `03-data-model.md`). A repeated link adds nothing and names the row that holds it. Once the scene exists the list
   asks the scene's door, so there is one reducer and not two.
3. **The idea.** The key of «فكرة منتج» is its normalised name. The same name again is **merged**: the new source's tag and
   facts join the one row, and its counter of sources rises. The same product under another name cannot be caught by a key, so
   a second net: when two ideas share the form and the main ingredient or symptom, or their names are close after reducing (the
   measure and its limit are settings), the two are shown side by side with «نفسها: ادمج» and «غير: خلّيهم». The answer is
   remembered and the pair is never asked again.

**«ممكن نفس الفكرة» is not a question for Ahmad.** It is answered in the list by whoever the setting names, and it never becomes a
card of his. An idea reaches him only after its doubles were settled, so he is never asked the same product twice.

### The score

The score decides what reaches him, so it is code, and he can read all of it.

- **What goes in:** how many separate sources saw the idea; how many ads and advertising pages run it and for how long; how many
  complaints name its problem; whether a price at the source is known; how many reference videos exist for it.
- **What does not:** an agent's opinion; anything about a customer; Meta's own purchase counts of somebody else's ad.
- **The weights and the scale are settings**, with earlier versions kept. The first values are a proposal for him to change
  (decision 64). «ليش؟» on the card shows each part, its value, its weight and its source.
- **The pick.** Once a week, on the day he sets, the strongest ideas that he has not answered become «نجرّبه؟» cards, up to his
  number. An idea whose price or videos are still «—» can wait for them or come as it is: also decision 64.

### Telegram

One line and one link, and only when a card reaches him (§17):

```
فكرة بدها قرارك: مصباح قراءة بمشبك · افتح البطاقة
```

Nothing else comes from the hunt: no daily report, no list of finds, no topic per source. Whether the topics of the research
group are closed or kept as silent archives is decision 56.

### Built in three steps

B14, B15 and B16 of §11, after B8–B10: the list with its three doors and its sources; the score, the weekly pick and the
«نجرّبه؟» request with its two answers; what «جرّب» opens, the computed states and the winner's button.

## 16. «المشاكل»: a card with an owner

Today one Telegram topic of the management group holds the problems and the stuck work. On 11/12 it showed 248 unread
messages. Ahmad asked for its replacement: a problem card with a state, مفتوحة · انحلّت, and an owner; and only the open ones
reach him.

### Why the topic fills up

Three of the tasks whose results land there are checks of the agents' own tools: one runs every half hour, one every three
hours, one every night. Three more are one-time checks that are switched off. Whatever else is written there by hand was not
read in this study. Nothing in a topic says which message is still open, whose it is, or since when; a problem that comes back
is a new message; and a solved one is never taken away.

### The design in six lines

1. **A failed run is not a new card.** The board already shows each task once, with its latest run: a check that fails is one
   card in «فيها مشكلة», however many times it failed, and it leaves that column by itself when its next run passes. So the three
   checks need nothing new, except to stop posting: a run that found nothing wrong writes nothing anywhere but its own page.
2. **A problem that is not a run is a team task with a mark.** The site already has the row for it: a title, a state, an
   assignee, a link to what it is about, and a board (`prisma/schema.prisma:1309-1342`). A problem is a task on a board «المشاكل»
   in «المهام», the place where "what waits for whom" already lives. No new place, and no new table.
3. **Two states for the reader:** «مفتوحة» while its task is not done, «انحلّت» when it is. The five columns of a team task
   (`src/core/tasks.ts:8-14`) stay behind the tap.
4. **Always an owner.** A problem is opened with its owner: whoever opens it, until it is handed on. A problem with no owner
   shows «عيّن صاحبها» as its one button, and it is the only kind that reaches Ahmad on the first day.
5. **One card per problem.** A person opening a problem is first shown the open ones that look like it, and adds a line to one
   of them instead: «رجعت · 4 مرات». An agent that reports a problem does it through a tool that takes a subject from a short
   list and a thing, and the same subject and thing again add a line to the open card.
6. **Closed by its owner,** with «انحلّت». Nothing solved is deleted: it leaves the open list and stays in the record.

**It can start today, with no code.** The owner can already make a board of tasks from a template
(`src/core/customize.ts:2-3`), and an agent can already open a task (`create_task`, `src/server/mcp/tools.ts:553`). So a board
«المشاكل» and the habit of opening a task there instead of writing in the topic need nobody's build. What needs one is the rest:
the two-state face, the key against a second card, the line on the home place and the bell.

### The card

| On the face | |
|---|---|
| kind and owner | «مشكلة · صاحبها: مسؤول الشحن». The owner is one of the people the site already knows a task can be given to; never a phone. (The mock-up writes a role, because it holds no person's name) |
| title | one line, 60 characters at most |
| the one number | «مفتوحة من 3 أيام» |
| the one state | مفتوحة · انحلّت |
| the one button | «انحلّت», for its owner. Or «عيّن صاحبها» when it has none |

Behind «التفاصيل»: what was said about it, every line on the one card; how many times it came back; the record of who opened it,
who took it and when. Picture: `prototype/screenshots/before-after-390-04-problem.jpg`.

### What reaches Ahmad

- On the home place, one line: «مشاكل مفتوحة: 3». It opens the open cards, oldest first. Solved ones are not there. (The home
  place is «المكتب» in today's code, `src/lib/nav.ts:50`; the rule file still calls it «الرئيسية».)
- A problem reaches him by a bell only when it has no owner, or when it has stayed open past a number of days that is his
  setting (decision 66). The bell is one line and a link (§17).
- «انحلّت هالأسبوع: 6» is one quiet line that opens the record. Nothing solved is ever deleted.

### What the six tasks become

The three one-time checks are closed (`07-tasks-review.md` §5). The three standing checks stop posting to the topic: when one
fails, its card is in «فيها مشكلة» on this board; when it passes, nothing is written. `11-from-to-ar.md` has their rows.

### Built in one step

B17 of §11: the mark and the two-state face on the board «المشاكل»; the look-alike check before a problem is opened; the agents'
tool with its fixed fields; the line on the home place; the bell.

## 17. The short face: one number, one state, the decision button

Ahmad's verdict on today's results, 11/12: «مش منظمة وعشوائية وكلام كثير». His rule, for this board and for the scene alike:
every result is a short card. One number that matters, one state, the decision button, and the details hidden until he asks.
No long paragraphs. No second card for the same thing. Every source pours into the same shape. `10-production-machine.md` §14
states the rule and how it is kept; this section is what it changes on the board.

### What changes on a card of the board

| Part | As drawn on 10/12 (§3, `08-result-cards.md` §2) | From 11/12 |
|---|---|---|
| Facts on the face | three, each with its source | **one number**, with its source. The other two are behind «التفاصيل» |
| State | one chip | unchanged: one word |
| Buttons on the face | two, then «⋯» | **one main button**, the decision of the card's state. A yes-and-no pair counts as one decision («جرّب» · «لا»). The rest are behind «⋯», as before |
| Picture, warning, tags, the last move | on the face | behind «التفاصيل». The one exception is a card that is a video: it keeps its still, the one the site's own worker already cuts from the file (§11, B8). No other real picture is in the eighteen steps |
| Summary line of a run | one line | one line, with a length limit kept by the tool that writes it |

Which number is the one, per kind. Each is a setting, and this table is the proposal (decision 62).

| Kind | Its one number |
|---|---|
| فكرة منتج | الدرجة |
| مورد | أقل طلبية |
| منافس | إعلانات شغّالة |
| روابط مرجعية | انضاف اليوم |
| مشاهير | what her videos brought in confirmed orders; «—» before any |
| تنبيه مراقبة | the value that crossed its limit |
| جولة إعلانات | how many wait for him |
| ملخص | the day's confirmed orders |
| مشكلة | days open |
| a run with no thing | — : its state and its hour say it all |

### How it is kept

- **One card per thing** is already the key of `08-result-cards.md` §4 and the table of step T5. The rule adds nothing here.
- **One shape per kind, whatever the source.** A task does not send a card or a text. It sends facts about a thing through a
  tool that takes fixed fields only, as the tool of «المشاهير» does (B11), and the code places them on that thing's card.
- **No paragraph can be written**, because no field of a card's face holds one. The long text of a run stays where it is today,
  on the run's own page, behind the card.
- **A check counts** the main buttons of every card and every opened card, and fails on two.

### Telegram is a bell: one line and one link

`08-result-cards.md` §5 allowed a message of seven lines. From 11/12 it is one line: what it is, its one number or state, and
the link to the card. Silence still means that all is well.

```
جولة الليل: 2 ناطرينك · افتح البطاقة
```

### Before and after

The same result twice, drawn in `prototype/before-after.html` with invented values: a hunting report of one long paragraph
against the «نجرّبه؟» card (`prototype/screenshots/before-after-390-03-hunting.jpg`), and the problems topic against one card
with its owner (`before-after-390-04-problem.jpg`). The pair for a video of the bank and for the bank's daily message is in
`10-production-machine.md` §14.3.

**The board's own mock-up was not redrawn.** `prototype/results-board.html`, its pictures and its two videos are of 10/12: their
cards show three facts and two buttons. Everything else they show (the columns, the views, the filters, the history, the
motion, the classes of buttons) stands. Redrawing the face is step B18 of §11, on the real page, not one more mock-up.
