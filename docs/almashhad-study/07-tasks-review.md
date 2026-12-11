# 07 — The 54 recurring tasks: what they are, and a smaller, better set

Sources: the full task file taken from the live site on 10/12/2026 (every rule, step, owner, schedule and topic of the 54 tasks, read
in full), the task map of 9/12, and the code of this repo. **Nothing live was changed: no task was edited, paused or deleted.** This
is a proposal. Every line of it is Ahmad's decision. One announced document («شو تغيّر — 1/12») did not reach this study; the live
list and the full task file are newer, and the review rests on them. It was confirmed on 10/12 that nothing further is coming.

All counts below are **as written in the tasks' schedules and steps**, not measured. The 9/12 map says most rounds had not logged a
run for three days, so real life may be lower. The shape of the problem does not depend on that.

---

## 1. How it works today (from the code)

- A task is a row in `Workflow` (`prisma/schema.prisma:1047`); each run is a `WorkflowRun` (`:1163`) with a 300-character summary, a
  6,000-character report, a few numbers and up to ten links (`src/server/workflows.ts:109-112`). A run cannot carry a picture.
- The site is the clock and the register. By default the agent wakes itself and the site only notices a missed run
  (`src/jobs/watchdog.ts`, `src/core/watch-plan.ts`).
- When a run ends well the site posts one short line in the task's Telegram topic: the task name, the summary, one link
  (`src/jobs/topic-feed.ts:201`). The Telegram adapter sends plain text only (`src/adapters/telegram.ts:47`).
- **So the long texts in the topics are written by the agents themselves**, in steps of the task or outside them. The site's results
  page is a plain list with the summary cut at 160 characters (`src/server/reports.ts:34`).

**The site already holds most of the tools a slimmer list needs. They are built, and they were not used on the content of the tasks:**

| Tool that exists | Where | What it is for here |
|---|---|---|
| An advice per task in five words (keep, merge, cancel, lighten, think) with a line of reason, sent by an agent | `src/server/jobs.ts:87-88`, `src/core/jobs.ts:14` | delivering this review to Ahmad, task by task |
| The owner's answer to all of them on one sheet, «قرّر عليهم مرة وحدة» | `src/components/work/decision-sheet.tsx`, `src/server/inbox.ts:28-31` | deciding in one sitting; a merged task keeps a pointer to its host (`mergedInto`, `prisma/schema.prisma`) |
| «الأيام»: different text and steps per weekday, and a rotation | `src/core/week.ts` | one hunting task with a different source each day |
| Rules as sentences for all tasks, for a country or for one task | `src/core/sentence-rules.ts:59-80` | one shared rule block instead of a copy inside every task |
| Which events ring, per task; failures joined into one digest an hour | `notifyOn` (`prisma/schema.prisma:1103`), `src/core/alert-digest.ts` | rings only for real alerts |

What does not exist: a result as a card, a picture on a result, a way for a task to stay silent when all is well (the site posts a
line for every good run of a task that has a topic, `src/jobs/topic-feed.ts`), and a memory of what was already found.

## 2. The numbers today

| | Count |
|---|---|
| Tasks in the list | 54 |
| Running on a schedule | 48 (24 Claude, 24 Muse). 4 are switched off, 2 are one-time tasks left open |
| Runs a week, as scheduled | **1,267** (about 181 a day) |
| … of which six polling tasks | 952 (75%): #70 and #86 at 336 each, #71 84, #72 77, #78 63, #73 56 |
| Messages a day into Telegram | **between about 75 and 270**: about 75 written as steps (48 of them from #70 alone), about 12 promised in descriptions with no step, and up to 181 short "finished" lines from the site if every run logs |
| Rings to Ahmad a day | about 36, most with no condition (#71 every two hours, #73 every three hours, nine daily Muse tasks) |
| Approvals that block a run, a day | 12, including one at 23:00 and two at 00:35 |
| Agent time | about **400 hours a week** by the tasks' own "expected minutes" (24,205 minutes); 70% of it is #70–#91 |
| Token cost | **not recorded.** A run has a cost field, filled only for runs the site itself pays for (`costUsd` on `WorkflowRun`, `prisma/schema.prisma`). Runs and minutes are the stand-in |
| Ahmad's reading time | not measurable from here. As an illustration only: 75 messages at 20 seconds each are 25 minutes a day, and the unread counts in his screenshots (46 and 233) say they are not being read |

## 3. What reading all 54 shows

1. **Fifteen running tasks name no reader and no decision.** Their result goes to a topic and the text never says who uses it or for
   what (#27, #41, #44, #46, #50, #53, #55, #56, #59, #63, #70, #74, #77, #82, #86).
2. **Eleven tasks promise a post that no step makes** (#41, #45, #47, #53, #54, #55, #56, #58, #59, #63, #69). #63, the suppliers task
   whose wall of text Ahmad showed, has two steps: read a sheet, write a short report. It contains no search step and no post step.
3. **The same job is split across several tasks:**
   - product hunting: ten tasks (#27, #36, #50, #53, #55, #56, #59, #74, #76, #77). #36's first three steps *are* #50's three batches;
   - the confirmation team: nine tasks (#47, #57, #62, #64, #66, #67, #68, #70, #78), five of them in one topic; #64 and #67 read the
     same figures, compare with the same reference and end the same way;
   - the girls' pulling: three tasks (#70 every 30 minutes, #78 hourly, #91 once);
   - pausing ads: #88 and #90 do the same action three times a day under two slightly different rule texts;
   - Facebook pages: #44 and #60 are the two halves of one flow, written as two tasks;
   - shipping and the courier groups: #42, #46 and #61;
   - summaries of what the tasks did: #49, #51, #54, #75;
   - the video bank count: #52 and #82.
4. **Watchers talk when nothing happened.** #70 posts a list every 30 minutes, day and night, with no rule for skipping. #71 and #73
   ring every time.
5. **No task has a message template, an item count or a system check for repeats**, except #27 and #72. 17 of the 19 daily Muse tasks
   carry only the same six generic rule lines. Each step repeats its own sentence three times, the same closing line ends every one of
   the 215 steps, and the same customer-data line is repeated inside 171 of them.
6. **The texts contradict themselves**: #58 runs three times a day by its schedule and every 30 minutes by its description; #52 says
   "automatic, without waiting for the owner" and has an approval in every run; #27 names its topic three ways; #72's step still asks
   for a rule its own rules cancelled.
7. **The three tasks that touch money are the ones failing.** The last run of #37, #88 and #90 is "failed". They come before any
   redesign.
8. **Seven tasks are about the agents' own tools** (#73, #83, #84, #85, #86, #87, #89), listed next to the business tasks.

## 4. Five rules for a better set

Not filters that are impossible to pass. Plain means:

1. **A task must name its reader and the decision it serves.** If nobody acts on it, it goes.
2. **One job, one task.** Sources and time slots are settings of a task, not new tasks.
3. **Research comes in batches, not daily.** Collected quietly every day, shown two or three times a week as a short list of the best,
   after the system has removed repeats.
4. **A watcher is silent when all is well.** It speaks once when something breaks, and once when it is fixed.
5. **One run, one card.** At most one message per run and topic, three facts, one link (`08-result-cards.md`). Approvals wait in
   «بانتظارك» for Ahmad's time; they do not block a run at midnight.

**Never lowered:** the safety work on ads (the night round and the pause rounds) and the daily hand-over of orders. Pausing is the
automatic safety of the whole system; it keeps its three rounds a day.

## 5. Every task: keep, merge, lower or drop

Runs a week before → after. "Host" = the task that stays and takes the others in.

### Ads

| # | Task | Before | Verdict | After | Why |
|---|---|---|---|---|---|
| 37 | جولة الليل للحملات | 7 | **Keep. Fix first** | 7 | money and safety; last run failed; its text still lists parts the owner stopped on 6/12 |
| 90 | جولة التوقيف — الصبح والعصر | 14 | **Keep as host «جولة التوقيف»**, three slots | 21 | same action as #88; one rule text instead of two that differ on Jordan and on message campaigns |
| 88 | جولة التوقيف بالليل | 7 | Merge into #90 | 0 | becomes its night slot |
| 71 | مراقبة ردود حملات الرسائل | 84 | **Lower**: every two hours in working hours; ring only past the limit | 49 | today it rings 12 times a day with no condition |
| 41 | متابعة صفحات ذكي | 7 | Merge into #51 | 0 | a few numbers with no named reader: a section of the morning brief |

### Orders, shipping and the team

| # | Task | Before | Verdict | After | Why |
|---|---|---|---|---|---|
| 38 | دورة طلبات الشام — (اسم شخص) | 7 | **Keep** | 7 | a real daily hand-over to a person |
| 61 | متابعة الشحن | 7 | **Keep as host**, two slots | 14 | takes in the two courier-group rounds |
| 42 | جولة واتساب الظهر | 7 | Merge into #61 | 0 | same groups, same subject |
| 46 | جولة واتساب المسا | 7 | Merge into #61 | 0 | same; its reading of payment emails has no reader (decision 18 in `06`) |
| 78 | شيك سحب البنات كل ساعة | 63 | **Keep as host «سحب البنات»** | 63 | already speaks only when a girl has not pulled |
| 70 | متابعة طلبات البنات | 336 | Merge into #78 | 0 | 48 lists a day with no reader; the same watch |
| 91 | تشيك قواعد السحب الصبح | once | Close | 0 | one-time; its check is #78's first step each morning |
| 68 | رسالة البنات المسائية الموحّدة | 7 | **Keep as host** | 7 | the one message the team reads |
| 57 | متابعة فريق التأكيد | 14 | Merge into #68 | 0 | sends the same numbers to the same people twice more a day (decision 14) |
| 67 | مراقبة فريق الردود | 3.5 | **Keep as host «جودة الردود»**, twice a week | 2 | one sample-based quality card |
| 64 | فحص ردود البنات | 7 | Merge into #67 | 0 | same read, same comparison, same ending |
| 66 | قياس جروب صحة بلس | 7 | Merge into #67 | 0 | one more measure of the same team |
| 47 | أرقام فريق التأكيد — شيك عيّنة | 3.5 | Merge into #67 | 0 | says itself that it is incomplete |
| 62 | تدريب البنات — فيديو يومي | 7 | **Lower** to twice a week | 2 | no step makes or sends the video today (decision 15) |
| 43 | حلقة شرح الـOMS | 7 | **Lower** to weekly | 1 | an hour and an approval every day; recording is not in its steps (decision 15) |
| 39 | تعبئة قوائم الاسترجاع | off | Stays off | 0 | switched off by the owner |
| 79 | يوم مرتجعات (اسم شخص) | 1 | **Drop** | 0 | its own description starts with «موقّف» |

### Summaries

| # | Task | Before | Verdict | After | Why |
|---|---|---|---|---|---|
| 51 | الموجز الصباحي | 7 | **Keep as host** | 7 | one morning card: last night, yesterday's numbers, low stock, the pages, what waits for Ahmad |
| 54 | ملخص الليل | 7 | Merge into #51 | 0 | reads the same run records two hours later |
| 49 | تقرير آخر اليوم الموحّد | 7 | **Keep as host** | 7 | one evening card |
| 75 | تقرير أداء الفريق لـ(اسم شخص) | 7 | Merge into #49 | 0 | the same report to a second reader: a setting, not a task |

### Content (moves into «المشهد» as it is built)

| # | Task | Before | Verdict | After | Why |
|---|---|---|---|---|---|
| 72 | روابط فيديوهات التيست | 77 | **Lower**: three slots a day, one card a day | 21 | eleven posts a day become one; repeats refused by the system, not by the agent |
| 48 | جمع الفيديوهات للبنك | 7 | **Keep** | 7 | until the scene's own intake replaces it (plan step 9) |
| 52 | بطاقة إنتاج (اسم شخص) | 7 | **Keep as host** | 7 | one production card a day |
| 82 | بنك المقاطع — ملخص يومي | 7 | Merge into #52 | 0 | the same bank count posted a second time |
| 60 | محتوى صفحات فيسبوك | 7 | **Keep as host** | 7 | one flow, one task (daily or less: decision 16) |
| 44 | نشر فيسبوك المسائي | 7 | Merge into #60 | 0 | the approving half of the same flow |

### Research and market

| # | Task | Before | Verdict | After | Why |
|---|---|---|---|---|---|
| 36 | صيد أفكار المنتجات + تصميم المنتج | 7 | **Keep as host «صيد المنتجات»** | 9 | one pipeline: a different source each day, quiet; two short lists a week; the Friday harvest |
| 50 | صيد أفكار المنتجات (ميوز) | 19 | Merge into #36 | 0 | it is #36's first three steps |
| 27 | صيد تيمو | 7 | Merge into #36 | 0 | one source, once a week; 105 products a week with no named reader |
| 53 | بحث المنتجات — مكتبة إعلانات ميتا | 7 | Merge into #36 | 0 | a source |
| 55 | ترندات انستا | 7 | Merge into #36 | 0 | a source |
| 56 | TikTok Top Ads | 7 | Merge into #36 | 0 | a source |
| 59 | صيد الصين — ميتا | 7 | Merge into #36 | 0 | a source; same library as #53 |
| 77 | صيد الصين الليلي — ريلز | 7 | Merge into #36 | 0 | a source; 210 expected minutes every night |
| 74 | تسعير منتجات الصين | 7 | Merge into #36 | 0 | price only what reaches the short list |
| 76 | تعليق الحصاد الأسبوعي | 1 | Merge into #36 | 0 | it is the Friday step |
| 65 | نشرة السوق | 7 | **Keep as host «رادار السوق»**, twice a week | 2 | prices and competitors move in days, not hours; shows what changed |
| 45 | رادار منافسين فيسبوك | 7 | Merge into #65 | 0 | the competitor half of the same subject |
| 63 | الموردين والمصانع | 7 | **Lower** to weekly | 1 | nobody chooses a supplier daily; cards instead of a wall |
| 69 | تقرير المؤثرين | 7 | **Keep as host «المؤثرين»** | 7 | one contact window a day, a report card twice a week |
| 58 | تواصل مشهورات فارا | 21 | Merge into #69 | 0 | contact and report are one job (decision 17) |

*Update 10/12:* the talk with well-known pages is now a kind of card on the results board, one card per page with the record of
every contact (`09-results-board.md` §13). The verdict for #58 and #69 above is unchanged. Decision 17 gained a third option for
after that view is built, when the view itself is the report.

### Upkeep of the agents' own tools (out of Ahmad's list; silent unless broken)

| # | Task | Before | Verdict | After | Why |
|---|---|---|---|---|---|
| 83 | فحص الميديا باير اليومي | 7 | **Keep** | 7 | keeps the task list itself healthy |
| 86 | شيك جلسات Claude Code كل نص ساعة | 336 | **Lower** to every two hours | 84 | it also merges and deploys with no approval step (decision 19) |
| 73 | نبض جلسة Google | 56 | **Drop as a task** | 0 | becomes the first step of every Muse task; rings only if the session is down |
| 84, 85, 87 | one-time checks | off | Close | 0 | done |
| 89 | رنّة تجربة لأحمد | once | Close | 0 | a trial |

## 6. The result

| | Today | Proposed |
|---|---|---|
| Tasks running | 48 | **22** |
| Runs a week | 1,267 | **339** (−73%) |
| Messages a day in Telegram | about 75 to 270 | **about 12 to 20**: ten fixed cards, a card or two from the weekly work, and alerts only when something breaks |
| Rings to Ahmad a day | about 36 | only real alerts |
| Approvals that block a run, a day | 12 | 1 to 2, and they wait for him instead of stopping a run |
| Topics filled daily by research | 8 | 1 short list, twice a week |
| Agent time a week, by the tasks' own expected minutes | about 400 hours | about 150 hours at the same minutes per run. A host that took others in will run longer, so the real figure is higher; it is still less than half |

The 22: night round · pause round · message-campaign watch · the Damascus orders round · shipping · girls' pulling · evening team message ·
replies quality · team training · OMS lesson · morning brief · end-of-day report · reference links · collecting videos for the bank ·
production card · Facebook pages · product hunting · market radar · suppliers · influencers · daily site check · sessions check.

## 7. Where tasks and results should live

**Short answer: the task clock stays in the media buyer; results become cards stored once on the run; Telegram becomes the bell, not
the archive; and anything that is *content* is written into «المشهد» and only linked from its card.**

Why this is the consistent answer:

- **One source of truth per kind of data** is the rule of `02-options.md`. Content → «المشهد». Ads, rules, the task clock and its
  results → the media buyer. Orders → the OMS. So the links Muse collects, the competitor ads found by the radar and the trending
  videos found by the hunt are *reference videos*: they go into the scene's link library through its no-duplicate door, and the task's
  card says only "37 links added, 4 refused as repeats" with one link.
- **Not inside «المشهد».** The scene is the brain of video content. Shipping, the girls' pulling and the night round are not content.
  Putting them there would rebuild in a new place the crowding this study is trying to end.
- **Not a new system for tasks.** There are already four places (the media buyer, Workspace, Command, Telegram). A fifth is the wrong
  direction. The clock works, the agents know it, and moving it would risk the running workflows for no gain today.
- **Not Telegram alone.** Telegram cannot refuse a repeat, cannot be filtered by "what needs me", and its unread counts show nobody
  reads it all. It stays as the place where a short card arrives and one tap opens the detail.
- **Research items need a home too.** Product ideas, suppliers and competitors live today in the failing «عام» workbook. In the
  proposal each is a card with a stable key (`08-result-cards.md` §4): finding the same supplier again updates its card and its
  "seen 3 times" count instead of producing a new message. That is the no-duplicate rule for research, enforced by the system.

A later question, deliberately left open (decision 24): whether the whole "office of tasks" should one day leave the media buyer so
that it is only the ad buyer. It is the main reason that site has 19 kinds of work item. It should not be decided before the scene and
the cards are running.

## 8. What this needs from the build

Steps T1–T7 of `05-build-plan.md`, then the merges in order:

- **T1 and T2 need no code.** T1 sends this review to the site as an advice on each task, and Ahmad answers all of them on the one
  sheet. T2 tries the card as a text template on three tasks.
- **T3–T7 are five small changes to the media buyer:** cards on the run and on the results page; the site sends the card and lets a
  watcher stay silent; "seen before"; a picture and a button in Telegram; a task names its reader and its decision.
- **The merges are changes Ahmad approves on the site**, family by family: the three failing money tasks first, the watchers second
  (about 680 of the 1,267 weekly runs), then summaries, research, team, shipping and pages. A merged task is switched off, never
  deleted, and its host runs beside it for a week first.

## 9. Appendix: every task as it is written today

What each task produces, who its own text says reads the result and for which decision, and what it costs in agent minutes a week
(runs × its own "expected minutes"). "Not stated" means the task's text does not say. The overlaps are grouped in §3.

| # | Task | Produces | Reader and decision, as the task says | Min/week |
|---|---|---|---|---|
| 27 | صيد تيمو | 15 products a day into a sheet and a topic | not stated; the owner approves the post | 280 |
| 36 | صيد أفكار المنتجات + تصميم المنتج | the day's ideas from three batches and from X; one product picked and designed | the owner: whether to test the product | 630 |
| 37 | جولة الليل للحملات | budget changes in Ads Manager, rows in the scaling log, a report | the owner approves what is outside the rules, and the report | 420 |
| 38 | دورة طلبات الشام | one list a day of ready orders, to a named person | that person and the team: preparing the batch | 350 |
| 39 | تعبئة قوائم الاسترجاع | switched off | the confirmation team; the owner must write «نفّذ» first | — |
| 41 | متابعة صفحات ذكي | a few numbers per page against yesterday | not stated | 210 |
| 42 | جولة واتساب الظهر | a comment on a Workspace card; a private reminder | the shipping task reads the comment; one person answers open reports | 210 |
| 43 | حلقة شرح الـOMS | one short screen lesson a day | the team; no decision | 420 |
| 44 | نشر فيسبوك المسائي | two public posts | not stated; Claude approves, the owner is only told | 210 |
| 45 | رادار منافسين فيسبوك | per competitor: page, ads running, oldest start, offer and price, the hook in a sentence | the owner, only when a price change is suggested | 140 |
| 46 | جولة واتساب المسا | a comment on a Workspace card (its content is not stated); reads payment emails | not stated | 210 |
| 47 | أرقام فريق التأكيد — شيك عيّنة | a manager's comment in three parts and three tips | the team and the owner; no decision | 105 |
| 48 | جمع الفيديوهات للبنك | named files, rows in the bank log, the bank counter, policy notes | the owner for policy notes; feeds the test rule | 315 |
| 49 | تقرير آخر اليوم الموحّد | one report: Claude's tasks and each employee's performance | the team and a second named reader; the owner approves | 280 |
| 50 | صيد أفكار المنتجات (ميوز) | numbered ideas appended to a sheet, in three batches | not stated here (#36 picks from them) | 380 |
| 51 | الموجز الصباحي | a short report and a ring | the owner; no decision stated | 140 |
| 52 | بطاقة إنتاج (اسم شخص) | the bank count per product against the target, posted after approval | the editor and the team: what to produce first | 140 |
| 53 | بحث المنتجات — مكتبة إعلانات ميتا | rows: a candidate and its link | not stated | 140 |
| 54 | ملخص الليل | a short report and a ring | the owner; no decision stated | 140 |
| 55 | ترندات انستا | rows: a trend and its link | not stated | 140 |
| 56 | TikTok Top Ads | rows: an ad, its link, an idea | not stated | 140 |
| 57 | متابعة فريق التأكيد | a message to the team, twice a day | the team; no decision stated | 280 |
| 58 | تواصل مشهورات فارا | a message, a two-line summary and a ring, three times a day | the owner approves any money agreement | 420 |
| 59 | صيد الصين — ميتا | rows: a candidate and its link | not stated | 140 |
| 60 | محتوى صفحات فيسبوك | two public posts and a ring | Claude approves the preview; the readers of the posts are not stated | 140 |
| 61 | متابعة الشحن | a short report, a ring and a WhatsApp draft | the owner, who sends the draft himself | 140 |
| 62 | تدريب البنات — فيديو يومي | by its description a video a day; by its steps a hand-over, a summary and a ring | the team; no decision | 140 |
| 63 | الموردين والمصانع | a short report (no search step and no post step) | not stated | 140 |
| 64 | فحص ردود البنات | a short report and a ring | the owner; no decision stated | 140 |
| 65 | نشرة السوق | one bulletin after approval: prices, competitors, news | the owner approves; who reads the topic is not stated | 140 |
| 66 | قياس جروب صحة بلس | a row in a sheet and a comparison with yesterday | the owner; no decision stated | 140 |
| 67 | مراقبة فريق الردود | a short report and a ring | the owner; no decision stated | 70 |
| 68 | رسالة البنات المسائية الموحّدة | one message to the team after approval | the team | 140 |
| 69 | تقرير المؤثرين | a short report and a ring: who answered, prices, agreements | the owner | 140 |
| 70 | متابعة طلبات البنات | a list in a topic every 30 minutes | not stated | 3,360 |
| 71 | مراقبة ردود حملات الرسائل | a ring with one sentence every two hours | the owner; what he should do is not stated | 1,260 |
| 72 | روابط فيديوهات التيست | up to 100 links a day into a sheet and a topic | two named people; what they do with the links is not stated | 1,540 |
| 73 | نبض جلسة Google | a ring every three hours | the owner; what he should do is not stated | 280 |
| 74 | تسعير منتجات الصين | two prices written on each new row | not stated | 210 |
| 75 | تقرير أداء الفريق لـ(اسم شخص) | the team report as a direct message | one named person; no decision stated | 210 |
| 76 | تعليق الحصاد الأسبوعي | the ten strongest ideas of the week, each with a verdict | the owner: which to test | 30 |
| 77 | صيد الصين الليلي — ريلز | rows in a sheet and a round report | not stated (#74 prices the rows) | 1,470 |
| 78 | شيك سحب البنات كل ساعة | a message only when a girl has not pulled | a named person and the girls | 1,890 |
| 79 | يوم مرتجعات (اسم شخص) | one private line | the owner; described as stopped | 30 |
| 82 | بنك المقاطع — ملخص يومي | one message: bank count per product out of the target, and the change from yesterday | not stated | 105 |
| 83 | فحص الميديا باير اليومي | repairs to the task list itself and a report | the owner | 140 |
| 84 | شيك محرر القواعد P1 | one-time, switched off | — | — |
| 85 | شيك خطة دمج المحادثات | one-time, switched off | — | — |
| 86 | شيك جلسات Claude Code | answers inside sessions, merged changes, deployments | not stated | 5,040 |
| 87 | نقل الشيتات القديمة | one-time, finished | — | — |
| 88 | جولة التوقيف بالليل | pauses and replacement ad sets, rows in the log, a private report | the owner reads the report; no approval comes before the action | 630 |
| 89 | رنّة تجربة لأحمد | a one-time trial | — | — |
| 90 | جولة التوقيف — الصبح والعصر | up to eight pauses a round with replacements, rows in the log | the owner is told about winning tests | 840 |
| 91 | تشيك قواعد السحب الصبح | one-time: three checks and one line on a problem | the owner | — |

Six tasks take 60% of the agent minutes: #86 (5,040), #70 (3,360), #78 (1,890), #72 (1,540), #77 (1,470) and #71 (1,260).
