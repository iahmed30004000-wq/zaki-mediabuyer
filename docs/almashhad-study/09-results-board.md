# 09 — The results board: every task and its latest result, on one board

Mock-up: `prototype/results-board.html` (one file, offline, invented data, Arabic, right-to-left; it is downloaded and opened in a
browser). Two screen recordings of it, in `prototype/video/`: `board-390.mp4` (a phone, 390 px wide, about 90 seconds) and
`board-1280.mp4` (a wide screen, about 80 seconds). Screenshots, in `prototype/screenshots/`:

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
| `board-1280-01-board.jpg` | the wide screen: four columns side by side |
| `board-1280-02-full.jpg` … `board-1280-06-customize.jpg` | the full screen, the decision card, the list, the timeline and the customize sheet, wide |

This is a design and a mock-up. It changes no code, no task and no setting. Building it waits for Ahmad's decision.

## 1. What Ahmad asked for, and what the results tab is today

His words (10/12): «النتيجة لازم تكون أنظم وفيها تاريخ وفلاتر وقوائم عرض وأكثر تفاعل وأزرار… بس لازم ينظم.» He approved that a result
becomes a card (`08-result-cards.md`) and that results stay in the media buyer, not in «المشهد».

Today «المهام ← النتائج» is one flat list. The page is `src/app/(app)/tasks/results/page.tsx` (95 lines), and the line numbers in
this list are its own:

- the last 60 lines (line 39), each one the task's name, a state and a summary cut at 160 characters (`src/server/reports.ts:34`);
- three filters: الإعلانات or التشغيل, one day, one task (lines 35–37). Nothing can be saved, and there is no search;
- the same result twice in a row folds into one line with «× N» (line 77). That is all the history there is;
- a line opens the report. **No button acts on a result.** The buttons that exist (retry, skip, cancel) are on the run's own page;
- a task that is running, waits for a decision or broke is not on this page at all. It is under «هلق». So "what happened" and "what
  is happening" are two screens, and neither shows every task at once.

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
| One versioned setting for the board's shape | values in the code | his rule: nothing fixed in code. The setting store already keeps every version and can go back to any (`src/server/settings.ts:145-171`) |
| Motion only for a real change | decoration | the site's motion contract (`src/core/motion.ts`), and it is what makes a board readable at a glance: the eye goes to what moved |

## 3. The board

### Columns

| Column | A task stands here when | Read from |
|---|---|---|
| **بدها قرارك** (gold) | its latest run waits for the owner's answer, or somebody pressed an «اطلب…» button on one of its results | an open decision that names the task or its run |
| **فيها مشكلة** | its latest run failed, was lost or stopped at a step; or its slot passed with nothing; or its latest result is a danger alert | the run's state (`failed · lost · missed`, or `waiting` on a failed step); the state of the result card |
| **شغّالة هلق** | a run is going, or was asked for and waits for its agent to take it | the run's state (`running · queued`) |
| **خلصت** | its latest run ended and asks for nothing: it finished, or a person cancelled, closed or dismissed it (the word on the card says which) | the run's state (`ok`, or `skipped` and why it ended); newest first |
| **جاية اليوم** (off by default) | it has a slot later today and none of the above | the day's plan that «جدول اليوم» already computes |

The columns follow a grouping the site already has. `jobStatus` gives every task one word for its state, the same on every screen,
and `jobCounters` groups those words: a run that goes and a run that waits to be taken count together, and stopped, stuck and
missed count as a problem; in its own words, "a request that waits in the queue is not a problem" (`src/core/jobs.ts:82-95` and
`:108-113`). The results board keeps that grouping and adds one split: a run that waits for the owner's decision leaves the
problems and stands in «بدها قرارك». A run that waits to be taken moves to «فيها مشكلة» when the site's own watchdog calls it stuck
(`src/jobs/watchdog.ts:291-298`), so the board and the bell never disagree. The existing «هلق ← لوحة الحالات» draws seven columns
from the same facts (`colOf`, `src/lego/tasks/views/model.ts:93-105`). Nothing is guessed: a task with no run in the days the board
looks back over is not on it (it is in «كل المهام»).

Order inside a column: the longest wait first in «بدها قرارك»; danger first, then the newest, in «فيها مشكلة»; the earliest start
first in «شغّالة هلق»; the newest first in «خلصت». «خلصت» shows the last four with «عرض الكل (N)»; the number is Ahmad's setting.

On a phone the board shows one column at a time. Four counters stay on top, each a button with the column's name and its count;
a tap or a sideways swipe changes the column, and the counter that received a card flashes once. At 1024 px and wider the columns
stand side by side. A line under the board says how many tasks are shown and how many a filter hides. Nothing is hidden silently.

### The card on the board

| Part | Rule |
|---|---|
| Kind and task | the kind's icon and word (the eight kinds of `08-result-cards.md` §4), and the task's name |
| One state | the site's own word for the run's state (`src/core/jobs.ts:63-75`), or the state of the result from document 08. The mock-up shows «بدها قرارك» (gold) · «خطر» (red) · «واقفة · بدها حدا» · «فاتت» · «شغّالة» · «جديد» · «تغيّر» · «شفناه قبل ×N» · «للعلم» |
| The result | one line: what the run found or where it stands |
| Steps | only while it runs or where it stopped: a lamp per step and one sentence («الخطوة 3 من 5: …») |
| Picture and facts | the card of document 08: one picture when the thing can be seen, three facts at most, each with its source; a missing value is «—» |
| One warning, one change | «السعر مش منشور» · «تغيّر: +4 إعلانات من آخر مرة» |
| Marks | what somebody already did with it: «بقائمة التيست» · «عند التصميم» · «وافقت» · «مسكّتة لبكرا الصبح» |
| Buttons | two at most, then «⋯» |
| Bottom line | the hour (the day too when it is not today), who ran it, and seven lamps: its last seven runs |

A run that found several things is **one card with a pile behind it** («صيد المنتجات · 3 بطاقات») and one button, «شوف الـ3 وقرّر».
The gold state has a soft halo that breathes; a running card has a thin line of light moving along its top edge; a danger card has a
red edge. No other colour carries meaning.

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
| «السجل» | who did what, and when: a retry, a request, an approval, a task sent | the audit log, which every one of these doors already writes (`AuditLog`, `prisma/schema.prisma:83`) |
| «شفناه قبل ×N» · «تغيّر» | the memory of a found thing | the "seen before" table of plan step T5 |
| The timeline | the week as seven days, each with a bar of how its runs ended; then the chosen day hour by hour, with a «هلق» line, what is still to come today, and what he himself pressed | the runs, the day's plan, the audit log |
| The list | every run of the week by day, with four orders: الأحدث أول · الأقدم أول · حسب المهمة · اللي بدها شي أول | the runs |

A date is always written the way he says it: «اليوم 14:06», «مبارح 21:00», then «الثلاثاء 8/12 10:30».

## 5. Filters, search and saved views

- **Filters** (one sheet): النوع (the eight kinds) · المجال · مين اشتغلها · الفترة (اليوم · آخر 3 أيام · كل الأسبوع). The sheet says how
  many tasks the choice leaves before it is closed. Every filter that is on shows as a tag above the board; a tap on the tag takes
  that filter off, and one «امسح الفلاتر» clears them all.
- **Search** over the task's name, the result's line, the kind, who ran it and the names of the found things. It reads Arabic the
  way people type it: «أ إ آ» as «ا», «ى» as «ي», «ة» as «ه», and no marks.
- **Saved views** are the row of buttons above the board, each with a live count: كل شي · شو بدّه مني · جديد وتغيّر · مشاكل ·
  قائمة التيست. «احفظ العرض» saves the filters that are on now under a name he types. A view is deleted from «تخصيص السبورة».
- The same filter and the same view apply to the board, the list and the timeline.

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
| مشهورة | اطلب اتفاق · كلّف حدا · مش مناسب |
| تنبيه مراقبة | كلّف حدا · ابعته لوكيل |
| جولة إعلانات | صفحة التشغيل · ابعته لوكيل |
| ملخص | صفحة التشغيل · ابعته لوكيل |

The catalog he picks from has fourteen buttons: the twelve of this table, and «اطلب تكبير» and «اطلب توقيف», which no kind shows by
default. A button is offered only where it can still do something: a thing already on the test list does not offer
«حطّه بقائمة التيست», a thing with an open request does not offer a second one, and a thing marked «مش مناسب» offers only «رجّعه».

### The buttons the state of the run adds

These act on **the task and its run**. They are not a setting, because each exists only for one state.

| The card is | On the card | Under «⋯» as well |
|---|---|---|
| waiting for his decision | شوف القرار · صفحة التشغيل | شغّلها كمان مرة · سكّتها |
| stopped at a step | أعد المحاولة من هون · تخطّى هالخطوة | سكّر التشغيل · صفحة التشغيل · سكّتها |
| a missed slot | شغّلها هلق · تجاهل | صفحة التشغيل · سكّتها |
| a danger alert | اطلب توقيف · كلّف حدا | صفحة التشغيل · سكّتها, which here only says that a danger is never silenced |
| running | ألغِ التشغيل | سكّتها |
| finished | the kind's own buttons | شغّلها كمان مرة · صفحة التشغيل · سكّتها |
| coming later today (when that column is on) | شغّلها هلق | صفحة التشغيل · سكّتها |

### Rules that hold for every button

1. **The board never touches an ad and never spends.** Every button that would is an «اطلب…».
2. **A decision is taken on the site only**, on the decision card. Telegram stays a bell with one link (`08-result-cards.md` §5).
3. **A button that hands work to somebody makes the work item and its Workspace card.** The person who gets it is told there.
4. **No customer data and no contact detail** is on a card, in a task that a button makes, or in a request. Every text a button
   sends passes the filter the site already has (`refuseIfPrivate`, `src/core/refuse-private.ts:5`).
5. **«سكّتها» never covers danger.** A danger card cannot be silenced, and a muted task still rings when it turns to danger.
6. **A number keeps its source** all the way: on the card, in the decision card, in the task's note.
7. **A button that cannot be undone says so and asks first.** «تخطّى هالخطوة», «سكّر التشغيل» and «ألغِ التشغيل» open one question
   with what will happen and two answers: «خلّيها», or the button's own name.

## 7. What each button really does in the system

Each line was read in the code of the media buyer on the day of this study. "Today" means the door exists and the board only needs
to call it. "New" means it has to be built; §11 says in which step.

### «اطلب …»: requests for approval

| Button | In the system | Today or new |
|---|---|---|
| **اطلب تيست** (a product idea) | One request for the owner's decision through `requestApproval` (`src/server/approvals.ts:143`), with its own kind, the card's facts as its numbers, and what happens on yes and on no in plain words. Pressing twice finds the same request (`ref`, `:144-147`), and its text passes the customer-data filter before it is stored (`:148`). After «وافق» nothing is launched: a task «جهّز تيست» is made for whoever launches, and the launch itself goes through the launch wizard as a change set, created paused, with its own trial and its own approval (`test_campaign` waits for a person: `src/core/autonomy.ts:33`) | the door exists; a way to call it from a page is new (today only an agent's tool and the site's own code call it: `src/server/mcp/tools.ts:400`, `src/server/approval-gate.ts:19`, `src/server/engine.ts:155`, `src/server/product-pick.ts:29`); what follows the yes is new, as one more branch beside the existing one in `afterDecision` (`src/server/approvals.ts:277-286`) |
| **اطلب اتفاق** (an influencer's page) | The same kind of request. After «وافق» a task is made for whoever handles influencers. The system pays nobody: the agreement and the payment are a person's work, and the decision only allows them. The amount on the decision card is «—» until a price is known | as above |
| **اطلب توقيف** (a danger alert about one campaign) | The same kind of request, ringing as urgent. After «وافق» the campaign is paused by the code that already pauses by hand (`src/app/api/objects/pause/route.ts`): a change set, logged, checked after it ran, with «رجّع» (`rollback`, `src/server/changes.ts:378`) | the pause door exists and acts at once for whoever may pause (`src/server/changes.ts:201-206`). The request in front of it is new. See decision 28 |
| **اطلب تكبير** (a result about one campaign or ad set; off by default) | `proposeRaise` (`src/server/ads-actions.ts:21`): one step of the ladder on that object's own daily budget, a proposal that "never spends" (the file's first lines). It waits in «بانتظارك» with its money effect, the trial is run again at the moment of the yes (`approve`, `src/server/changes.ts:229-241`), and an account on the adviser level only records it. The step comes from the setting `scale.step_pct`, never from the board | exists. The card must name its campaign or ad set, which is one optional field on the card of plan step T3 |

Three things about these requests that the code decides, not the board:

- **Who may answer.** A request the board makes is the owner's (`approvalCapabilityOf`, `src/core/approval-rules.ts:29`), and a
  change set follows the account's level and the roles (`src/server/changes.ts:207-216` and `:229-232`).
- **How loud it rings.** A request carries a kind, and the owner already sets which kinds may wake him (`ApprovalInput`,
  `src/server/approvals.ts:32-52`). The board adds four kind words; it sets no loudness of its own.
- **The source of a number.** A number in a request is a label and a value, with no field for where it came from (line 29 of the
  same file). Until the decision card gains one, the source rides in the label («صفحات عم تعلن عنه · مكتبة الإعلانات»).

### «ابعت …» and «كلّف …»: work for somebody

| Button | In the system | Today or new |
|---|---|---|
| **ابعته للتصميم** · **ابعته للتسعير** · **كلّف بعرض سعر** · **كلّف حدا** | One task through `createTask` (`src/server/tasks.ts:128`): the title says what is asked, the note carries the card (the title, the three facts with their sources, the link to the details), and the task points back at the result (`linkType`, `linkId`). The same button on the same thing while its task is open returns that task; the site already does this for requests about a video (`src/server/video-requests.ts:181-182` and `:205-211`). A person's open task is pushed to the team's Workspace by the worker every five minutes (`worker/index.ts:226-229`), where its card is made once (`idempotencyKeyOf`, `src/core/workspace-door.ts:69`) | `createTask` and the push exist. The button, the note built from a card and the "same button, same task" rule are new |
| **ابعته لوكيل** | The same task, with the agent as the one who does it. The agent reads it with the task tools it already has (`list_tasks`, `src/server/mcp/tools.ts:521`) and can only propose | **a gap:** an agent's task is not pushed to Workspace today (`shouldPush`, `src/core/workspace-door.ts:58-62`: only a person's task goes out). Ahmad's rule for this board needs the card to exist for the task's owner, so the rule gains one case. The door's message has no field for a person (`toDoorTask`, `:84-90`), so the card says in its words who follows it. See decision 29 |
| **ابعتها للمشهد** | Until «المشهد» has its door for links (step 8 of `05-build-plan.md`): a task for whoever sorts the library, with the links. After it: the links go through that door, which refuses repeats by itself, and the card shows how many were added and how many refused. The board never writes into the scene's data | new, in two stages |

### Direct buttons

| Button | In the system | Way back | Today or new |
|---|---|---|---|
| **حطّه بقائمة التيست** | a mark on the found thing. The saved view «قائمة التيست» is the filter on that mark. It spends nothing and tells nobody | «تراجع» clears the mark | new: there is no store of product ideas today and no such list. The site's «الاختبارات» lists tests that already ran as ads (`Experiment`, `prisma/schema.prisma:832`), which is another thing. The mark sits on the "seen before" table of plan step T5 |
| **مش مناسب** | a mark on the found thing: it folds, and it comes back only when one of its facts changes | «تراجع», and later «رجّعه» on the folded card | new, with the same table |
| **شغّلها هلق** · **شغّلها كمان مرة** | one request to run the task now, for the task's own agent (`requestRun`, `src/server/handoffs.ts:448`; `POST /api/workflow/:key/run`). A second press while the first waits makes nothing new | «ألغِ التشغيل» | today |
| **أعد المحاولة من هون** | the run goes back in the queue from the step that stopped, without repeating what finished (`retryRun`, `src/server/run-actions.ts:48`) | «ألغِ التشغيل» | today |
| **تخطّى هالخطوة** | the stopped step is set aside and the run goes on from the next (`skipRunStep`, `:80`). A step that waits for a decision can be skipped only by whoever may give that decision (`:94-100`) | none: it asks first | today |
| **سكّر التشغيل** | the run ends as it is, without its remaining steps; a decision it waited for is cancelled (`closeRun`, `:133`) | none: it asks first | today |
| **ألغِ التشغيل** | a run that has not ended is stopped; the agent is told by its next answer (`cancelRun`, `:119`) | none: it asks first. The task can be run again | today |
| **تجاهل** | a missed slot is marked as seen and leaves «فيها مشكلة» (`dismissMissed`, `:153`) | none is needed: «شغّلها كمان مرة» stays under «⋯» | today |
| **سكّتها** | the bell of this task is silent for a time he picks: لساعة · لبكرا الصبح · لأسبوع. The card stays on the board. «لبكرا الصبح» ends at the owner's own waking hour, the setting that postponing a decision to «الصبح» already uses (`morningAfter`, `src/server/approvals.ts:234-238`) | «رجّع الصوت» | new: a task has a list of what it rings for (`notifyOn`, `prisma/schema.prisma:1103`) but no timed silence. One empty-by-default column, checked where a notice is written (`emit`, `src/server/events.ts:36`). See decision 30 |

The five buttons that act on a run (retry, skip, close, cancel, dismiss) go through one route, for whoever may control work
(`src/app/api/jobs/[key]/runs/[id]/[action]/route.ts:33`). The file that holds them says what matters here: "The site never runs the
steps (the agent does)… Nothing here touches Meta, spends, or approves" (`src/server/run-actions.ts:3-4`). The sixth action of that
route, «سلّمها لغيره», stays on the run's page: it needs a choice of who, and «صفحة التشغيل» opens that page.

### Links

«شوف القرار» opens the decision's own page (`/inbox/<id>`), «صفحة التشغيل» the run's page (`/tasks/<key>/runs/<id>`), and «افتح بالمشهد»
the product in «المشهد» once it has an address (decision 8 of `06-decisions-for-ahmad.md`).

## 8. Motion

Ahmad asked for motion as a main part of the look. Every movement below shows something that really changed, which is also the site's
own contract: "Every animation reflects a real state" (`src/core/motion.ts`).

| What moves | It means | How |
|---|---|---|
| A new card drops in from above, and a light passes over it once | a result arrived | position and transparency, under half a second |
| A card flies from one column to another on a small arc, and the counter of the column that received it flashes | its state changed: started, stopped, finished, asked for a decision | the card is drawn in its new place and moved back to where it was, then released; only its position is animated |
| The cards under it slide up | they took its place | the same |
| A green ring opens around a card, once | a run finished well | a ring that grows and fades |
| A card shakes sideways, once | a run stopped | five small sideways steps in under half a second |
| The gold halo and the gold dot breathe | it waits for him | transparency only, a slow cycle of about three seconds. The card itself never changes size |
| A thin line of light runs along the top of a card; the lamp of the current step glows; three dots between two lamps chase each other | the task is running now, at this step | position and transparency |
| A card opens to the full screen from its own place, and closes back into it | he opened it | the screen is revealed from the card's rectangle |
| A sheet rises from below (from the side on a wide screen); a note rises at the bottom | a question, or the answer to a press | position |
| The number in a counter rolls | a column gained or lost a card | position and transparency |

Rules:

- **Under the phone's "reduce motion" setting nothing moves**: every moving rule is inside the "no preference" condition, and the
  moves made by script are skipped too. The board is complete without motion: every state is also a word.
- **Ahmad's own switch** («البطاقات بتتحرك») turns it off for everybody, from «تخصيص السبورة».
- **Only position, transparency and light are animated**, never a layout property, and no card pulses in size. This is the rule of
  the site's existing card motion (`src/components/ui/motion/task-card-motion.css`, its first lines).
- **Nothing moves by itself to draw the eye.** The two movements that repeat (gold breathing, light on a running card) are both
  states that are true right now, and both stop when the state ends.
- The cheapest phone is still not named (question 2 of `06-decisions-for-ahmad.md`), so the motion step of the plan ends with a
  measurement on the assumed one: a mid-to-low Android phone, 4 GB of memory, a 2021 model.

## 9. The one setting, and «تخصيص السبورة»

Everything about the board's shape is one setting with one key, read through the site's setting store. A new key needs no
migration, every change is a new version, and any earlier version can be put back (`mutateSetting`, `restoreSetting`,
`src/server/settings.ts:145-171`).

| He can change | In the mock-up |
|---|---|
| Columns: shown or hidden, their names, their order | yes |
| How many cards «خلصت» shows before «عرض الكل» | آخر 3 · آخر 4 · آخر 6 · الكل |
| Motion on or off | yes; the sheet says when the phone itself asked for less motion |
| Which buttons each kind of card shows, and their order (the first two sit on the card) | yes, from the catalog of fourteen |
| Saved views: add (from the board), delete | yes |
| Comfortable or compact cards | the button beside the filter |
| Which of the three views opens first | not in the mock-up, which always opens on the board (decision 25) |
| How many days back the board looks | not in the mock-up, which shows its invented week (decision 26) |
| How long a mute may last | not in the mock-up's sheet: its three lengths are fixed there (decision 30) |
| «رجّع الأصل» | puts the default back, as one more version |

What stays in the code, on purpose: the catalog itself (what a button does is a door of the system, not a setting), the class of each
button, the buttons a run's state adds, and the meaning of red and gold. The setting only picks, orders and names.

«تخصيص السبورة» opens from the board, for the owner. In the site's map of settings it is one more row under
الإعدادات ← متقدّم ← التخصيص, beside the boards and fields of the team's tasks. The repo's rule file limits customization today to
exactly those two («لوحات وحقول مهام الفريق بس»), so that sentence has to gain one clause. It is the owner's rule file: decision 31.

## 10. How it keeps the rules of the repo

| Rule (`CLAUDE.md`, checked by `scripts/ui-rules.ts`) | In this design |
|---|---|
| Four places and the settings; no fifth place; two levels; no tab inside a tab | the board is the content of the existing tab «النتائج». Board, list and timeline are a view switch; saved views are filters |
| Kit parts only | the card, chip, pill, lamp, run steps, was-now, facts table, sheet, segmented switch, toast, switch and decision card are all in `src/components/ui`. The mock-up draws them by hand because it is one offline file; the build uses the kit and adds no raw control |
| Four text sizes, heights 40/44/48/52, colours from the tokens | the mock-up draws text at 14, 16, 20 and 24 px only (the kit's four everyday sizes, `tailwind.config.ts:18-25`) and uses the theme's colours. Everything a finger presses is 44 px or more on the phone and 40 px on the wide screen, measured in every screen (§12) |
| Red only for danger, gold only for "needs you" | red: the danger state and its edge. Gold: «بدها قرارك», an open request, the request buttons' sheet. Nothing else |
| Every number with its source, a missing one «—» | every fact carries a source tag; «سعر المورد —», «المبلغ —» |
| Every decision through the decision card | an «اطلب…» button only makes one; «شوف القرار» opens it |
| Every button that calls the server goes through `src/lib/call.ts` | all board buttons are plain calls of that kind; no new way of calling is needed |
| Plain words for the owner | no technical word is on the page; the mock-up's text was read line by line (§12) |
| No screen imports demo data | the build reads real rows or shows «—»; the invented day lives only in the mock-up file |
| Every screen has «شو هاي الصفحة · الخطوة الجاية · فرجيني» | the mock-up has all three (the «؟» button), and «فرجيني» plays the scripted day. In the build they extend the guide of «المهام» (`src/lib/guide.ts:49`) |

## 11. Build plan

Ten small steps, one pull request each, each with its own way back. The first seven need nothing else. The last three stand on two
steps of Track 2 in `05-build-plan.md`: T3 (cards on the run) and T5 (the "seen before" table). No step changes how an ad is
launched, paused or judged by the rules, and no step lets the board act on Meta by itself.

Each step waits for its decision in `06-decisions-for-ahmad.md`: B1 for 25 and 26 · B5 for 31 · B7 for 30 · B8 for 32 · B9 for 29 ·
B10 for 27 and 28. Decision 33 comes after a month of use.

| # | Step | What changes | Files | Migration | Way back |
|---|---|---|---|---|---|
| B1 | **The board, read only** | «النتائج» gains the switch and the four columns: each task once, with its latest run (name, state, the summary line, the hour, who, seven lamps). A card opens the run's page that exists today. The list stays as it is, as the second view | `src/app/(app)/tasks/results/page.tsx`; a new pure `src/core/results-board.ts` (the column of a task, the order inside a column) with tests; one read in `src/lib/tasks-view.ts`; card components from the kit; the guide's text in `src/lib/guide.ts` | no | the switch still has «قائمة», which is today's page; revert the one pull request. Nothing is stored |
| B2 | **The full screen, the history, the timeline** | a card opens to the full screen: the steps, the run's numbers as facts, «شو تغيّر عن آخر مرة» (this run's numbers against the run before), the last seven runs, the record from the audit log. The timeline view | the same page; `src/core/results-board.ts` (was → now, the record's lines); a new `src/server/results-board.ts` for the reads | no | revert |
| B3 | **Motion** | the movements of §8 as one lane of the kit, beside the existing card motion; every rule under "no preference" and under the owner's switch; measured on the assumed cheapest phone | new `src/components/ui/motion/board-motion.css` and `.ts`; the board components | no | the switch; revert |
| B4 | **Filters, search, saved views, and the setting** | the filter sheet, the search box, the view buttons with their counts, «احفظ العرض». The setting's key and its default | `src/server/settings.ts` (one key in `DEFAULT_SETTINGS`); the setting's shape in `src/core/results-board.ts`; one route for the owner to save it; the board | no (a setting row is written on first save) | put back any earlier version; «رجّع الأصل»; revert |
| B5 | **«تخصيص السبورة»** | the sheet of §9, a row for it under الإعدادات ← متقدّم ← التخصيص, and the one clause in the rule file (decision 31) | the board; `src/app/(app)/settings/advanced/customize/page.tsx`; `CLAUDE.md` | no | put back an earlier version of the setting; revert |
| B6 | **The run buttons** | أعد المحاولة من هون · تخطّى هالخطوة · سكّر التشغيل · ألغِ التشغيل · تجاهل · شغّلها هلق · شغّلها كمان مرة · صفحة التشغيل · شوف القرار, on the card and under «⋯». The three with no way back ask first | board components only: the routes exist | no | revert; the routes are untouched |
| B7 | **«سكّتها»** | the timed silence, the mute sheet, «رجّع الصوت»; a danger never silent (decision 30 says what else never is) | `prisma/schema.prisma` (one empty-by-default column on the task); `src/server/events.ts` and the eight places that call it, in four files, each already holding the task's row; `src/jobs/topic-feed.ts`; one route | **yes** (one nullable column, additive) | «رجّع الصوت» empties the column; revert leaves the column unused |
| B8 | **Things on the board, and the two marks** (needs T3 and T5) | a card shows the result card of document 08: picture, three facts with sources, جديد · تغيّر · شفناه قبل. A run with several things becomes a pile; the full screen gains «شو لقت». «حطّه بقائمة التيست» and «مش مناسب», the view «قائمة التيست» | T5's table gains the two marks; board components; one route | **yes** (two nullable columns on T5's table, additive) | «تراجع» and «رجّعه» clear a mark; revert |
| B9 | **«ابعت …» and «كلّف …»** (needs B8 for the buttons on a thing) | a work button makes one task from the card, once; the note passes the customer-data filter; the Workspace rule gains its one case (decision 29); the push waits a minute so that «تراجع» comes first. «ابعتها للمشهد» in its first stage | a new `src/server/result-actions.ts`; `src/core/workspace-door.ts` with its tests and the contract's note; one route; the two sheets | no (`Task.source` and `Task.linkType` are text and gain one word each) | «تراجع» archives the task before it goes out; a card that already went out stays in Workspace (its door cannot delete) and receives a comment; revert |
| B10 | **«اطلب …»** (needs B8) | the four request buttons: the preview of the decision card, one route that calls `requestApproval` for a signed-in person, what follows a yes for each kind, «تراجع» that withdraws an open request (decision 27), and «اطلب تكبير» calling `proposeRaise` | `src/server/result-actions.ts`; `src/server/approvals.ts` (the branches in `afterDecision`); one route; the card's optional campaign field in T3's shape | no (`Approval.kind` is text) | withdraw the request; a pause is undone by «رجّع» on its change set; revert |

After a month of use there is one more thing to decide, with no code until then: «هلق» keeps its own «لوحة الحالات». Whether two
boards stay is decision 33.

**What Ahmad sees, and when.** After B1 he opens «النتائج» and sees every task once, in four columns, on his phone. After B2 and B3 a
card opens to the full screen with its history, and the board moves. After B4 and B5 it is his: his views, his columns. After B6 and
B7 the cards have their first buttons. B8–B10 arrive when the result cards of document 08 do.

**What the plan costs the running site.** Every merge to `main` redeploys the media buyer (`.github/workflows/release.yml`), so ten
steps are ten redeploys on top of those counted in `05-build-plan.md`. Two of the ten carry a migration, both additive.

## 12. What the mock-up is, and what was checked

It is one HTML file of about 324 KB with no outside request: the fonts are embedded (the same two as the other mock-ups, licences in
`prototype/FONTS-LICENSE.txt`), the pictures are drawn shapes, and the data is an invented Thursday with seventeen invented tasks
and their week of runs. No name of a person, no contact detail, no amount of money and no real link is in it.

What works in it: the four columns and their counters; the full screen; every button of §6 with its sheet, its note and its
«تراجع» or its question; requests that move a card to «بدها قرارك» and the decision card that answers them; runs that go step by step,
stop, are retried and finish; the filter sheet, the search, the saved views with «احفظ العرض»; the list with its four orders; the
timeline with its week; «تخصيص السبورة» with the settings §9 marks as in the mock-up; the two densities; the «؟» guide; and
«يوم تجريبي», a scripted half hour (14:30 to 15:00 in about 24 seconds) in which cards arrive, move, stop, are retried and one lands
in gold.

What it is not: nothing is saved (a reload starts the Thursday again); no button reaches any system; a run starts the moment it is
asked for (in the system it first waits for its agent); the people and agents in it are roles, not names; the «خطر» card and the
decision cards are drawn like the site's but are not its components.

Checked on the final file, by script, at 390 px and at 1280 px (Chromium, with the network switched off):

- it opens with no request to anywhere and no console error or warning, through every screen and every sheet;
- no sideways overflow at either width; four columns and eleven cards when it opens (the counters say 2 · 3 · 2 · 8, and «خلصت»
  shows its last four); the four fonts loaded;
- the buttons: a mark shows «تراجع»; «تخطّى هالخطوة» and «ألغِ التشغيل» ask first, and «خلّيها» changes nothing; «تجاهل» asks nothing
  and leaves «شغّلها كمان مرة» under «⋯»; a found thing shows every button of its kind, and after «مش مناسب» only «رجّعه»; a request
  moves its card to «بدها قرارك»; a button the owner switched on in «تخصيص» appears on that kind's cards;
- the scripted day ends at 15:00 with nothing left running, and «رجّع البداية» returns to 14:30;
- with the phone asking for less motion, and with the owner's switch off, no animation runs anywhere and every button still works;
- in nineteen screens at 390 px nothing a finger presses is smaller than 44 px in either direction, and at 1280 px every control is
  40 px high or more; the only text sizes drawn anywhere are 14, 16, 20 and 24 px;
- all visible text of all seventeen cards, opened one by one (689 lines), holds no Latin word, no amount of money, no phone
  number and no link.

The two recordings are one walk through that file with a script pressing the buttons; the round dot is the script's finger and is
not part of the mock-up. A browser records in page pixels, so for the phone video the file was shown inside a 390 × 844 frame drawn
at twice its size: the page inside sees a 390 px screen, and the video is 780 × 1688 with sharp text.

Not checked: a real phone (the plan's step B3 does it), and a screen reader beyond the labels and the roles in the markup.

## 13. Decisions for Ahmad

Nine, written in his language with their options in `06-decisions-for-ahmad.md` (25–33): what «النتائج» opens on; the columns, their
names and how far back the board looks; who may press an «اطلب…» button and who may withdraw a request; whether a pause from the
board is always a request; the Workspace card for an agent's task; what a mute never silences; the one clause in the customization
rule; the buttons of each kind and who receives each; and whether two boards stay. One question is added there too: where his
standing test list is written today. No business value is decided in this document.
