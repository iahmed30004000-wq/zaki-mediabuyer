# 05 — Build plan: small steps, one pull request each

This plan builds option C of `02-options.md` the thin-slice way, and adds the tasks work of `07-tasks-review.md` as a second, shorter
track. Nothing here was started: this study changed no code and no live setting.

## How to read it

- **One step = one small pull request** with its own check. A step is done only when its "done when" line is true and was shown.
- **Scene steps (1–35)** live in the new «المشهد» repo. **29 of the 35 change no code in the media buyer.** The six that do are
  marked **MB** and each has a way back.
- **Task steps (T1–T7)** live in the media buyer, because the task clock stays there. The first two need no code.
- **No step changes how an ad is launched, paused or judged by the rules.** The media buyer keeps naming, launching and pausing ads
  exactly as today through the whole plan. The scene only reads numbers.
- **Nothing is deleted before the last step**, and only after a full export and a month of running on the new path.
- Business values (bank size, batch size, judging days, limits) are settings that wait for `06-decisions-for-ahmad.md`. A step that
  needs one names it. Until Ahmad answers, the setting holds today's value from the code, clearly marked as "not decided yet".
- Weeks are estimates for steps done one after another, not promises.

**Added 11/12 (the production machine).** Two orders of Ahmad's since this plan was written change what it describes.
`10-production-machine.md` is where the change is designed, with a plan of its own in small steps, M0 to M26 (§19 there).

- **«المشهد» is no longer a viewer:** it gives actions (§11 there). It still launches, pauses and spends nothing. A test is a
  request in «بانتظارك» that the media buyer carries out through its own change set, so the bullet above about ads stays true.
- **The bank lives in the scene and the file stays on Drive** (§13 there). Part E below is that same move, and four steps of
  the machine's plan give it its detail: M23 (the state of a video computed from Meta's ads, with the «مظلوم» mark), M24 (the
  media buyer stops keeping a working copy of the file), M25 (the door "ready videos for this product in this market", which
  is "Bank v1" of step 29 with the hold and the second chance) and M26 (the stronger tie between an ad and its video, after
  the Meta field is confirmed in the documentation).

Where the two plans name the same step, the later document is the one to build from.

## What Ahmad sees, and when

| When | What he can open |
|---|---|
| First days (steps 1–2) | the brain on its own address, on his phone, with invented data and sound |
| Week 2 (step 6) | the same brain filled with his real links and bank counts; repeats listed for him |
| End of week 2 (steps 8 and 11) | Muse's new links appear as sparks; a repeated link is refused by the system |
| Weeks 3–5 | one lobe after another lights up with real items: clips, hooks, endings, selling points, celebrities |
| Weeks 5–8 | combinations, numbers on every item, "not yet" under the minimum sample, gold winners and their children |
| Weeks 8–10 | the media buyer's videos board is replaced by one link to the scene |
| Tasks track, first days (T1–T2) | all 54 verdicts on one sheet on the site; three real result cards in Telegram |

---

## Track 1 — «المشهد»

### Part A · See it (first days)

| # | Step | Done when | Touches | Migration | Affects |
|---|---|---|---|---|---|
| 1 | **The prototype on its own address.** A new repo holding the one page, served as a static site, labelled «نموذج · بيانات تجريبية» | Ahmad opens it on his phone, turns the brain, enters down to a neuron, and sound starts with one tap | new repo, one new static site | no | nothing existing. Needs decision 8 (the address) |
| 2 | **Real-phone check and the pause switch.** Measure on the cheapest phone the team uses (until Ahmad names it: a mid-to-low Android phone, 4 GB of memory, from 2021); add the visible pause for self-turning; move the invented data out of the page into one data file with a written shape | frame rate at each level and during a level change is written in the repo for that phone and meets the budget of `04-scene-design.md` §7; if it does not, the point budget is lowered and the page is shown again | scene repo | no | nothing existing |

### Part B · Foundation and the first lock (weeks 1–2)

| # | Step | Done when | Touches | Migration | Affects |
|---|---|---|---|---|---|
| 3 | **Skeleton.** App, its own database, sign-in for Ahmad, health page, nightly backup | Ahmad signs in on the address; one restore from a backup was done and written down | scene repo; one new database and one new container on the server | scene's first (no existing database touched) | server capacity only |
| 4 | **Settings, system tokens, event log.** Every adjustable value is a row Ahmad changes on a settings screen; one token per agent with narrow permissions; every write is an event | a token without the permission is refused (test); changing a setting changes behaviour with no deploy (test); a CI check finds no business number in code | scene | scene only | the ecosystem rule "system tokens with scopes" |
| 5 | **Lock 1: links.** Products (code, name, exact-product or fit-able), outside accounts, the link reducer, own pages, blocked sources | a table of test addresses in every shape reduces to the right id in every case; one video added in five shapes gives one row and four refusals that name the original; a link from an own page is refused | scene | scene only | needs decision 7 (list of own pages) |
| 6 | **One import of the Sheets**, from exported files. Claude exports them from Ahmad's Drive when this step starts, not before (answer of 10/12). The Sheet itself is only read. The display reads the database from here on | rows in = rows stored + rows listed as refused, to the last row; Ahmad sees his real links and bank counts in the brain | scene; one export, made by Claude from Ahmad's Drive | scene only | the content tabs of the Sheets (they become archive at step 8) |
| 7 | **Two stills for every link.** A worker fetches two preview frames; a link cannot become "ready" without them; where no preview can be fetched the link waits in a visible list and Muse attaches two screenshots | every stored link shows two stills or sits in the waiting list; a test proves the database refuses "ready" with fewer than two | scene worker, small-picture storage | scene only | — |
| 8 | **The agents' door, first three tools:** read the map, find, add a link. Muse's reference-links task writes links here, not to the Sheet | a real run of Muse adds links through the door; a repeat is refused with the original and its two stills; the Sheet tab gets no new row and is renamed archive, read-only | scene; the steps text of one task on the site (Ahmad approves; no code) | no | task «روابط فيديوهات التيست»; the Sheet stops being an input |
| 9 | **Lock 2: files.** The worker reads the folders finished and reference videos already land in (read only, moves nothing), computes the file hash, cuts two stills, keeps the Drive file id | the same file under two names: the second is refused and names the first; 100 files in = 100 rows or refusals | scene worker; a read-only Drive permission for the scene's own service account | scene only | nothing in the media buyer: its own intake (`src/jobs/creative-intake.ts`) keeps running untouched |
| 10 | **Lock 3: the same pictures under another name.** Frame fingerprints, mirrored check, strict and loose limits as settings, the "maybe the same" pile with two pairs of stills side by side | on a test set of invented clips with known copies (re-encoded, resized, watermarked, mirrored, cropped) the catch rate and the false-alarm rate are written down, and Ahmad chose the two limits from that table | scene worker | scene only | needs decision 5 |
| 11 | **Live sparks.** The event log feeds the display | adding a link through the door shows a spark on Ahmad's phone within seconds, with no reload; a refusal shows the red flash | scene | no | — |

### Part C · The libraries (weeks 3–5). Each step lights up one lobe

| # | Step | Done when | Touches | Migration | Affects |
|---|---|---|---|---|---|
| 12 | **Clips.** A cut of a video with its kind, scene tag and origin (internet or generated). The product's kind decides "must be this exact product" or "may be fitted" | the same cut cannot be stored twice (test); a clip for an exact-product item with no product is refused; two lobes show real clips | scene | scene only | — |
| 13 | **Hooks.** General, per product, generated; a line, a clip or both. Hermes' tool "add a hook line" (the first seconds of a reference video, transcribed, become a candidate line) | the same line twice in one scope is refused; Ahmad says "hook 214" and everyone finds the same item | scene | scene only | — |
| 14 | **Endings and calls to buy** | same checks as hooks; the lobe shows real items | scene | scene only | — |
| 15 | **Selling points and buying reasons per product** | a product's card lists its points; the same point twice for a product is refused | scene | scene only | — |
| 16 | **Celebrities.** Public account names, state, which product, what their videos brought (from step 23 on); Ahmad's own notes and prices are his alone | an agent's token cannot read the notes field (test) | scene | scene only | rule: no personal detail to any model |
| 17 | **"No Indian content", as far as a machine can:** blocked sources, a language tag from caption or transcription, and a person's flag. A flagged item cannot be used | a test set is refused as configured | scene | scene only | needs decision 6 |
| 18 | **Find, filter, export.** Search by code, filter by product and state, the list view complete, any library downloadable as a table, the page installable on the phone's home screen | Ahmad downloads one product's bank as a table and opens the scene from his home screen | scene | no | closes the question "what if someone wants a Sheet": it is an output |

### Part D · Combinations, numbers, winners (weeks 5–8)

| # | Step | Done when | Touches | Migration | Affects |
|---|---|---|---|---|---|
| 19 | **Combinations and the bank plan.** The recipe key is unique per product; the planner spreads every piece evenly up to the bank size | planning the same recipe twice is impossible (database test); in a planned bank every hook is used the same number of times, give or take one | scene | scene only | needs decision 2 (bank size) |
| 20 | **Work and claims.** Work items, the lease, retry keys, row versions; tools: take work, renew, hand back, finish | 20 takers at once on 100 items: every item is taken exactly once (test); a taker that disappears frees its item when the lease ends | scene | scene only | how Gemini, Hermes, Muse and Claude share work |
| 21 | **Finished videos.** The editors' file for a claimed combination comes back, passes the three locks and gets a code that can be read aloud | a finished file for a combination nobody claimed is refused; a finished file equal to an existing one is refused | scene | scene only | the final-videos folder in Drive (files stay there) |
| 22 | **MB 1 of 6 · the door "Creative performance v1".** A read-only door next to the one the studio already uses (`src/app/api/vidpattern/ad-performance/route.ts`, rows built in `src/core/studio-contract.ts`): per ad and day the ids, ad name and creative code, country, spend, results, pixel cost, real cost by the owner's factor, confirmed, delivered, three-second views; per product the break-even and the judging settings | contract file and tests; its numbers equal the media buyer's own page for the same ads and days; the answer is checked before it leaves, as the Command door does (`assertSafe`, `src/core/command-snapshot.ts`) | media buyer: one route, one pure builder, one contract document, tests | **no** (reads `InsightDaily`, `AttributedOrder`, `TruthDaily`, `ProductEconomics`) | rules «الكود بيحسب كل رقم» and «ولا بيانات زبائن»: both kept (computed there, totals only). One ordinary redeploy; no round changes |
| 23 | **The sync.** The scene pulls the door, stores a snapshot per ad and day, and ties an ad to its combination by the creative code in the ad's name. An ad it cannot tie is listed, never guessed | for a test week every number on a combination's card equals the media buyer's number for that ad and day (automatic comparison); a missing number shows «—» | scene | scene only | — |
| 24 | **Judging a batch.** A verdict after the judging days **and** the minimum sample; under the sample the verdict is "not yet", in grey | a table of fixed examples gives the expected verdicts (test) | scene | scene only | needs decisions 3 and 4 (decision 1 is settled: real cost = pixel cost × 1.16) |
| 25 | **Learning per piece.** Results roll up from combinations to each hook, clip and ending; a small sample is pulled toward the average | a hook with 4 of 10 never outranks one with 300 of 1,000 (test); every piece's card shows its numbers with their source | scene | no | — |
| 26 | **Promotion.** A winner is adopted; the planner creates its children (the same recipe with one piece changed); a tired piece stops being planned | adopting a winner creates the children as planned rows, and Ahmad sees the gold thread from parent to child | scene | scene only | the "new hooks" idea of the media buyer becomes automatic here |
| 27 | **The winners view** and a weekly card "what won, and what it was made of" (the card of `08-result-cards.md`) | the card arrives once a week and its one link opens the winner in the scene | scene | no | — |
| 28 | **The scene's door for Zaki Command** (counts only) | Command shows the scene's counts | scene; one configuration change in `zaki-command` | no | Command's list of doors |

### Part E · The media buyer gets lighter (weeks 8–10)

Each step has a switch back. The order matters: read first, then stop writing, then remove.

| # | Step | Done when | Touches | Migration | Affects |
|---|---|---|---|---|---|
| 29 | **The door "Bank v1"** in the scene: per product the bank count, the ready count and the ready final videos with code and file reference | contract file and tests | scene | no | — |
| 30 | **MB 2 of 6 · read Bank v1 behind a switch.** With the switch on, the bank count on the media buyer's pages and in its Command snapshot comes from the scene. If the scene does not answer, the old count is shown with a note | the two counts were equal for a week on a comparison line; then Ahmad turns the switch on | media buyer: `src/core/video-board.ts`, `src/core/command-snapshot.ts` | no | `BANK_TARGET` (`src/core/video-board.ts:16`) stops being a constant: the size is the scene's setting |
| 31 | **MB 3 of 6 · `push_videos` stops writing.** The tool answers with the scene's address; `VideoBankItem` is frozen, kept and readable | no new bank row for a week while the scene's bank grows; switch back tested once | media buyer: `src/server/push.ts`, the tool's text | no | the agents' task texts that push videos (Ahmad approves the wording) |
| 32 | **MB 4 of 6 · "new hooks" requests become work in the scene.** The tiredness job calls the scene's door instead of writing `CreativeRequest` (`src/jobs/fatigue.ts:49-52`); the button on a video opens the scene. Hermes reads both doors for one week | a tired winner produces one work item in the scene and none in the old tables; Hermes finished one item through the new door | media buyer: `src/jobs/fatigue.ts`, `src/server/video-requests.ts` | no | the two "new hooks" queues that never met become one |
| 33 | **MB 5 of 6 · the videos board becomes one link** to the scene | the board's address opens the scene on the same product; every number that was on the board is on the scene's card | media buyer: `src/components/videos/board-view.tsx`, `src/lib/videos-board.ts`, `next.config.mjs` | no | one page fewer; the UI rules are unchanged |
| 34 | **MB 6 of 6 · remove the frozen tables** `VideoBankItem`, `VideoRequest`, `CreativeRequest`, and the four agent tools that served them | a full export is stored; a month has passed on the new path; the tests are green | media buyer: schema, `src/server/mcp/tools.ts` | **yes** (three tables dropped) | 19 "work to do" tables become 16; 30 agent tools become 26 |
| 35 | **Close-out.** The Sheets' content tabs are confirmed archived; the documents of both systems say where content lives; a note in the media buyer's decisions log | Ahmad can answer "where is a video?" with one word | both repos, documents only | no | `docs/DECISIONS.md` of the media buyer |

**Left out of this plan on purpose:** who issues the creative code that names an ad. Today the media buyer's own register does
(`CreativeAsset`, `src/core/naming.ts`), and launching depends on it. The plan leaves it exactly as it is and the scene stores that
code beside its own. Moving it is a later decision, after the scene has run for a month.

---

## Track 2 — the tasks and their results

The site already has most of the tools this needs. They were built and not used on the content of the tasks:

- an advice per task in five words (خلّيها · ادمجها · ألغيها · خفّفها · فكّر فيها) with a line of reason, sent by an agent
  (`src/server/jobs.ts:87-88`), shown in «بانتظارك» (`src/server/inbox.ts:28-31`);
- one sheet to answer all of them at once, «كل المهام ← قرّر عليهم مرة وحدة» (`src/components/work/decision-sheet.tsx`);
- «الأيام»: a task may do something different on each weekday (`src/core/week.ts`), which is exactly "one hunting task, a different
  source each day";
- rules as sentences that apply to all tasks, to a country or to one task (`src/core/sentence-rules.ts:59-80`), which is exactly "one
  shared rule block instead of a copy in every task";
- which events ring, per task (`notifyOn`, `prisma/schema.prisma:1103`), and an hourly digest of failures (`src/core/alert-digest.ts`).

| # | Step | Done when | Touches | Migration | Affects |
|---|---|---|---|---|---|
| T1 | **Ahmad decides on the list with what exists.** The verdict of `07-tasks-review.md` for each task is sent as its advice with one line of reason | Ahmad sees every task with a word and a reason on one sheet and answers it in one sitting. Nothing changes before he presses send. (The red number of «بانتظارك» rises by the count of advices until he does.) | data only, through the existing door, after Ahmad says go | no | nothing until he decides |
| T2 | **Three pilot cards, as text.** Suppliers, market radar and product hunting get the card template of `08-result-cards.md` in their own rules, and their new rhythm | three real cards arrived in Telegram, each at most six lines and one link, and Ahmad said what to change | the text of three tasks (Ahmad approves on the site) | no | three topics |
| T3 | **Cards on the run.** `log_run` accepts up to ten cards per run (kind, key, title, state, up to three facts with their source, a picture link, a details link); the results page shows cards instead of the 160-character list (`src/server/reports.ts:34`) | a run with three cards shows three cards on the phone; a card carrying a phone number is refused by the filter the site already applies to run text (`refuseIfPrivate`); old runs look as before | media buyer: `src/server/workflows.ts`, `src/lib/tasks-view.ts`, results components | **yes** (one nullable column, additive) | the `log_run` tool grows, nothing is removed; UI rules stay at zero |
| T4 | **The site sends the card, and watchers go quiet.** The Telegram line of a run is built from its cards: one message per run, at most five cards and "and N more", one link (today: the task name, «خلصت» and the summary, `src/jobs/topic-feed.ts:201`). A task can be set to "speak only when there is something": a good run with no card posts nothing | a watcher's quiet run posts nothing; a broken one posts once, and once more when it recovers; a research run posts one message | media buyer: `src/jobs/topic-feed.ts`, the task sheet | **yes** (one switch on the task) | Telegram volume; the hourly digest is unchanged |
| T5 | **"Seen before".** A found thing (supplier, competitor, product idea, influencer) has a kind and a key. Finding it again updates its one row (first seen, last seen, times seen, what changed), and its card says «شفناه قبل» or «تغيّر» instead of arriving as new | the same supplier logged in two runs is one item with count 2, and no second "new" card | media buyer: one new table, the card renderer | **yes** (one table) | the «عام» workbook stops being the memory of research; adds one table to the media buyer |
| T6 | **Picture and button.** The Telegram adapter learns to send one picture with a caption and one link button (`src/adapters/telegram.ts:47` sends plain text only). Both methods are checked against Telegram's Bot API documentation before a line is written (the repo's rule: no guessing) | a product-idea card arrives with its picture and one button | media buyer: `src/adapters/telegram.ts`, `src/jobs/topic-feed.ts` | no | — |
| T7 | **A task says who reads it.** Two short fields on the task sheet, «مين بيقرا النتيجة» and «لأي قرار», shown as «ناقص» when empty by the guard that already exists (`src/core/task-gaps.ts`) | every running task names its reader and its decision, or shows «ناقص» | media buyer: the task sheet | **yes** (two text columns) | rule 1 of `07-tasks-review.md` §4 becomes visible on the site |

**The results board (added 10/12).** Ahmad asked for more than a page of cards: a board, history, filters, saved views, buttons and
motion. `09-results-board.md` is that design, inside «المهام ← النتائج», with its own plan of small steps, B1–B18
(§11 there; thirteen on 10/12, and five added on 11/12: B14–B16 the hunting funnel, B17 the problems board, B18 the short face). B1–B7 need none of the steps above. B8–B10 stand on T3 and T5. B11–B13 are the view «المشاهير», which stands on
B8: the same day Ahmad moved the talk with well-known pages out of «المشهد» and onto the board, so "celebrities" in the table of
"What Ahmad sees" above is no longer a lobe of the scene. T3 still shows a run's cards in the list, which becomes the board's
second view, and B8 brings them onto the board; it gains one rule from the board, that the cards of a run that has ended are
not rewritten (`08-result-cards.md` §8). Nothing of it is built before Ahmad decides (decisions 25–38
in `06-decisions-for-ahmad.md`).

### Merging the tasks (no code; each line is a change Ahmad approves on the site)

Order: the money first, the noise second, then the rest. For every merge the old tasks are **switched off, never deleted**, and the
host runs beside them for one week first.

1. **Fix the three failing money tasks** (#37, #88, #90): find why the last runs failed, then join #88 and #90 under one rule text.
   The three pause rounds a day stay.
2. **Quiet the watchers** (#70 and #91 into #78; #71; #73; #86). This alone removes about 680 of the 1,267 runs a week.
3. **Summaries** (#54 and #41 into #51; #75 into #49).
4. **Research** (ten tasks into one, using «الأيام»; #45 into #65; #63 weekly).
5. **Team** (#57 into #68; #64, #66 and #47 into #67; #62 and #43 at their new rhythm).
6. **Shipping and pages** (#42 and #46 into #61; #44 into #60).
7. **The shared rules**: the six generic lines move once into the sentence rules for all tasks and leave each task's own text.
8. **Content tasks** (#72, #48, #52 with #82, #69 with #58) change their steps as the scene's doors arrive (steps 8, 9, 16, 21 above),
   so their results are written into the scene and their card only links there. From then on the first step of each of them is
   "read the map": the scene's one read that says what the product has, what it lacks and what is forbidden.

---

## How the plan keeps every running ad workflow working

1. The scene has no Meta token and no write path to an ad. It cannot break a round.
2. The only change to the ad side until week 8 is one **read-only** door (step 22), checked before it answers.
3. Steps 30–33 each sit behind a switch with a tested way back, and each waits for a week of equal numbers on both paths.
4. Naming, launching, pausing and the rules are not in this plan at all.
5. The task merges switch tasks off; they never delete. The pause rounds keep their three slots a day throughout.
6. Every merge to the media buyer's `main` redeploys it (`.github/workflows/release.yml`). The plan causes twelve such merges in ten
   weeks (six MB steps, five task steps and the documents-only close-out), instead of one for every step. The results board of
   `09-results-board.md` is outside that count: if Ahmad decides to build it, it adds eighteen more, one for each of its steps
   (thirteen until 11/12; five were added for the hunting funnel, the problems board and the short face),
   and two small ones before them (the fix of the four gaps, three until 11/12, and the clause of the rule file).

## What could go wrong, and the answer in the plan

| Risk | Answer |
|---|---|
| The scene is slow on a real cheap phone | measured in step 2, before anything is built on it; the point budget and the sampling rule exist for this |
| The picture lock refuses different videos, or lets copies pass | step 10 measures both rates on a test set; the doubtful go to a person; the limits are Ahmad's settings |
| A preview or a file cannot be fetched from a platform | the item waits in a visible list (step 7); a person or Muse attaches the stills; nothing is passed silently |
| The two contracts drift apart | each is a versioned file with tests on both sides; a version only grows |
| The scene is down | the media buyer shows its last bank count with a note (step 30); ads are not affected |
| The Sheets' rows are messier than expected | the import lists every row it could not place (step 6); nothing is dropped silently |
| One more system to look after | one small database and one container, nightly backup with a tested restore (step 3), a health page, counts in Command (step 28) |
