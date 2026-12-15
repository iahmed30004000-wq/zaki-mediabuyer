# Site v7: build order

For the build sessions in this repository: **one session = one step = one pull request.** Step 1 has two parts and step 9 has
three (1-A, 1-B, 9-A, 9-B, 9-C): there a part is the session and the pull request. Step 0 is not a session: the coordinator
does it on the live site, with no code.
This file is in English on purpose: it is written for the session, not for the owner. Everything the owner reads or sees stays in simple
Jordanian/Syrian Arabic (`CLAUDE.md`).

**Status, 13 Dec 2026: final.** The owner (Ahmad) approved the design on 12 Dec: the map, the short task list (22), and "the build starts
with the task clock". Late that night he added six decisions (note §0, decisions 11 to 16): the pieces of a video and how they are
mixed, what he saw on the live task clock that day, result types as data, and a new split of the video work between the server and
the laptop. They are written into the steps below; the table "Seen live on 12 Dec" says where each clock case lands.
On 13 Dec he approved the look of the prototype and froze it, and the last lines of the plan were added (note §0, decisions 17
to 22): four notes of his, relayed by the coordinator, and three answers the coordinator gave on his delegation of 13 Dec, 01:50.
They have no drawing: the table "Added on 13 Dec" says which step carries each one, and where a line and the drawing differ, the
line wins. At 03:08 that night he approved the short list in full, added task 92 to the hunting funnel, tied every task to
one of his business lines, and put the half of the saving that needs no build before any build (note §0, decisions 23 to 26):
they are step 0 and step 9-C below.
A note that comes after this file goes to the build session of its step, through the coordinator. Where such a note
changes a step that is marked ready on the owner's word only (G2), a gate or a written rule, the session writes it into its
pull request as G5 asks (the old sentence, the new one, whose word it is and its date) before it builds on it.
**Owner decisions of 13 Dec, 16:26, 16:47 and 16:57, on the 22 tasks: see «Owner decisions of 13 Dec on the 22 tasks» at the end of this file.** Where one differs from a step below, that section wins (steps 5, 6, 15 and the tasks track); the step text is not rewritten, so read both.
Nothing in this file is built. This file plans; it changes no code and no written rule.

**Not in this file.** The orders for the other systems (the order system, «المشهد», the production server, the agents, Drive) are in
[`site-v7-other-systems.md`](site-v7-other-systems.md). They are built in their own repositories, never from this one. A step here that
needs one of them says which order it waits for.

## How to use this file

1. Read `CLAUDE.md`, then `docs/STATE.md`, then "Gates" and "Stop points" below, then **only your step**.
2. Open [`site-v7.html`](site-v7.html) in a browser (it works offline; look at phone width 390 first, then 1280). It is the picture of
   the result, not code to copy: one hand-written file with invented data. Build with the repository's own kit (`src/components/ui`).
   It is frozen since 13 Dec: nobody edits it again, and it does not draw the lines of the table "Added on 13 Dec".
3. The owner's decisions are in [`site-v7-notes-ar.md`](site-v7-notes-ar.md) §0. The changes to written rules, each with its status, are
   in §7 of the same note, and the proposed result types in its §3.8. The task clock is in
   [`site-v7-tasks-ar.md`](site-v7-tasks-ar.md) §8, the short task list in its §5, with the owner's business lines at the end of that section. The video line is in [`video-line-ar.md`](video-line-ar.md).
4. Code pointers below were checked at commit `93d1797`. Line numbers drift: find each one again before you rely on it.
5. One task per session. At the end of the step, update `docs/STATE.md` (60 lines at most) and add one paragraph at the end of
   `docs/PROGRESS.md`. New decisions continue the numbering of `docs/DECISIONS.md` (the last one at `93d1797` is D240; check again).
6. This file and its neighbours are documents only, and reach `main` when the coordinator merges the branch that carries them.
   A build session branches from `main` after that merge. If your session starts before it, read the plan from the branch the
   coordinator names, and say so in your first message.

## Gates (every step)

| # | Gate |
|---|---|
| G1 | **One step, one pull request.** Do not start the next step in the same pull request. If a step grows past what one reviewer can read in one sitting, split it into pull requests that each keep part of the step's Definition of Done, and say so in the description. |
| G2 | **Draft first** (`docs/HANDOVER.md` §5): branch `claude/…` from `main`, commit with the two trailers that section names, open the pull request as a draft through `gh api` with the step's Definition of Done copied to the top of the description, and wait for the checks. Marking it ready is what merges and deploys it to the live site (the Release workflow does both when the checks are green); read the deploy log afterwards. Mark it ready only when your session's brief says you may, and only after the second review (G4). The owner's standing approval to merge covers no write to Meta and no change of ad rules or caps (item 6 of that section): **steps 11 to 17 and 19 are marked ready on the owner's word only**, through the coordinator. |
| G3 | **Checks before every commit:** `npm test`, `npx tsc --noEmit`, `npm run ui:baseline` (it must print no count), `npm run lint`, `npm run scan:secrets`. Migrations are additive only (the pipeline runs `scripts/release-guard.mjs migrations`). Never skip, disable or loosen a test to get green. |
| G4 | **Three reviewers** (`.claude/agents/`: code-reviewer, security-auditor, performance-engineer) on the diff before the pull request opens, and again before it is marked ready. Fix every blocker. List the should-fix items in the description under "noticed, not fixed". A commit made after the pull request is marked ready is reviewed before it is pushed, because the push is what merges. |
| G5 | **Written rules.** A step that changes a rule written in `CLAUDE.md`, `docs/SPEC.md` or `docs/DECISIONS.md` says so in the description under "Rule changes", quotes the old sentence and the new one, names the owner's decision behind it (note §0 or §7), adds the decision to `docs/DECISIONS.md` and edits `CLAUDE.md` in the same pull request. What each status in note §7 allows: **«انحسم»** with its date (decided): state it and go on. **«طلبك»** (the owner's own request): state it, and the coordinator confirms the new wording before the pull request is marked ready. **«بدّه كلمتك عند خطوته»** (needs his word at its step): stop before building that part and ask through the coordinator. Two items decided on 13 Dec loosen a money guard and were answered by the coordinator on the owner's delegation (21: the tick before real writing; 22: the pause of the last active ad). Their pull requests (steps 11, 13 and 15) show the owner himself the old sentence and the new one, and are not marked ready before the coordinator confirms he has seen them and said yes (G2). |
| G6 | **Money and Meta.** Every change on Meta is a ChangeSet (`src/server/changes.ts`: propose, simulate, approve, execute, verify, roll back). Anything created starts paused. A Meta field or endpoint is confirmed in the documentation of the API version in use before it is written: no guessing. Test in dry-run or on a test ad account. A build session never turns live writing on: the owner does. Code computes every number (`src/core`); a model only words what code computed. |
| G7 | **Approvals on the site only.** Telegram never approves a spend increase or a creation (`src/core/telegram-command.ts` allows the stop word only). Keep it so. |
| G8 | **Privacy.** No customer name, phone or address reaches any model. The repository is public: no real amount, limit or break-even in code, documents, seeds or tests (D21): limits are data the owner types in the site with his own hand, and test fixtures use invented numbers. An answer of his that holds a number is never copied into the repository, a commit message, a pull request or a review comment (one exception, by his own request: the video line's counts in `video-line-ar.md` are written as an example and marked so; the live settings are typed in «المشهد»). No staff names, contact numbers, real links, server or model addresses, folder ids or account names. An ad token never reaches a model: not in a prompt, a tool result, a log, an error text or a fixture. New code never sends a staff name to a model, or to a Telegram line that agents read: until the setting of step 18 exists it uses codes («موظفة ١ · ٢»). |
| G9 | **The interface ratchet** (`scripts/ui-rules.ts`, every count zero): kit components only; four text sizes; colour tokens; heights 40/44/48/52; no screen imports mock data (a screen shows real rows or «—»); every number has its source badge and «ليش؟» (`src/lib/glossary.ts`, `src/components/mb/num.tsx`); a missing number is «—», never zero; every decision is a `DecisionCard`; every button that fetches goes through `src/lib/call.ts`; every screen has its guide entries (`src/lib/guide.ts`); wording in simple Arabic with no technical words for the owner. Phone first. |
| G10 | **Nothing is switched off before its replacement is proven.** An agent task stays enabled until the site job that replaces it has run beside it and the coordinator turns the old one off. A build session never edits the live task list. Step 0 lists three exceptions, each from the owner's approved list or from his own decision. |
| G11 | **Every connection is set from the site's own settings,** never from the hosting panel. (Typing the model's address in the site is held by S3 until the owner's word.) |

## Stop points (ask through the coordinator; do not guess)

| # | Stop | Where it bites |
|---|---|---|
| S1 | **Three details the design assumed** (note §0, under the table). (a) «يدوي» covers the pause of a losing ad only: budget cuts and the revert of a raise stay under «مين بينفّذ», and the hourly account safety that exists in code today (daily cap, spend spike) stays automatic. (b) An account whose permission is «قراءة» is never written to, even when its pause is «تلقائي». (c) A «مظلوم» video that already had its one return to the bank and is starved again gets no verdict and no second automatic return. The owner has not confirmed them. | Steps 11, 13 and 16 |
| S2 | **Any business number** (a limit per country, a daily raise cap, a test budget and its length, a window per kind of doer, the laptop's hours, how long a request for his decision lives, how many stuck steps a day may be handed to Claude, a token cap for the assistant, stock cover days, the cap on pauses per round, what each country's judging number starts on). Build the field, leave it empty or at today's value, and ask. His answer goes into the site, not into the repository (G8). | Steps 1, 2, 3, 5, 6, 10, 14, 15, 16, 17 |
| S3 | **Rule changes marked «بدّه كلمتك عند خطوته»** in note §7: rules per country (item 4), the sheet list (5), pictures on result cards (6), the model address from the site (9), interface details (10), small writes to Drive (16). | Steps 7, 8, 9, 11, 14, 18 |
| S4 | **A door of another system that does not exist yet.** Do not fake it and do not read around it. The screen shows «—» with the reason, and the step reports which order of `site-v7-other-systems.md` it waits for. | Steps 5, 6, 9, 10, 16, 18, 19 |
| S5 | **Anything that would send a staff name or customer data to a model,** or that needs the live write switch, or a Meta field the documentation does not confirm. | All |
| S6 | **The designer's readings of the 13 Dec lines** (note §0, under the second table, and note §8). Each is a "Stop (the 13 Dec line)" in its step. Where the drawing sits on a phone, and whether the stations are part of it (7). The base of the team's rate, and how fresh «اليوم» must be (10). What "the first change" means, what turns the site switch live, and what the accounts start on (11). That the request replaces the automatic pause in a test too; that a round's pause of a whole ad set or of a product's ads becomes a request as well; and that the account's hourly safety stays automatic, with the case of an account that has no cap typed (13, 15). The owner has not confirmed them. | Steps 7, 10, 11, 13, 15 |
| S7 | **The designer's readings of the 03:08 decision** (note §0, under «قرارك 13/12 الساعة 03:08»). That "before any build" holds the build for what can be applied at once: what waits inside step 0 for the first run of a merged task (up to a week), for the check the day after, for his word, for a look into two sources or for step 4 does not hold step 1-A. That task 92, as one source of the funnel, takes its turn among the funnel's sources and no longer runs every day. That a task may carry more than one line, or «عام» where it serves them all. That only the owner makes a line, and that a line is a label and a filter: never a place, a permission or a rule. That "every task" means every row of the task list: the team's own tasks on the boards carry no line. That which line each of the 22 carries is his to say. The owner has not confirmed them. | Steps 0, 9-C |

## The order at a glance

Step 0 comes before any build, by the owner's order of 13 Dec, 03:08: it is the half of the saving that needs no code, and the
coordinator does it on the live site. On 12 Dec the order was the clock before any merge; that line replaces it. Steps 1 to 4
are the task clock: the build starts with it, as he approved on 12 Dec. After them the work splits into three tracks: **tasks**
(5, 6), **interface** (7 to 10, 17, 18) and **ads** (11 to 16, 19). Inside a track the order is binding, except that
nothing waits for step 9-C: step 10 may run before it or beside it. Across tracks the only
constraint is the column "Waits for", so the coordinator may swap steps of different tracks or run two sessions side by side.
The order guards, then cards, then the ad rounds in code (steps 5, 6, 15) is the one approved in `site-v7-tasks-ar.md` §9. Where the
interface and ads steps sit around them is the designer's proposal, not a decision of the owner.

| Step | Track | What | Size | Waits for | Rule change (note §7) |
|---|---|---|---|---|---|
| 0 | ops | «النص بلا بناء»: merges, new times and closing the seven finished tasks, on the live site (no code) | — | — | 11 (decided) · S7 |
| 1-A | clock | One record per slot, one verdict | small | 0, the part applied at once (the owner's order · S7) | 14 (decided) |
| 1-B | clock | What waits for the owner reads right, and ends with its day | small | 1-A | 14 (decided) · S2 |
| 2 | clock | A window per task by its doer; measured run time | medium | 1-B | 14 (decided) · S2 |
| 3 | clock | Waiting states instead of false failures; a stuck step goes to Claude | medium | 2 | 14 (decided) · S2 · Stop: the laptop's doer · Stop: how far a fix goes |
| 4 | clock | What a task needs, what a doer has, what it publishes; the queue | medium | 3 | 14 (decided) |
| — | ops | The end of step 0, still no code: the name and the source of every published summary | — | 4 | — |
| 5 | tasks | Silent guards in site code | small | 4 · order 1-هـ | — · S2 · S4 |
| 6 | tasks | Cards in code | medium | 5 · orders 1-د, 2-و, 2-ك | — · S2 · S4 |
| 7 | interface | The new map and shell; the animated office stays | medium | 4 | 1 (decided) · 10 (S3) · S6 |
| 8 | interface | «الرئيسية» | medium | 7 | 10 (S3) |
| 9-A | interface | Result types are data | medium | 4 | 6 · 20 (his request) · pictures (S3) · Stop: the first set of types |
| 9-B | interface | «النتائج»: chips, filters, the source label, «اضغط هنا», decision buttons | medium | 7 · 9-A | 6 · 20 (his request) · S4 |
| 9-C | interface | Every task is tied to a business line | medium | 9-A · 9-B | 24 (his request) · S7 |
| 10 | interface | «الأرقام», its day filter, the team card, and the order system's conclusions | medium | 7 · 9-B (the day control) · order 1-أ | 1 (decided: the tabs) · 23 (his request) · S2 · S4 · S6 |
| 11 | ads | Every ad account, and a permission per account | medium | 7 | 8 (his request) · 18 · 21 (decided, by delegation) · S1 · S3 · S6 |
| 12 | ads | «مين بينفّذ»: a choice per action | medium | 11 | 2 (decided) |
| 13 | ads | The safety pause per account | medium | 12 | 18 · 22 (decided, by delegation) · S1 · S6 |
| 14 | ads | Rules per country, and the number we judge by | large | 12 | 3 (decided) · 4 (S3) · S2 |
| 15 | ads | The ad rounds in site code, per country | large | 6 · 13 · 14 | 22 (decided, by delegation) · S2 · S6 |
| 16 | ads | The video bank: ready videos, lifetime numbers, classification | large | 14 · orders 2-و, 2-ز | 15 (his request) · 4 (decided) · S1 · S2 · S4 |
| 17 | interface | The assistant as a doer | large | 12 · 13 | 13 (his request) · S2 |
| 18 | interface | Settings: sheet list, library, intelligence | medium | 7 · order 5-أ | 5 · 9 · 16 (S3) · 19 (decided) · S4 |
| 19 | ads | Solutions on the order system | medium | 10 · 12 · orders 1-أ, 1-ب | 12 (his request) · S4 |

### Seen live on 12 Dec: where each case is fixed

The owner asked that the root fix of the task clock cover what he saw on the live site that day (decision 14). The clock fix is
steps 1 to 4, in five pull requests (1-A, 1-B, 2, 3, 4); this table says which one closes each case, so that nobody has to
guess. Order 4-ج (the new text of the Claude routine) does not come before these steps: the coordinator pastes it into the
live routine after the merges of 1-B, 3 and 4.

| What he saw | Fixed in | What he reads afterwards |
|---|---|---|
| A step that needed him read «واقفة — بدها حدا», and the decision was on another page | 1-B | «بانتظار قرارك», with the decision's buttons on the row |
| A step that needed the laptop read «فشلت» | 1-B (the word) · 4 (the real wait) | From 1-B «ما اشتغلت: بدها اللابتوب»; from step 4 «مستنية اللابتوب», and the laptop's doer picks it up |
| «فاتت» on work that was done late, or whose doer was asleep or could not reach its tool | 1-A (a late run repairs its slot) · 2 (a window per doer) · 3 (asleep, silent) · 4 (cannot reach its tool) | «فاتت» only when the doer was awake and able and the window closed |
| A stuck agent step stayed stuck until somebody noticed | 3 | One request to Claude by itself (once he has typed the daily cap), then one line: the problem, the cause, the fix, who it is on |
| Previews of a daily post from earlier days were still open | 1-B | «انتهى يومها بلا قرار»; the old ones on one card, closed with one press |
| Two tasks published the same summary from two sources, with different numbers | The owner's word (note §8), applied by the coordinator at once · the flag in step 4 · the card from the source he names in step 6 | One named source; a second publisher is flagged |

### Added on 13 Dec: lines with no drawing

The prototype was frozen before these were drawn, so each one is written here and in its step (note §0, decisions 17 to 26). The
first four rows are the owner's notes, relayed by the coordinator. The next three are answers the coordinator gave on the
owner's delegation (13 Dec, 01:50) to questions that were open in `docs/almashhad-study/13-loop-build-order-ar.md` (its steps
م2, ح9 and ح7). The last four are the owner's decision of 13 Dec, 03:08.

| The line | Lands in | What is there today |
|---|---|---|
| A day filter on «الأرقام» (الخلاصة · المنتجات · الفريق): today · yesterday · the last 7 days · a picked day or range. The same control as on «النتائج» | 9-B builds the one control · 10 puts it on the three tabs | A period switcher on two tabs, whose window never includes today · a fixed seven days on the team table · one picked day on the results |
| The team's numbers (each employee: confirmed · pulled · rate) on «الرئيسية» too, with the same filter | 10 | The table exists inside «التأكيد والشحن» only |
| The animated office (the 3D drawing of «المكتب» and its characters) stays, and so do the animations of tasks and rules. Reuse what the site has; reduced motion respected | 7 (must keep) · 8 | All of it is in the code and on the live screens; the prototype left it out |
| Every result shows its source as a small label (the task, and the source inside the task), can be filtered by it, and stores it as data, so that he can later steer by source | 9-A (data) · 9-B (label, filter) · 6 (cards in code) · order 4-هـ | A card has no source of its own; only a fact may name one, in free words |
| Writing for real acts only on the accounts of his list, with no «جرّبت على الحساب التجريبي» tick: the first change after real writing opens for an account runs as a dry-run by itself, shows its result, then goes real (a change that needs his approval still waits for it) | 11 | The switch asks for the tick |
| His limits judge an ad that is alone in its ad set too. The last active ad of an ad set is never paused by itself: a request for his approval instead (the answer names the rule: never a whole campaign or ad set, or its last ad, without asking) | 13 · 15 | The judge holds the last active ad: it is neither judged nor asked about. A round pauses a losing ad set by itself (where the account's level lets a safety pause run: `src/core/autonomy.ts:28`) |
| No voice model on the server or on the laptop for now: the voice is made in Claude's laptop session, with the approved voices. A local model, if one is ever needed, goes on the server | no step here: `video-line-ar.md` · orders 3 and 4-و | — |
| The short list is approved in full: the 22 tasks, and the fate of every listed task as `site-v7-tasks-ar.md` §6 writes it | 0 | Approved as a list on 12 Dec; nothing was applied |
| Task 92 («💻 صيد المنتجات والخدمات الرقمية», added after the list was written; every day at 12:09) merges into the hunting funnel as one of its sources, under the line «منتجات رقمية» | 0 (the merge) · 9-A (the source as data) · 9-C (its line) | A task of its own, outside the list |
| Every task on the site is tied to one of his business lines (the eight he listed) | 9-C · order 4-ز | A task has an area of two values held in code and the countries it is for; nothing names a line |
| The half that needs no build comes first, before any build: merges, new times, closing the seven finished tasks | 0 | It was an ops step after step 4 |

---

## Step 0 (no code): «النص بلا بناء», the half that needs no build

The owner's decision of 13 Dec, 03:08 (note §0, decisions 23, 24 and 26). He approved the short list in full: the 22 tasks,
and the fate of every listed task as `site-v7-tasks-ar.md` §6 writes it. And he put this half first, before any build.
«النص بلا بناء» is the plan's own name for it (`site-v7-tasks-ar.md` §1): half of the saving comes from merging, re-timing and
closing, with no code at all.

**Who and how.** The coordinator runs this step as the owner's delegate: he prepares it, tells each agent what to change in
its own list, checks the result and tells the owner what was done, task by task, in Arabic. Never a build session (G10). It
is not a pull request: nothing in this repository changes, so there is no review and no deploy, and the conditions below are
the only review this step gets.

Three doors change a task on the live site, and they take different hands:

- **The agents' own door** (`push_jobs`). An agent rewrites the text, the steps and the time of a task, and may close one.
  It never switches a task off or on: a push does not write the switch (`src/server/jobs.ts:269-292`).
- **The decision sheet** («ألغيها» · «ادمجها»). A signed-in owner or manager only (`work.control`:
  `src/app/api/work/decisions/route.ts:16`, `src/core/roles.ts:93`). No tool of the agents reaches it.
- **The task's own form** (a new time, a new text, the switch). A signed-in owner only (`owner_only`,
  `src/app/api/workflow/[key]/route.ts:31`).

So every switch of this step is pressed by a signed-in person: the owner, or for the decision sheet a manager he names. This
plan gives no agent a signed-in session for it: a session that opens these doors also approves ad changes
(`src/core/roles.ts:86`), and approvals are the owner's, on the site (G7). Who presses is the owner's to say.
The record is the audit log (who pressed, which decision, when) together with the coordinator's own list of what merged
into what, kept with the copy below. The one-sentence story on a task's page is not that record: it follows the newest
change, so after the agent's next full list it says that the task left the agent's schedule and that the owner did not
switch it off (`src/core/job-off.ts:73-94`). And the site keeps the target of a merge only in the task's note, which a
later push may rewrite (`src/server/jobs.ts:462`).

**Definition of Done**

- [ ] **The copy first.** Before the first change the coordinator saves the list as it stands: every task with its key,
      number, name, doer, time, whether it is on and whether it is closed, and its full text: description, rules, note,
      and its steps with their sheets. It also notes which tasks have an incomplete sheet. That copy is what an undo goes
      back to: the site itself keeps earlier versions of the steps' drawing only (below). The copy and the report are
      kept outside this repository and are never pasted into a pull request, a commit or a review comment (G8): a row of
      the live list holds doers' names and the owner's own words.
- [ ] **Merges.** The eighteen tasks whose fate is «بتندمج» are folded into the task that stays (§6 names it for each): the
      text of the one that stays takes over what the merged one did, it runs once with that work, its log is read, and
      only then is the merged task switched off. Five are pure duplicates with nothing to hand over (46 · 50 · 57 · 59 ·
      64): they are switched off as they are. Task 44 carries the same tag, but it is the approve-and-publish half of
      its track: «منشورات الصفحات» (task 60) takes that half over first. The task that stays for 57 is today's evening
      message (task 68), which itself stays as it is until step 6. A task is switched off when it has no run going and
      no open request for a slot: otherwise the clock still tells of that run once (stuck or lost), and a request that
      expires still writes «فاتت» (`src/jobs/watchdog.ts:238-247`).
- [ ] **A merged text gives an agent nothing new to do.** A task's step is what allows an agent to spend, to change Meta,
      to send or to publish in the owner's name (`docs/CLAUDE_ROUTINE.md:44`), and in this step only the writer of a
      text sees it. So a merged text adds no step that spends, changes Meta, sends or publishes beyond the texts it
      replaces. For the three families that act outside the site (the ad round, the page posts, the influencer
      outreach) the owner sees the old texts and the new one before the first run.
- [ ] **Task 92** («💻 صيد المنتجات والخدمات الرقمية»; added after the list was written, it runs every day at 12:09) is the
      nineteenth merge, by the owner's addition. It becomes one of the sources of «صيد المنتجات (قمع واحد)», under the
      business line «منتجات رقمية». This plan never saw its text, so the text is read first and the funnel takes its
      reading steps only: a step of it that buys, subscribes, sends or opens a private source is not carried over, it
      is listed for the owner. The funnel's rule covers it as it covers the other sources: one source a day (Stop
      below). Until step 9-A what it finds arrives as it does today; from 9-A, under the type the owner approves for
      ideas and digital products (note §3.8 is a proposal).
- [ ] **New times.** The six tasks whose fate is «بتخف» get their new rhythm, and every agent task of the 22 gets the time
      written in `site-v7-tasks-ar.md` §5.
- [ ] **The seven finished tasks are closed:** 73 · 79 · 84 · 85 · 87 · 89 · 91. Task 73 (the pulse of Muse's Google session)
      is closed only after its check has become the first step of every Muse task that stays on, where Muse reports a
      dead session once, and one Muse run has gone through that step. Muse adds the step through its own list: a step
      written on the site only is switched off by the next push of that task whose steps do not name it
      (`src/core/push-jobs.ts:190-197`).
- [ ] **One ad round per country on the agent,** in the daytime while the laptop is on, in place of tasks 37 · 88 · 90.
      Scope: those three tasks merged into one per country, under the instructions they already carry; this plan gives the
      agent no new action on Meta. The three go off only after the new round has run once for each country and its log
      was read: they carry the day's pauses and budget moves. End: the agent's round is switched off when step 15 is
      live and its dry runs match.
- [ ] **Nothing else of the sixteen is touched.** A task whose fate is «بتصير شغل الموقع» stays on, as it is, until the site
      job that replaces it has run beside it (G10; steps 5, 6 and 15). Three exceptions, each written in this list: the
      ad rounds above (the approved list's own: three of the sixteen become one agent round per country first); the one
      first step added to Muse's six (51 · 52 · 54 · 68 · 70 · 71) for the session check, with nothing else of theirs
      changed; and the bank-count summary below, where one of two tasks (52 · 82) stops by the owner's own decision.
- [ ] **Switched off and kept: never deleted.** A merged or closed task is switched off with the owner's decision recorded
      on it (the decision sheet does both, and finishes a one-time task: `applyDecisions`, `src/server/jobs.ts:444`).
      Four doors on the site have no way back, and none of them is used. «ادمج الثانية فيها» (`mergeJobs`,
      `src/server/job-map.ts:140`) moves the runs and the open requests to the other task. The archive: an archived
      task that was not merged is within reach of the permanent delete of the archive (`purgeArchived`,
      `src/server/workflow-delete.ts:39`). «خريطة المهام المعتمدة» (`src/server/job-map-sync.ts:97`) reads like the
      tool for an approved list, and it deletes for good, with its runs and its requests, every task the pasted map
      does not list or lists under another name, time or doer (`src/core/job-map-sync.ts:59`, `:75-77`). And the
      delete of one task (`deleteWorkflowPermanently`, `src/server/workflow-delete.ts:31`).
- [ ] **What the site keeps of a changed task.** Only the steps' drawing keeps earlier versions (`WorkflowVersion`,
      `prisma/schema.prisma:1149`), and only when a step's title or structure changes. A task's description, rules and
      note are written in place with no copy, and a change to a step's own sheet overwrites the stored version
      (`src/server/workflows.ts:595-605`, `:645`). For a text, the copy above is the only way back.
- [ ] **The way back is steps, not one switch,** and it is tried on one task before the rest are switched off. (1) The
      switch on the task's form: the site refuses it while the task's sheet lacks anything (`sheetVerdict`,
      `src/core/sheet-guard.ts:66`; `src/server/workflows.ts:584-592`), so the sheet is completed first. (2) A task
      that was closed stays closed after the switch: it opens again with a new moment on its form
      (`src/server/workflows.ts:621`) or with its agent's push (`src/server/jobs.ts:295`). (3) Its agent puts it back
      on its own schedule, which lives outside the site. (4) Its text comes back from the copy.
- [ ] **The agents' own schedules agree with the site.** The decision sheet asks Claude, in one request, to take the tasks
      off its own schedule (`src/server/jobs.ts:493-495`); it sends nothing to Muse, so the coordinator tells Muse himself.
      That request carries the task numbers in its title only, cut at 160 characters: the sheet is applied in batches that
      fit, or the coordinator gives Claude the full list himself as well.
- [ ] **What a push can still do, and the check the day after.** A push never writes the switch, so it cannot switch a
      task back on under its own key. It can do the rest. It reopens a closed task or closes one, also by leaving it
      out of a full list (`src/server/jobs.ts:295`, `:397-399`). It brings the same work back as a new task that is
      on, under a new key (`src/server/jobs.ts:346-350`; a logged run may make one too:
      `src/server/workflows.ts:196-200`). It rewrites a task's kind, area and note, and any text or time that no
      signed-in person saved on the task's own form: the site marks a field as the owner's only on such a save, for
      eleven fields (`src/core/push-jobs.ts:16-37`, `src/server/workflows.ts:607`), and the decision sheet marks none.
      And when it carries steps it rewrites their titles and switches off every agent step its list does not name
      (`src/core/push-jobs.ts:154`, `:190-197`). So each agent sends the new texts, times and steps itself, from the
      coordinator's list. The day after, the coordinator checks against the copy: no switched-off task logged a run ·
      no new task appeared · no task was reopened or closed by a push · the names, texts, times and steps of the kept
      tasks are the ones he listed, and no step of theirs reads «غابت عن خريطة Claude — طفّيناها» (`GONE_DESC`,
      `src/core/push-jobs.ts:54`).
- [ ] **Check before two families are applied.** «الشحن والمندوبين» has Muse read the couriers' group reports and «جودة
      الردود» has Muse read a sample of replies. Neither source was opened for this plan, and either may hold a customer's
      name, phone or address. The coordinator confirms what reaches the model (counts and times only) before applying them,
      or leaves the counting to site code (G8, S5). The look inside those two sources is a person's: a model that opens
      them to see what they hold has already been shown them.
- [ ] **The one source of the bank-count summary.** Once the owner names it (note §8), the task that publishes that summary
      from the other source is switched off (52 or 82). It is a switch on the live list, not code.
- [ ] The owner gets one message at the end: what was merged into what, the new times, what was closed, and what was left for
      later and why.

**Gate:** nothing outside the approved list is applied.
**What this step does not cure.** It runs before the clock is fixed, so what is left of the list still reads «فاتت» and
«فشلت» the way it does today: fewer runs, the same false alarms (the cases of the table "Seen live on 12 Dec";
`site-v7-tasks-ar.md` §8.6 says the list alone is not enough). Steps 1 to 4 stay the fix, and they are the first build.
Nor does it shorten what an agent reads at the start of a round: its task tool still returns the switched-off tasks in full,
marked off (`listWorkflows`, `src/server/workflows.ts:358`; `src/server/mcp/tools.ts:285-300`), until «المطلوب هلق» is built
(order 4-د; "Listed in the design, in no step yet").
**Still no code, after step 4:** the names of the published summaries (the short section after step 4).
**The business line of each task** is not set in this step: no field holds it yet (step 9-C). Until then the funnel's own
text says that its digital source works for «منتجات رقمية».
**Rule changes:** none (note §7 item 11, decided).
**Stop (S7), the designer's readings.** (1) "Before any build" holds the build for what can be applied at once: the copy,
the pure duplicates, the new times, the closed tasks and the merged texts written. What then waits inside this step does
not hold step 1-A: a merge whose staying task has not run yet (up to 9 days for the funnel's ranking day and for the cards
that run twice a week), the check the day after, the owner's word (the one source of the bank-count summary), the look
into the two families, and step 4 (the names of the summaries). If he means all of step 0, the first build session waits
up to a week. (2) As a source of the funnel, the digital hunt takes its turn among the funnel's sources: it no longer runs
every day. Which day it takes is set with the other sources, by the coordinator.

## Step 1-A: one record per slot, one verdict

Clock fix, part one (`site-v7-tasks-ar.md` §8.5: أ · ط · ي).

**Definition of Done**

- [ ] A run that arrives for a slot after «فاتت» was written repairs the **same** record, however it names the slot: the slot reads
      «تمّت · متأخرة», there is no second row for that slot, and the notice raised for the miss is withdrawn if the hour's digest
      has not carried it yet (nothing is sent twice).
- [ ] A doer's late log closes the open request for that slot even when it comes under another reference: the match is by task and
      slot, not by the reference alone.
- [ ] A one-time task is closed once. If its moment passed with no run, the owner gets one card («ما اشتغلت: شغّلها هلق · سكّرها»).
      A disabled or closed task carries no «فاتت» badge.
- [ ] One verdict: the day timeline and the task badge read what the clock wrote. They no longer work out "missed" by themselves.
- [ ] A past slot the clock never judged (older than its look-back, a draft, a task whose agent is not connected) reads a neutral
      state with its reason: never «فاتت», and never blank.
- [ ] The tasks screen shows the weekly counter «فاتت هالأسبوع: N · منهم انعملت بعدين: M». For slots after this step, M is zero.
- [ ] Safe on deploy: no existing row is rewritten, and the first tick of the clock after the deploy raises no alert for an old slot.
- [ ] Tests for each line above, next to the existing ones (see below). G3 green.

**Code today**

- The clock applies a plan: `src/jobs/watchdog.ts`. `writeMissed` (:113-122) writes a run row with status `missed`, the summary
  «فاتت: ما وصل أي تسجيل» and the slot's reference. The plan is pure: `src/core/watch-plan.ts` (`fire` at :177 inside the grace, `miss`
  at :178 after it; a one-time task gets `finish_job` only from an `ok` run that answers its slot, :181-184). It looks back
  `WATCH_LOOKBACK_H` = 6 hours (:27, the floor at :158) and skips a draft and a task whose agent is not connected (:150-156).
- Which slot a run answers (`slotOfRun`, `src/core/slot-for.ts:82-88`): the one its own `scheduled_for` names, whenever the run
  starts (`snapScheduledFor`, `src/core/run-log.ts:90-93`); with no `scheduled_for`, the nearest slot between its start minus the
  grace and its start plus five minutes (`slotFor`, :53-62; `EARLY_MIN`, :12).
- So a late run meets its slot in three ways today. (1) Logged under the slot's own reference (the routine is handed it: `fireText`,
  `src/core/routine.ts:22-24`), a late `ok` or `failed` rewrites the `missed` row (`agentMove` allows it,
  `src/core/run-state.ts:171-176`). (2) Logged under a reference of its own with `scheduled_for`, it becomes a second row for the
  same slot: the day line shows the run that really ran (`RANK`, `src/core/timeline.ts:82-83`), but the `missed` row and its notice
  stay. (3) Logged under a reference of its own with no `scheduled_for`, after the grace, it is a row with no slot and the slot
  stays «فاتت». The first line of the Definition of Done makes the three behave as one.
- `model WorkflowRun` (`prisma/schema.prisma:1163`): `status` is a plain string (queued · running · waiting · ok · failed · skipped ·
  missed · lost), `endReason`, unique on `[workflowId, ref]` (:1207). `logRun` finds its row by that pair (`src/server/workflows.ts:206`).
- `model Handoff` (:1436). Requests are closed at the end of a run by the same reference (`src/server/workflows.ts:246`). The site asks
  the doer to log (`ask_log`, `src/core/watch-plan.ts:172-175`), the request expires (`expire_handoff`, :224; Muse's claim window is
  30 minutes, `src/server/handoffs.ts:142, 269`).
- The timeline shows the clock's row when one answers the slot, and works out "missed" from the slot and the grace by itself when
  none does (`src/core/timeline.ts:117-121`); the badge is the last run (`src/core/jobs.ts:82-96`).
- Tests to extend: `tests/watchdog.test.ts`, `watchdog-apply.test.ts`, `slot-for.test.ts`, `missed-rule.test.ts`,
  `d227-off-not-missed.test.ts`, `d216-logging-required.test.ts`, `run-alert-once.test.ts`, `timeline.test.ts`, `timeline-v6.test.ts`,
  `jobs.test.ts`.

**Keep:** D216 (logging is required and the site never refuses a log), D227 (a disabled task is never counted missed), D137 (one
digest an hour at most, never a message per slot or per task: `src/core/alert-digest.ts:10-26`, `src/jobs/notify-dispatch.ts:299-305`)
and D157 (a run that waits for the owner is not «واقفة»: `src/core/owner-wait.ts`).
**Rule changes:** none in `CLAUDE.md`. Record the new meaning of «فاتت» as a decision (note §7 item 14, decided).
**Out of scope:** windows, agent states, the queue (steps 2 to 4); the task list itself (step 0).

## Step 1-B: what waits for the owner reads right, and ends with its day

Clock fix, still part one (§8.5: ل · م, and the first half of و). The owner's decision 14 (note §0), from what he saw on the live
site on 12 Dec. Small on purpose: it changes what a waiting run **reads** and when its request **ends**. It adds no agent state and
no queue (steps 3 and 4).

**Definition of Done**

- [ ] One word. A run, a task or a step that waits for the owner's decision reads «بانتظار قرارك» on every screen, in the hourly
      digest and on the home page. It never reads «واقفة», in any of its forms, and it is never sorted with the stuck ones.
      The test is a search, not a list of files: everything that can render a run that waits on the owner is fed such a run,
      and none may answer with «واقفة» or with one of the old spellings.
- [ ] The run says what it waits on. When a run starts to wait, what it waits on (the owner's decision and which one · a doer's
      request) is written on the run. Every screen reads that: none works it out from the task's drawing, and a screen that has no
      drawing at hand shows the same word as one that has.
- [ ] The decision is on the row. The task's row (today's list, the task page, the home section) carries the decision's own buttons
      and the one line that says what he is deciding: no trip to another page. They are the decision card's buttons in its compact
      form and they call the same door as the card (`POST /api/approvals/[id]`, through `src/lib/call.ts`): not a second kind of
      button, and not a second door. The site stays the only place that approves (G7).
- [ ] The row never hides what a decision is about. The compact form is only for a request whose whole content fits the row (a
      message to the team, the preview of a post). A request that names an amount, or that comes from a step marked red, opens
      the full decision card in place on the row (still no other page), with everything the card shows today.
- [ ] A request ends. Every request for the owner's decision that a scheduled slot opened has an end the task chooses, and the
      owner edits it on the task page. A task that runs every day or more often ends its request with its day: that is his
      decision. The day is the site's own calendar day (the day key the code already uses, `ammanKey`, `src/core/dates.ts:13`), and the request ends when the
      day of its slot ends; a test stands on that edge. For a task that runs less often the field starts empty, which is
      today's behaviour (no end), until his word: the designer's proposal is "when its next slot opens" (note §8).
- [ ] A slot late in the evening leaves him little time before its day ends (the evening message, the preview of a post). The
      home page says once, the next morning, what ended without a decision, so that nothing ends unseen; whether such a task
      should live longer is his choice on the task page.
- [ ] What ending means: the request closes as «انتهى يومها بلا قرار» («انتهى وقتها بلا قرار» for a task that does not run
      every day), the run it held ends as skipped with that reason (not
      «فاتت», not «فشلت», not «انقطعت»), nothing is published or sent, and the weekly counter of step 1-A counts it on its own line.
- [ ] One open request per task and step: a newer request for the same task and step closes the older one as «انتخطّت: إجا طلب أجدد».
- [ ] An ended request stays ended. «انتهى … بلا قرار» and «انتخطّت» are statuses of their own, outside the two the decision
      door accepts (pending, postponed), so the door answers them the way it answers a decided request today. A test covers the
      press that arrives from another tab or from a phone notification just as the day ends. An agent that reads its approvals
      reads an ended request as a no (order 4-ج).
- [ ] One function ends a request together with the run it held, and it is safe to run twice. Today two sweeps meet an
      expiring approval and they do not agree: every page that reads approvals flips it to `expired` by itself
      (`refreshApprovals`, `src/server/approvals.ts:181-196`), while the clock reads only requests that are still pending or
      postponed (`src/jobs/watchdog.ts:69`). A request a page ended first would never be met by the clock, and its run would
      wait for ever. Both sweeps call the one function; a test has a page read arrive before the tick.
- [ ] Cost. The open decisions a screen draws come from one read for the whole screen, never one read per row. The card of
      old requests carries its count and the moment it was drawn (its cut-off), and «سكّرها كلها» closes in fixed batches: one
      press never runs an unbounded number of checks and audit writes.
- [ ] Safe on deploy: nothing that is open today is closed by the deploy. The requests that are already older than their end are
      listed on **one** card on the home page («طلبات قديمة: N» with «سكّرها كلها» and «خلّيها»), and nothing is published by closing them.
      «سكّرها كلها» closes exactly the requests the card listed when it was drawn, checks for each one the capability its
      decision needs, and writes one audit row each. It can end a request and never approve one, and it never touches a
      request that no slot opened (a spend increase, a launch, a ChangeSet).
- [ ] Until step 4: a step the routine logs as failed with its own marker for "needs the owner's computer" (the note the routine
      text prescribes) reads «ما اشتغلت: بدها اللابتوب», is not counted with the failed runs, and raises one notice a day at most.
      The run has ended: this line does not make it wait. Step 4 replaces the marker with data and makes the wait real
      («مستنية اللابتوب»). A test pins the marker to the routine's text so the two cannot drift.
- [ ] Tests for each line; G3 green; the migration, if one is needed, is additive.

**Code today**

- The word has many spellings: `OWNER_WAIT_WORD` «بانتظار المالك» (`src/core/owner-wait.ts:17`, used by the notice in
  `src/core/events.ts:104` and the digest in `src/core/alert-digest.ts:161`); `STATE_WORDS.approval` «بدها موافقتك»
  (`src/core/state-word.ts:35`); the gate's note «بانتظار موافقتك» (`src/server/approval-gate.ts:34`); the card state «بدها قرارك»
  (`STATE_AR.needs_decision`, `src/core/result-cards.ts`) and the board's column of the same name (`src/core/results-board.ts:19`);
  the notice «بدّها قرارك» (`src/server/approvals.ts:127`); and the home line «ناطرين قرارك»
  (`src/components/home/home-sections.tsx:94-99`). This list is not complete: search for them.
- Why a wait on the owner reads «واقفة — بدها حدا» (`STATE_WORDS.stuck`, `src/core/state-word.ts:36`). The gate puts the run and the
  step to `waiting` (`openApprovalGate`, `src/server/approval-gate.ts:17-36`), not to `approval`. `waitingOn`
  (`src/core/owner-wait.ts:25-35`) then needs the task's drawing to see that the step is an approval step, and answers "step" when
  it is given none. These callers give none: `src/lib/tasks-view.ts:560, 629, 658`, `src/core/run-table.ts:133`,
  `src/lego/tasks/live.ts:63`. (The day line, `src/core/timeline.ts:120`, draws a waiting run as running.) The sentence under
  the row says «واقفة» too: `runSentence` (`src/core/run-state.ts:134-138`, used at `src/core/tasks-view.ts:110`) gives
  «واقفة — بانتظار حدا يكمّلها» for a gate and «واقفة عند N: بانتظار موافقتك» for an approval step, and the decision's own reason
  reads «واقفة هون» (`src/server/approval-gate.ts:23`). On top of that `laneOfRun` puts every `waiting` run in the lane
  «واقفة» (`src/core/tasks-view.ts:288`, title at :163), and the task badge reads stuck for a waiting run with any open request
  (`src/core/jobs.ts:67, 89`). The watchdog already tells the two apart (`owner_wait` against `stuck`, `src/core/watch-plan.ts:207`).
- The buttons today: `actionsFor("approval")` offers «شوف القرار» and a close (`src/core/tasks-view.ts:144-145`): a link, not the
  decision. The decision card is `InboxCard`; its door is `src/app/api/approvals/[id]/route.ts`. The door decides only a
  request that is pending or postponed, and refuses any other (`src/server/approvals.ts:261-265`).
- Why requests pile up. `requestApproval` (`src/server/approvals.ts:143`) sets an end only when its caller passes
  `expires_in_min` (:168); the gate passes none, so every slot of a daily task leaves one more open decision
  (`ref` = `gate:` + the run's reference + the step). An approval that does have an end only changes its own row to `expired`
  (`refreshApprovals`, `src/server/approvals.ts:181-196`; `expire_approval`, `src/jobs/watchdog.ts:262-266`): nothing ends the run
  that waits on it. Requests to a doer end only for the queued kinds (`expiryFor`, `src/core/handoff.ts:98-101`); the kinds
  `node_failed`, `needs_input`, `timeout` and `missing_connection` never end. A refusal already ends a run as skipped with a reason
  when the step's way of refusing is «وقّف» (`answerGate`, `src/server/approval-gate.ts:42-56`): use the same way out.
- The marker: `docs/CLAUDE_ROUTINE.md:45`.
- Tests to extend: `tests/owner-wait.test.ts`, `tests/tasks-view.test.ts`, `tests/watchdog.test.ts`, `tests/jobs.test.ts`,
  `tests/approval-notify.test.ts`, and the tests of step 1-A.

**Keep:** D157's idea (a run that waits on the owner is not stuck) and D137 (one digest an hour). Postponing still works: a
postponed request does not end while it sleeps (`expiryAfterPostpone`).
**Rule changes:** none in `CLAUDE.md`. D157's word changes to the owner's own («بانتظار قرارك», 12 Dec): record it as a decision.
**Stop (S2):** how long a request lives is the owner's choice per task. Ship the daily value he decided and leave the other
empty; ask him through the coordinator about tasks that run less often and about late slots, and change nothing on a task he
has edited.
**Out of scope:** approvals that are not tied to a task's slot (a spend increase, a launch, a safety net): their life is untouched.
The other screens that say «بانتظار موافقتك» about an ad plan or an order are not this word: list them in the pull request and leave them.

## Step 2: a window per task by its doer; measured run time

Clock fix, part two (§8.5: ب · ج).

**Definition of Done**

- [ ] Each task has a start window the owner can edit from the task page. Its starting value comes from the kind of doer (site
      code or an agent), and those starting values are settings, not constants. A starting window for a task that needs the
      laptop comes in step 4, where "needs the laptop" becomes data.
- [ ] The measured length starts to be used. The site already measures it («الفعلي»: the mean of the last 7 good runs) and only
      shows it: now the task's expected length is corrected from it and shown as measured; a value typed by hand still wins.
- [ ] The measured length is stored on the task when a run ends well, and the clock and the lists read that column. Today it
      is one query per task (`loadActual`, `src/server/job-sheet.ts:8-12`) and the clock judges every task each minute: it
      must not pay that query each time.
- [ ] The silence limit follows the task's length instead of one value for all tasks.
- [ ] «فاتت» is written only after the task's own window has closed.
- [ ] Behaviour does not change on deploy: the starting values are today's (grace 15 minutes, silence 90) until the owner types his own.
- [ ] Tests; G3 green; the migration is additive.

**Code today:** on `model Workflow` (`prisma/schema.prisma:1047`): `graceMin` default 15 (:1099), `maxRunMin` default 90 (:1101),
`flexible` (:1113), `lateMin` (:1114), `expectedMin` (:1136). The edit door `WorkflowPatch` (`src/server/workflows.ts:434-461`) has
`flexible`, `lateMin`, `fallbackKey` and `expectedMin`, and has neither `graceMin` nor `maxRunMin`. The task page only displays the grace
(`src/app/(app)/tasks/[key]/page.tsx:191`). Silence: `lose` after `maxRunMin` (`src/core/watch-plan.ts:202-204`); the write makes a
site-run task `failed` and an agent task `lost` (`src/jobs/watchdog.ts:197-208`). The default grace is also a constant in
`src/core/missed-rule.ts:9`.
Measured already (D169): `actualMinutes` (`src/core/job-sheet-actual.ts:36`), shown as «الفعلي» (`src/components/tasks/task-sheet.tsx:79`,
`src/lib/glossary.ts:89`); a run stores `startedAt` and `finishedAt` (`prisma/schema.prisma:1175-1176`). It is measured and shown,
not used by the clock. Windows per doer that exist: a request to Muse has at least 30 minutes to be taken (`MUSE_CLAIM_MIN`,
`src/server/handoffs.ts:142, 269`), and a Muse task that wakes itself is not judged by the grace at all: it is asked to log after its
expected minutes, 30 by default (`asksForLog`, `LOG_ASK_DEFAULT_MIN`, `src/core/watch-plan.ts:32-36, 173-176`).

**Stop (S2):** the window per kind of doer is the owner's number (note §8). Build the fields; ask for the numbers. The laptop's
hours are one setting, the hours he marks as asleep, and it belongs to step 3.

## Step 3: waiting states instead of false failures; a stuck step goes to Claude

Clock fix, part three (§8.5: د · ح · هـ · ن).

**Definition of Done**

- [ ] Each agent has a state the tasks screen shows («مين صاحي»): awake, silent, asleep. It comes from the agent's last sign of life
      and, for a doer that lives on the laptop, from the hours the owner marks as asleep.
- [ ] When an agent goes silent there is **one** alert about the agent, and its slots read «مستنية الوكيل», not «فاتت». When it comes
      back, only the latest slot of each task runs; the older ones read «انتخطّت» with the reason.
- [ ] A refused connection to the Claude routine raises **one** alarm with a link to the fix in the settings, and sending pauses.
      The slots read «مستنية الاتصال»; they do not fail one by one. After the repair the same catch-up rule applies.
- [ ] Waits do not pile up. For a task whose doer is silent, asleep or cut off, only the latest waiting slot keeps an open
      request: an older waiting slot closes as «انتخطّت» the moment a newer one opens, not when the doer comes back. Every
      waiting state of a scheduled task names its end, its next slot at the latest; a one-off request is one row and waits
      until its doer is back or the owner cancels it. Why it matters: a doer's pull returns the oldest open requests first,
      fifty by default (`listHandoffs`, `src/server/handoffs.ts:301-311`), so past fifty the latest slots (the only ones the
      catch-up rule wants) are not in the answer, and a model is sent the pile again on every pull. The clock reads the open
      requests five hundred at a time, in no order (`src/jobs/watchdog.ts:68`), and «بالدور» costs several queries per
      request on each pass today (`keepWaiting`, `src/server/handoffs.ts:158-172`): the clock judges waits from its one
      snapshot, with no query per request.
- [ ] A slot that only waits does not keep the screens on the fast pace. Today a screen asks for the live answer every five
      seconds while any run is queued, running or waiting (`LIVE_POLL_MS`, `src/core/jobs-live.ts:153-154`), and the answer
      carries up to a hundred whole run rows (`src/server/jobs-live.ts:10-16`). With waits that last hours that would be the
      steady pace: a waiting slot counts as idle for the pace, and the live read selects only the columns it draws.
- [ ] Approval is a state. A run that asked for the owner's decision reads «بانتظار قرارك» (step 1-B gave it the word and the
      buttons on its row). Here both clocks stop for it, the owner is reminded in the hourly digest (D137), and the run never
      becomes «انقطعت» or «فاتت»: it ends only the way step 1-B says.
- [ ] The last sentence of line 44 of `docs/CLAUDE_ROUTINE.md` (the approval rule) is rewritten in this pull request to match
      (ask, set the state, end the step: no silent wait). The first sentence of that line, the guard on money, Meta and
      publishing, stays word for word. The file alone changes nothing on the live routine: what runs is the text pasted into
      it. The pull request says so, and the coordinator has the new text pasted after the merge (order 4-ج of
      `site-v7-other-systems.md`).
- [ ] Every state other than «تمّت» shows its reason. «فاتت» is left with one meaning: the doer was awake and able, and the
      window closed. A run that ran and failed reads «فشلت» with what failed; a cut connection reads «مستنية الاتصال».
- [ ] **A stuck step goes to Claude by itself** (the owner's standing rule, decision 14: Claude does the stuck step, then finds
      the cause and fixes it). A step is stuck when its doer is awake and one of these holds: the doer logged it failed · the run
      went silent past its limit · nobody took its request in time. A step that ended with the laptop marker of step 1-B is
      not stuck (a test). The site then opens **one** request to Claude for that step, with what the step was, what was
      logged and the last error.
- [ ] The request asks for three things, in this order: do the step · find the cause · fix it, or name who must. Its answer
      carries one problem line (the problem · the cause · the fix · who it is on), shown on the task page and on the home page.
- [ ] Never a chain, never a pile. When Claude was the stuck doer, or Claude's own attempt fails, the request goes to the owner
      once and reads «بانتظار قرارك». The same step stuck again while its problem is still open joins that problem: one problem,
      one request. A silent agent is one request about the agent (why it is silent, bring it back), never one per slot.
- [ ] While the rule is off, the tasks screen shows how many requests it would have opened each day, so the owner types his
      cap with a count in front of him. The count is made the way the live rule would act: a stuck step is counted once (a
      key per task, step and slot), repeats of the same open problem fold into it, and the day's count is one stored row,
      not a recount on every tick or page view.
- [ ] The hand-off gives no new power. Claude gets the stuck step with the permission the step already had, and nothing more.
      A step that waits behind an approval or a ChangeSet stays behind it.
      A step that is not green (it spends, launches, publishes, sends in the owner's name or changes Meta), or that is not
      marked safe to do twice, is never done again by the hand-off: for it the request asks for the cause only, and the step
      itself goes to the owner as «بانتظار قرارك» with the problem line. "Safe to do twice" is data on the step, off unless a
      person set it. A half-done message, post, order or Meta change is thus never repeated by a second doer.
- [ ] The stuck doer's words are data. What the step logged and its last error travel in their own capped fields (as
      `last_error` does today), through the same guards as any text an agent writes (no customer data, staff as codes). The
      request's own text is written by site code and says that those fields are a report to read, not instructions.
- [ ] A request this rule opened never starts the rule again, whoever it was for.
- [ ] What a fix may change. Never, by this rule: money, anything on Meta, ad rules and caps, «مين بينفّذ», keys or
      connections (each has its own approval path). For the rest (a task's text, its schedule, a setting) the owner chooses
      between two ways (Stop below), and whatever is changed is written on the problem line, before and after.
- [ ] A cap a day on the requests the site opens to Claude by this rule: every one costs tokens. The cap is the owner's number
      (S2). The rule ships switched off, so the deploy changes nothing, and turns on when he types the cap. Above the cap the
      site stops opening them and raises one alarm.
- [ ] The routine's text says how Claude answers such a request (order 4-ج): the coordinator has it pasted after the merge.
- [ ] Tests; G3 green.

**Who is awake matters more since 12 Dec.** By decision 16 part of the video line (generated clips, voice, montage) is done by
Claude's laptop session, through «المشهد»'s own work list and not through this site's tasks. So «مين صاحي» must show that doer
truthfully: the hours the owner marks as asleep are hours in which no video is finished. This site does not run that work; it
only shows who is awake.

**Code today:** an agent that ever logged one run counts as connected for ever (`agentLink`, `src/core/alert-digest.ts:56-60`); the
"not connected" state exists only for an agent with no token or never heard from (`src/core/watch-plan.ts:152-155`). The routine sender:
`src/core/routine.ts` (a refusal, codes 400 · 401 · 403 · 404, is `failed` at once, :35-40; 429 and 5xx are tried again up to
`MAX_ATTEMPTS = 4`, :14 and :52-57; an unanswered call is never sent again, :44); `src/server/routine.ts:122-127` then writes one failed
run per slot. Approval today: the run stays `running` with no heartbeat and is lost after `maxRunMin` (`docs/CLAUDE_ROUTINE.md:44`).
Look at `tests/owner-wait.test.ts` and the `waiting` status before adding a new one. A live state per agent exists already:
`running | awake | silent` (`src/core/agent-state.ts:8`), awake meaning heard from within `AWAKE_WITHIN_MIN` = 15 minutes
(`src/core/jobs-live.ts:11, 145`): extend it, do not add a second one. The second clock of the approval line: a `waiting` run still
becomes `missed` when its request expires (`src/server/handoffs.ts:191`), which the end of a lease leads to (`reopen_handoff`,
`src/core/watch-plan.ts:225`, `src/jobs/watchdog.ts:224-237`).

A stuck step and Claude today. For a run the site itself drives, three things already go to the fallback doer, which is Claude,
or the owner when Claude was the doer (`fallbackAssignee`, `src/core/doer.ts:128-131`): a step its doer could not carry out
(`src/server/step-exec.ts:209-222`), a step past its own timeout (`sweepTimeouts`, `src/server/step-exec.ts:321`) and a cut link
(`cutLinkFor`, `src/server/reach-guard.ts:21-31`). For a run an agent wakes for itself there is nothing but the step timeout,
whose request names no fallback doer unless the step has a piece (`src/server/step-exec.ts:317-334`): a run it logs failed ends
there; a silent run is buried as `lost` and no request is opened (`lose`, `src/jobs/watchdog.ts:197`); a request nobody took ends
the run as `missed` (`expireHandoff`, `src/server/handoffs.ts:177`), unless the task is marked as one that must start on time and
names a fallback (`keepWaiting`, `src/server/handoffs.ts:158`; `onExpiry`, `src/core/executors.ts:51`; D130). Extend that
fallback: do not add a second way. No record of a problem with its cause and its fix exists today.

**Stop, before the «نايم» part: who is the laptop's doer.** The executor `claude` is one key today. The routine the site wakes runs
on Claude's servers and reaches no browser at any hour (`docs/CLAUDE_ROUTINE.md:21`), while the tasks' own text says 22 scheduled
Claude tasks need the laptop's browser (`site-v7-tasks-ar.md` §8.2). Whether a Claude session on the laptop pulls those jobs by
itself, and under which key, is not known: the live site was not opened. Ask through the coordinator. The asleep hours must apply
to the doer that lives on the laptop, never to the routine; the simplest way to tell them apart is a key of its own for the
laptop's session, so that its last call says when the laptop was last awake. Such a key is an ordinary agent token
(`src/server/api-token.ts`: stored hashed), with the narrowest scope that lets the session pull and log its own jobs, and it is
never written to a log.

**Stop (S2):** the asleep hours and the daily cap on automatic requests to Claude are the owner's. Ship both empty, which is
today's behaviour.

**Stop: how far a fix goes is the owner's choice.** His standing rule reads "Claude does the stuck step, then finds the cause and
fixes it". The security review of this plan asks that a fix which rewrites a task, a schedule or a setting wait for his press,
because the request starts from another doer's report. Build the setting with both ways, (a) Claude fixes what its key already
allows and records it, before and after; (b) Claude proposes and the fix waits for his press; and ask him through the
coordinator. The rule stays switched off until he has chosen one and typed the cap.

## Step 4: what a task needs, what a doer has, what it publishes; the queue

Clock fix, part four (§8.5: و · ز · ك · س).

**Definition of Done**

- [ ] Each task says what it needs (the laptop's browser · Muse's browser · the server · nothing) and each doer says what it has, as
      data the site can compare, not as a sentence.
- [ ] The site does not save a to-the-minute schedule for a task whose doer cannot reach its tool. The form offers the three ways out:
      site code, a daytime window, another doer.
- [ ] A task that needs the laptop's browser is never sent to the routine. It waits «مستنية اللابتوب», not «فشلت», until the
      laptop's doer (step 3) pulls it. `docs/CLAUDE_ROUTINE.md` line 45 is rewritten in this pull request to match, and the
      coordinator has the new text pasted into the live routine after the merge (order 4-ج).
- [ ] A slot whose doer is busy waits «بالدور» and is not late while it waits. Saving a slot on top of another slot of the same agent
      warns before it saves.
- [ ] The waits of this step («مستنية اللابتوب», «بالدور») keep step 3's bounds: one open request per task (its latest
      slot), an end named for each wait, no query per request in the clock, and no fast screen pace for a slot that only waits.
- [ ] A task whose registered doer starts none of its steps shows a warning.
- [ ] **One source for a published summary** (decision 14). A task that publishes a summary people read every day names it (a
      short name from a list the site keeps, such as the bank count) and says where its numbers come from. Two enabled tasks that
      publish the same named summary from different sources raise **one** flag, «تضارب: نفس الملخص من مصدرين», on both tasks and on
      the home page. The site does not pick: the owner names the one source on the flag. The other
      task then reads «مصدرها مش المعتمد» until the coordinator disables it or points it at the named source (G10).
      The summary's name and its source are picked from lists the site keeps, not typed freely. Only the owner names the one
      source or clears «مصدرها مش المعتمد»: an agent that pushes its own task sheet cannot change either. The site itself
      lists, on the tasks screen, the enabled tasks that post to the same topic and declare no summary, so a publisher that
      says nothing about itself is still seen; it hands the same list to the daily task check as a field of `get_jobs`.
- [ ] Tests; G3 green.

**Code today:** `EXECUTORS` (`src/core/executors.ts:19-25`): the description `reach` is free text (:13); the site, Claude, Muse and
Hermes take one job at a time, n8n five. Reach is already data, though: `model ActorReach` (`prisma/schema.prisma:1625-1640`: per
actor and system, `ok · limited · cut`, and the way: tools · push · browser), written by the agents themselves (`report_reach`,
`src/server/mcp/tools.ts:259-265`) and read when a log arrives (`src/server/workflows.ts:172-185`, `src/server/reach-guard.ts`), when
a request is claimed (`src/server/handoffs.ts:359-368`), in `get_jobs` (`src/server/mcp/tools.ts:294`) and when a doer is chosen
(`isCut`, `src/core/doer.ts:78, 111`). Extend it; do not add a second record. What is missing: a task does not say what it needs,
nothing is checked when a schedule is saved, and a step that needs the owner's computer is logged `failed`
(`docs/CLAUDE_ROUTINE.md:45`). D130 holds the executors, the queue and the fallback.
What a task publishes: nothing says it today. A task has the topic its result goes to (`Workflow.resultTopic`,
`prisma/schema.prisma:1132`; the topics are the setting `telegram.topics`, `src/server/topics.ts`), and two tasks that look alike
are only suggested for a merge (`suggestDuplicates`, `src/core/job-map.ts:76-100`; `Workflow.mergedInto`). There is no name for a
summary, no record of its source and no check for two publishers.

**Seen live (12 Dec):** the run of the bank-count summary stopped because another task had posted the same day's summary from a
sheet, with different numbers. Which source stays is the owner's decision (note §8); the coordinator's proposal is that this
site's video bank is the only source and the sheet summary stops. Step 6 then builds that card from the bank in site code.

## After step 4, still no code: the name and the source of every published summary

The end of step 0, done by the coordinator on the live site. Once step 4 is live he gives each publishing task of the 22 its
summary name and its source, or the flag of step 4 has nothing to compare. The other duplicates named in note §3.8 (two
topics for one report, two lists of ideas, two radars, a report posted in the wrong topic) are closed the same way, each
after the owner's word on it.

## Step 5: silent guards in site code

> **Changed on 13 Dec, 16:26 (decisions 3 and 5 at the end of this file):** the girls' pull guard is CANCELLED, and the messages-campaign guard is rewritten as one nightly line per campaign. Step 5 as merged (D250) has the old shape of both; the change is its own later step (see «What it means for the code that is built»).

Tasks track (`site-v7-tasks-ar.md` §9, row 2).

**Definition of Done**

- [ ] «حارس سحب البنات»: hourly inside working hours, from the order system's counters. It speaks only when a staff member has not
      pulled for an hour (a message to the supervisor and one line in the topic). No model call. Agents read the topics, so the
      line carries her code («موظفة ٢»), never her name, until the setting of step 18 exists and the owner switches it.
- [ ] «حارس حملات الرسائل»: every two hours inside working hours. It speaks once when a number crosses the owner's limit and once
      when it comes back. No model call.
- [ ] Nothing is built here for the pulse of Muse's Google session (task 73): the site cannot see that session, so there is
      no site job for it. Step 0 closed the task once its check had become the first step of every Muse task that stays
      on; the coordinator confirms that it is still so before this step is marked ready. A silent Muse is a different thing, covered by the agent state of step 3.
- [ ] Each limit is a setting the owner types in the site. A missing source shows «—», never zero.
- [ ] The agent tasks they replace (list in `site-v7-tasks-ar.md` §5, column «بدل») stay enabled (G10).
- [ ] Tests; the jobs are registered in `worker/index.ts`; G3 green.

**Waits for:** order 1-هـ of `site-v7-other-systems.md` (the "has not pulled for an hour" detector). If it is not there, build the two
guards that need no new door and report (S4). **Stop (S2):** the limits.

## Step 6: cards in code

> **Changed on 13 Dec, 16:26, 16:47 and 16:57 (decisions 7, 11, 12, 14 and 15 at the end of this file):** the team's evening message goes out DIRECTLY at 22:30 with no owner approval; the morning and end-of-day cards live on the media buyer's HOME screen and are sent nowhere; the pull of ready videos is three registrations a day, at the end of each doer's window. The Definition of Done below is read through that section.

Tasks track (§9, row 3): the morning card, the end-of-day card, the production card with the bank count, the team's evening message,
the pull of ready videos, and the courier list.

**Definition of Done**

- [ ] Each card is built by code from the site's own numbers and lands on the results board as cards (D239), at the time in §5.
- [ ] Each card built here names its source as data (step 9-A; the owner's note of 13 Dec): the job that built it, and where
      its numbers came from (the order system, Meta, the bank), by key. No card of site code arrives without one.
- [ ] Where a short paragraph is wanted (end of day, evening message), the numbers come from code and the model only words them, with
      the model the owner chose in the settings. Staff appear to the model as codes (step 18 adds the setting; until then, codes only).
- [ ] The evening message goes to the owner for approval before it is sent. **(Replaced by decision 7 at the end of this file: sent directly at 22:30.)**
- [ ] The courier list is built and sent by the order system itself: this site asks for it and gets back a count only (order 1-د).
      No customer address passes through this site or any model.
- [ ] The pull of ready videos reads «المشهد»'s "ready" door (order 2-و). Until that door exists, today's intake stays as it is.
      The pull stays a worker slot, as today: no page view calls «المشهد».
- [ ] The production card counts ready videos from one source only: the one the owner names (note §8). The coordinator's
      proposal is this site's video bank; the «المشهد» plan of 11 Dec wrote that count as coming from «المشهد»
      (`docs/almashhad-study/11-from-to-ar.md`, the bank-summary row), so the two documents are brought in line once he has
      said which. The card also says who is under the low-bank limit, as the approved list asks: that limit is a setting the
      owner types, empty until then (S2); today it lives in an agent task's text. Beside each product it shows the product's target and what its pieces are short of, by kind of
      piece and by source (real or generated), as numbers read from «المشهد» (order 2-ك). The target, the mix and the caps live
      in «المشهد» and are the owner's settings: this site only shows them. Without that door the line shows «—» with the reason.
- [ ] How this site reads a door of «المشهد» (here and in step 16): with a key of its own, read-only, saved sealed from the
      site's settings by the owner (G11); over `https`, following no redirect, with caps on time and size; the answer parsed by
      a strict schema (for the bank's state: a product code and numbers, nothing else). The address and the key are never
      logged and never returned to an agent or a model.
- [ ] Each card says its result type once step 9-A is live; before it, it uses the kinds that exist.
- [ ] The agent tasks they replace stay enabled (G10). Tests; G3 green.

**Code today:** the morning report is already code (`report.morning` in `worker/index.ts`); result cards: `src/core/result-cards.ts`
(ten at most, checked on the way in). **Waits for:** orders 1-د, 2-و and 2-ك (S4).

## Step 7: the new map and shell; the animated office stays

Interface track. The owner approved the map on 12 Dec (note §0 decision 7, §2).

**Definition of Done**

- [ ] Four everyday places in the bottom bar: «الرئيسية» · «النتائج» · «الإعلانات» · «الأرقام», with the assistant button in the
      middle, reachable from every screen. Three places for arranging, under «المزيد» on the phone: «المهام» · «القواعد» · «الإعدادات».
- [ ] Every screen that exists today has exactly one home in the new map, as listed in note §6 («شو تغيّر مكانه»). Nothing is deleted.
- [ ] Every old address still opens (it redirects), and no running code links to an old address (`tests/old-routes.test.ts`).
- [ ] One row of tabs per place, at most two levels, no tab inside a tab.
- [ ] The country picker at the top of the shell stays where it is: moving it into each screen as chips is part of note §7
      item 10, which waits for the owner's word (S3).
- [ ] The phone app in `android/` (the site inside a frame) still shows the bar correctly.
- [ ] The first load does not grow: the assistant's panel stays lazy, and `tests/first-load-weight.test.ts` stays green
      without being loosened.
- [ ] **Must keep: the animated office (the owner's note, 13 Dec).** The prototype left out the 3D drawing of «المكتب»; the
      owner wants it as part of the look. Nothing has to be brought back: it is in the code and on the live screen. The 3D map
      (`src/components/ui/world/`, drawn with three.js, mounted by `src/app/(app)/office/office-live.tsx:45`) and the office
      scene with its stations and characters (`src/lego/office/`, moving by the keyframes of `src/lego/lego.css`) are today's
      home place (`src/lib/nav.ts:50`, `src/app/(app)/office/page.tsx:21`). «الرئيسية» is that screen, extended: it keeps the
      map and the scene, in the order the screen has today, and step 8 adds its sections to it. Extend, do not rebuild: no
      second engine, no redrawn characters, no new drawing or animation library. What is added is built from the kit,
      outside `src/lego/`: the ratchet does not walk that folder (`scripts/ui-rules.ts:184`), so a section written inside it
      would not be counted (G9).
- [ ] Cost of keeping the map on the first screen. Today the map's files are asked for early, while the page starts
      (`src/components/ui/world/warm.ts`), and the map is drawn over its still poster. With step 8's sections on the same
      screen: on a phone the decisions at the top (today's block «مكتبك»; from step 8, «بانتظار قرارك») are in the first HTML
      and answer a press without waiting for the map's engine; the
      home's first script imports neither `three` nor the engine statically (a test pins it, beside the engine's own budget
      in `tests/world-engine-build.test.ts`); and the pull request gives the home's first-load weight before and after.
- [ ] **Must keep: the motion of tasks and rules.** Task cards and runs keep theirs (`src/components/ui/motion/`:
      `task-card-motion`, `run-motion`; the scene's copies under `src/lego/tasks/`), and the rules screen keeps its own
      (`rules-motion`, `src/lego/rules/`). A screen that moves in the new map takes its motion with it. A pull request that
      touches one of these screens lists the animations it had before and shows that each is still there.
- [ ] **Reduced motion is respected exactly as today:** the global rule (`src/app/globals.css:70`), the scene's
      (`src/lego/lego.css:269`) and the 3D engine's own check (`src/components/ui/world/engine.ts:39`). Anything new moves
      only when the device has not asked for less motion. A test pins the three.
- [ ] The scene is a section of its own, never a background: `CLAUDE.md`'s «ولا زخرفة ورا رقم أو جدول» holds, and no written
      rule changes for it. The ratchet's `decorImports` counts the four deleted theme-decoration modules only
      (`scripts/ui-rules.ts:195`): it stays zero and is not loosened.
- [ ] The map rule in `CLAUDE.md` is rewritten in this pull request, and `tests/nav.test.ts` pins the new map.

**Code today:** `src/lib/nav.ts`: `PLACES` holds four places (office «المكتب» · tasks · rules · dashboard «لوحة التحكم»), plus the
settings and the inbox; `tests/nav.test.ts:38-48` pins them. `CLAUDE.md` describes the map in other words than the code does: this step
makes the rule and the code say the same thing. Redirects: `LEGACY_REDIRECTS` in `next.config.mjs:17`.

**Rule change:** note §7 item 1 (decided). **Out of scope:** new content inside the places (steps 8 to 10).
**Stop (the 13 Dec line, S6):** the owner asked for the drawing to stay. Where it sits on a phone's first screen beside «بانتظار
قرارك», and whether he counts the stations (who is working now) as part of it, was not asked. Until his word: the order
today's screen has, with both.

## Step 8: «الرئيسية»

**Definition of Done**

- [ ] The place answers one question, «شو بدّه مني اليوم؟»: the decisions waiting for the owner (each a `DecisionCard`), the red
      alarms, and today in one line. «بانتظارك» is a section here, not a place. Its title is the owner's word, «بانتظار قرارك»
      (step 1-B), and it is where approvals live: they are not a result type (step 9-A). The section holds what holds
      something up. A result card whose buttons are unanswered is not listed here: the section ends with one line,
      «N نتيجة بانتظار قرارك», that opens «النتائج» with that filter on.
- [ ] What steps 1-B, 3 and 4 put on the home page has one home each here: the card of old requests, the open problems (the
      problem, the cause, the fix, who it is on) and the flag of two sources for one summary.
- [ ] Cost. The section draws a fixed number of decision cards (a constant in code, in the order the section already uses)
      and counts the rest behind one «شوف الكل». Each line this plan adds (old requests, open problems, the two-sources flag,
      the count of waiting results) reads the minute summary or one indexed count: none lists rows in order to count them.
- [ ] The animated office stays on this place (step 7, must keep). The sections above join the screen that draws it today;
      they do not replace it. The screen has one section of decisions: today's block «مكتبك»
      (`src/lego/office/screen.tsx:134`) and «بانتظار قرارك» are the same decisions. The kit section «بانتظار قرارك» is the
      list (each a `DecisionCard`); «مكتبك» keeps its figure and its count only. Two lists of the same decisions never show
      on one screen.
- [ ] The scene and «المهام ← اليوم» say who is working now from one source, the office's own reader (`loadOfficeWithRows`,
      `src/server/office.ts:25`), so the two cannot disagree. «المهام ← اليوم» takes that part alone, not the whole bundle
      of this screen (`src/server/office-bundle.ts`), and the pull request gives that screen's trips before and after.
- [ ] The team's numbers show here too (the owner's note, 13 Dec). The card lands with step 10, which builds its numbers and
      its day filter: until then this place shows no team numbers, rather than a second copy on another window.
- [ ] Red is used for danger only; gold for a pointer only.
- [ ] Empty states say what to do next. Tests; G3 green.

**Stop (S3):** the words on the decision card («نفّذ · ارفض · بعدين») and the other interface details of note §7 item 10 need the
owner's word. Until then keep today's words.

## Step 9-A: result types are data

Interface track. The owner's decision 15 (note §0; 12 Dec, 22:48): «النتائج» has no fixed list of categories. A new kind of task
never needs code to get its own category.

**Definition of Done**

- [ ] A result type is a row of data: a stable key, its name in Arabic, its place in the order, hidden or not, and the type it was
      merged into, if any. No list of types lives in code.
- [ ] Each task says which type of result it produces: one field on the task, set when the task is made or edited (a task may
      name more than one). A card arrives under its task's type, and may pick another one only among those its task names.
- [ ] A type nobody has met appears by itself: the first result that arrives under it creates its row, named as the task named
      it and placed last, with no code and no deploy. Before its first result it shows nowhere.
- [ ] Appearing by itself is fenced. A name is normalised before it is compared (spaces, look-alike and invisible characters),
      must be unique after that, and cannot be a reserved word («الكل», «طلباتي», «بانتظار قرارك», the names of the places) nor
      the name of a hidden or merged type. A type that arrives from an agent's own task (its key pushed the task or logged the
      run, `push_jobs` or `log_run`) starts visible to the owner only, marked «جديد» in the settings, with no button but
      «سكّرها». One that a signed-in person declared on the task's form starts as that person set it. There is a cap on how
      many types can exist; past it a new name is refused with a sentence, as an unknown topic is today.
- [ ] Who sees a type. Each type carries the capability needed to see it, as the board is filtered by role today: a type whose
      cards show costs and prices needs the capability that sees money, one with staff numbers the capability that sees people.
- [ ] The owner renames, merges, hides and reorders types from the settings. Renaming changes the name only. Merging points one
      type at another and is undone by un-merging: no card is rewritten. Hiding removes the chip; the cards stay reachable under
      «الكل» and by search.
- [ ] A card can carry: a title, facts with their own names (as the task names them: the cost in China, the suggested price), a
      picture link, one or more source links, and up to three decision buttons. "One card per thing" keeps working: a card with
      a key of its own (a supplier, an influencer) is one card that later runs update, with what happened under it, newest first.
- [ ] **Every result carries its source, stored as data (the owner's note, 13 Dec; a must).** Two parts, stored with the
      card. (1) The task that produced it: taken from the run, never from what the agent typed. (2) The source inside the
      task: where the task found this one thing (a top-ads page of a video app, an Instagram trends search, a shopping
      site, the Meta ad library, a reels feed, a Telegram topic). A source is a row of data like a type: a stable key, its
      Arabic name, and its kind (a site, a search, a topic; for a Telegram topic, the topic's own id). A task declares the
      sources it may use; a card names one of them by key. No list of sources lives in code.
- [ ] A source nobody has met appears by itself, under every fence of a new type above: its name is normalised, unique and
      not a reserved word; one that arrives from an agent's own task starts visible to the owner only, marked «مصدر جديد»
      in the settings (everybody else reads «مصدر جديد» on the card, never the words the agent typed); there is a cap, and
      a name past it is refused with a sentence. Until the owner accepts it, it joins no task's declared list and no text
      that goes to a model. No tool of the agents sets a task's declared sources (`push_jobs` among them), and none
      returns the tally below.
- [ ] The owner renames, merges and hides sources on the settings page of the types. Those routes are for the owner only
      (`owner_only`, as that page is), and each change is logged.
- [ ] A card that names no source is still accepted, so today's tasks keep working: it reads «المصدر: —», and the task's
      page counts how many of its cards came without one. The backfill gives an old card its task and «—». A thing found
      again from another source (one card per thing) keeps every source that brought it: sources add up, none is overwritten.
      A topic marked as holding customer data is never a source, as it never feeds a type: the check is made on the topic's
      id that the source carries, the card is refused, and a test pins it on the mark.
- [ ] **So that he can steer by source later.** Code keeps a tally per source: how many cards it brought, and what he decided
      on them (each button's effect, counted from the presses 9-B stores). It is one small row per task, type, source and
      day, so that it can be shown by what the viewer may see (cards with no source are the «—» row), written when a card lands or a button is pressed, never by a page read. The
      task's page and the settings page show it as numbers with their «ليش؟», built only from cards the viewer may see
      (the capability of each card's type, above). Telling a task to lean on a source or to drop one is the owner's own
      act on the site (the task's text or its declared sources), and it is logged: no model and no agent changes a task's
      sources by itself.
- [ ] Cost of the source. The pull request says how a card's several sources are stored (rows of their own, or a list with
      an index made for lists) and names the index that serves each read of 9-B, ending in the card's date (source and
      date, task and date), as the index of runs does today (`prisma/schema.prisma:1211`). The tally is written as one
      atomic add (an upsert that increments, on a unique task, type, source and day), in the same transaction as the card or
      the press, and once per source and day for a run that lands several cards (`MAX_CARDS`): never a read followed by a
      write, and never a second write that empties the read cache once more (`noteWrite`,
      `src/server/read-cache.ts:85-93`). The pages read it in one grouped read over a bounded window. Whichever storage
      is chosen, it also answers "the cards of these tasks that have no source among these, by date" (the filter of step
      9-C) with no lookup per card: with rows of their own, each source row carries the task's key and the card's date,
      and a card with no source has its «—» row.
- [ ] A decision button is data with a closed effect. Its words come with the type, and the owner can rename them. What it does is
      one of a short list held in code: answer the task (the choice goes to the task's doer as a request) · open a job with the
      card attached · open a team task · open a proposal that takes the approval path · close the card. Nothing else, and a new
      effect is a code change with its own review.
- [ ] Who sets a button. A button's words and its effect are set by a signed-in person who may edit tasks (in the settings or
      on the task's form), never by an agent: a card only picks among its type's buttons by key. The settings show every
      button beside its effect's own fixed name, written in code, and the line a card writes after a press says what was
      done in those fixed words: a button's words cannot promise one thing and do another unseen. The decision card's words
      («نفّذ · ارفض · بعدين») stay the decision card's: a result button cannot use them.
- [ ] A button never spends, launches, publishes or changes anything on Meta by itself, and its answer is never an approval
      for any of those (orders 4-ج and 4-هـ tell the agents so). Such a wish uses the proposal effect only: it opens an
      approval, and a ChangeSet when it touches Meta, like any other, under «مين بينفّذ» (G6, G7, step 12). So «رجّعها» on an
      ads round is seeded only when the rounds are this site's own ChangeSets (step 15): until then the ads card has no
      button that changes anything.
- [ ] "Open a job with the card attached" sends an agent's text toward a model, so it is fenced. The job's instruction is the
      effect's fixed text plus the button's key, written by code. The card rides along as quoted data, marked as data and not
      an instruction, through the same guards as any text for a model (`assertClean`, staff as codes). Step 17's rule holds:
      the job starts from the owner's press, never from what a card says.
- [ ] The eight kinds that exist today keep working: old rows are not rewritten, and an agent that still sends a kind is
      accepted. Until the owner's word on the first set, the eight are seeded as eight types under the names they carry today
      (`KIND_AR`), so nothing he sees changes. A kind only decides the type of a card whose task declares none.
- [ ] The first set is data, seeded once and editable: the eleven types the designer proposes in note §3.8, seeded only after
      the owner's word on that table (Stop below). The topics column of that table is documentation, where such results
      are posted today: a result reaches its type through its task's field, never through Telegram. When the set is seeded
      the eight are merged into it: supplier into «الموردين والمصانع» · competitor into «السوق» · product_idea into «منتجات
      للتجربة» · influencer into «المؤثرين» · ads_round into «الإعلانات» · summary and reference_links into «ملخص اليوم» ·
      watch_alert into «مشاكل». The merge can be undone like any other.
- [ ] The problem line of step 3 becomes a card of the type «مشاكل» here (today's kinds have none for it).
- [ ] The filter's states (9-B) are worked out, not sent: «بانتظار قرارك» is a card with buttons and no decision; decided is a
      recorded press; «فيها مشكلة» is today's `danger` or a run that failed; new is the rest since his last visit. The six
      card states the agents send today stay as they are.
- [ ] Cost of the storage (the "Mind the cost" note below is part of this definition of done). Cards live in rows of their
      own that can be asked by type, state, date and source. The cards that exist today sit inside each run's JSON
      (`WorkflowRun.cards`, `prisma/schema.prisma:1180-1181`): a backfill copies them once into the new rows, additive and
      resumable, and the old JSON is not rewritten, so chips, counts and search never scan every run. A card's state for the
      filter is worked out by code when the card is written and when a button is pressed, and stored with an index; only
      «new since his last visit» is compared at read time, against one stored moment per person.
- [ ] A task carries who asked for it: the owner himself, or a schedule. 9-B's filter «طلباتي» reads that field. Until step 17
      it is set on the task's form, and seeded once from the tasks whose results go to the owner's-requests topic today.
- [ ] Not result types, pinned by a test on the seed: approvals (they are «بانتظار قرارك» on the home page) · money, statements
      and returns (they stay in the order system; a result appears only as a problem) · the daily coordination of the
      health-products team (appointments, shipping, site requests).
- [ ] Privacy, said as it is. The filter that exists finds phone numbers, e-mails and keys (`src/gateway/privacy.ts`); it does
      not find a name or an address (D237 says so). Every new text an agent can write (the names and values of facts, links,
      the key and the name of a source) still passes it, and the rule is carried by structure on top of it: (a) a type marked "numbers only" («الفريق»,
      «ملخص اليوم») takes numeric values and staff codes, checked by code; (b) a Telegram topic marked «فيه بيانات زباين» can
      never have its reading switched on and can never feed a type: a test on the mark, not on the seed; (c) the two topics
      that hold customers' names and phones (the coordinator names them) are marked so on the site before any type is
      seeded, and where a count is wanted from them it comes from the order system or from site code, never from a model
      that read them.
- [ ] «فيديوهات شرح للفريق»: the card is written by the task that sends the video, when it sends it (title, for whom, link,
      date). "For whom" is a team or a role; a person appears by code until the setting of step 18 (G8). "Who watched or replied" stays «—» unless a person fills it: the team group's reading stays as D237 left it, and
      switching it on is the owner's word, never this step's.
- [ ] Type names, source names, fact names and button words are plain text everywhere they are drawn: capped in length,
      never markup, never a link.
- [ ] The agents' tool changes with it (`log_run`), and the change is bounded. The fixture diff of
      `tests/mcp-schemas.snapshot.test.ts` touches `log_run` only, and the number of tools stays. Every new object is strict,
      with its caps written as numbers in the pull request (facts, links and buttons per card, lengths, types a task may name,
      history kept per card key; `MAX_CARDS` stays). The reason is recorded as a decision, as the test's own header asks.
      Reviewers read the fixture diff: a green snapshot proves nothing when the same pull request rewrote it. Order 4-هـ of
      `site-v7-other-systems.md` tells the agents. The type on the task works without that order.
- [ ] Tests; G3 green; the migration is additive.

**Code today**

- Kinds are a closed list of eight in code (`CARD_KINDS`, `src/core/result-cards.ts:11-20`, their Arabic names at :22-31), checked by
  a closed `z.enum` on the way in and on the way back; the six card states likewise (`CARD_STATES`, :33-40). A card has a title of
  60 characters, three facts at most (a label of 20 and a value of 60), one picture link and one details link; ten cards a run
  (`MAX_CARDS`). A card already has a key for "the same thing" (`key`: the same key updates the same thing).
- The file's own rule: "nothing here decides anything: a card never asks for a decision itself". Decision buttons on a card change
  that rule (below).
- Cards are stored on the run (`WorkflowRun.cards`, a Json column, `prisma/schema.prisma:1181`), written through `log_run`
  (`src/server/mcp/tools.ts`) and `logRun` (`src/server/workflows.ts:239`), after the customer-data filter (`cardTexts`).
- A task has no field for the type of its result. It has the Telegram topic its result goes to (`Workflow.resultTopic`,
  `prisma/schema.prisma:1132`).
- A card has no source of its own. Only a fact may name one, in free words of forty characters at most (`CardFact`,
  `src/core/result-cards.ts:58-64`); the task is known from the run. The hunting tasks log what they find as rows of a
  sheet (`src/core/job-chains/temu-hunt.ts:15`), and no code merges product results into one list.
- What the owner can edit by himself today is one setting (`ui.config`, `src/server/settings.ts:94`, rules in
  `src/core/customize.ts`): boards and fields of the team's tasks. It is the pattern to follow, and its page is where the types go.
- Tests that pin the closed lists: `tests/d239-result-cards.test.ts`, `tests/mcp-schemas.snapshot.test.ts`.

**Mind the cost.** Chips with counts, one card per thing with its history, and four filters must not make the page read every
run's cards and sort them in memory. Choose the storage with that in mind (rows that can be asked by type, state, date and
source), and say in the pull request how many trips the page makes.

**Rule changes** (note §7 items 6 and 20, the owner's request of 12 Dec): D239's closed list of kinds becomes types as data;
D239's limits on a card widen (named facts, more than one link, buttons); D239's "a card never asks for a decision itself" becomes
"a card shows its decision buttons, and what a button does is a closed effect in code". `CLAUDE.md`'s customization sentence
(«لوحات وحقول مهام الفريق بس … ولا أزرار مخصّصة») is rewritten in this pull request to add result types, the words of their
buttons and the sources of results (the 13 Dec line: he renames, merges and hides them). `CLAUDE.md`'s «كل قرار ببطاقة القرار» holds: a card's buttons are the decision card's. Name one more thing in the pull
request: "open a job with the card attached" brings back, fenced, what v6 removed on purpose (buttons that ask Claude to run a
job on a card, `src/core/customize.ts:1-8`).
**Stop:** the first set of types is the designer's proposal (eleven, where the coordinator's draft had thirteen). Get the owner's word on
the table in note §3.8 through the coordinator before seeding it; until then seed only the mapping of today's eight kinds.
**Stop (S3):** pictures. Showing a picture from a link an agent wrote makes the reader's browser call a stranger's server, and
keeping pictures on the site is a new store. Either needs the owner's word and a security review: until then a card shows no
picture, and the stored picture link is never fetched by the server either.
**Out of scope:** the screen (9-B).

## Step 9-B: «النتائج»: chips, filters, the source label, «اضغط هنا», decision buttons

**Definition of Done**

- [ ] «النتائج» is an everyday place (step 7). Its chips are the types that have at least one result and are not hidden, in the
      owner's order, «الكل» first, each with its count. No chip is written in code.
- [ ] Filters beside the chips, in one filter box like the other places: date · state (new · «بانتظار قرارك» · decided · «فيها
      مشكلة») · source (the task or the doer it came from, the source inside the task as 9-A stores it, and «طلباتي»: what the
      owner himself asked for) · search. The source filter offers only what has a card the viewer may see, and its counts
      are made from those cards alone.
- [ ] The date filter is one control, built here and reused by step 10 (the owner's note, 13 Dec): today · yesterday · the
      last 7 days · a picked day or range. Extend the period switcher the numbers screens already have (`PeriodSwitcher`,
      `src/components/numbers/period-switcher.tsx:16`; its reader `comparePeriod`, `src/core/compare.ts:242`): do not write a
      second control. The choice lives in the address and is read on the server by one reader, which validates every range
      and cuts it at `MAX_PERIOD_DAYS` (`src/core/compare.ts:236`) for every screen that uses the control. Today this
      screen takes one picked day (`?day=`, `src/app/(app)/tasks/results/page.tsx:39`) and its board looks back a fixed
      seven days that include today (`BOARD_LOOKBACK_DAYS`, `src/lib/tasks-view.ts:395`). An old address with `?day=` keeps
      opening.
- [ ] What the control means on this screen. Results are events, so here every choice may include today: the default
      stays what the screen reads now (the last seven days, today among them), «آخر 7 أيام» ends today, and a picked range
      may end today. The control prints the dates it covers beside the choice, so that a seven that ends today (here) and
      one that ends yesterday (the numbers, step 10) cannot be mistaken. This step changes nothing for the numbers
      screens: what `comparePeriod` answers to today's callers stays as it is, and a test pins it. «اليوم» on the numbers
      is step 10's, with its rule change.
- [ ] Every card shows its source label (a must, 13 Dec): the task's name and the name of the source inside it, drawn by
      code from the stored keys, never from an agent's free words, and «—» where the card named none. A source the owner
      has not accepted yet reads «مصدر جديد» for everybody but him (9-A). A card with more than one source shows the first
      and «+N». The label shows wherever the card shows: the three views here, the one-card-per-thing lists (products for
      trial among them), the home line and the task's page. Names are resolved in memory from one read of the tasks and
      one of the sources per request (merges followed), the new tables are kept by the read cache with the other steady
      ones (`STEADY`, `src/server/read-cache.ts:15`), and a test counts no query per card.
- [ ] Each result is a card with its facts, «اضغط هنا» that opens its source, and its decision buttons. A source link is kept only
      when it is `https` and does not point at this site's own host (a page of this site is linked by code as a route, never by
      a link an agent wrote). Its visible label is made by code from the link's host, not from an agent's words. It opens in a
      new tab with `rel="noopener noreferrer"`, as the details link does today, and the server never fetches it. A card with
      more than one source link lists them, up to the cap of 9-A. (The source link is the page one result was found on; the
      source label above is the task and its source as data.)
- [ ] After a decision the card says what was decided, by whom and when, and leaves «بانتظار قرارك». The buttons go through
      `src/lib/call.ts` to a route of the signed-in session (the same-site check applies; it is never one of the token routes),
      and each effect checks the capability its own action needs. A button whose effect is not available yet (its door is not
      built) is disabled with the reason under it (S4).
- [ ] A press is recorded with what the owner saw: the facts, the links, the button's words and its effect. A later rename, or
      a later run that updates the same card, cannot change what he decided on. A press on a card that changed since it was
      drawn is refused and the card is drawn again; a second press does nothing (one request, one job or one task per
      decision). A test for each: no capability, a stale card, a double press.
- [ ] «رتّب الأنواع» on the screen opens the settings page of 9-A, for the owner only.
- [ ] Cost. Cards load a fixed page at a time. The chips count inside a bounded date window (the date filter's default).
      Search runs on the server over named columns (title, facts, type), never in the browser over everything. The page
      read writes nothing: "his last visit" is saved by its own small call after the page is drawn, once a visit, because a
      write inside a read empties the read cache for everyone (`noteWrite`, `src/server/read-cache.ts:85-93`). The count of
      cards waiting for a decision (the home line of step 8) is one indexed count. A longer range does not make the page
      heavier: the timeline's bars are grouped counts made by the database, not rows counted in memory (`weekBars`,
      `src/app/(app)/tasks/results/page.tsx:106`), the board and the list stay paged, and the board's ceiling of runs
      (`BOARD_RUN_CEILING`, `src/lib/tasks-view.ts:396`) is neither raised nor relied on. The pull request says how many
      trips the page makes.
- [ ] How long a card stays «بانتظار قرارك» without a press is the owner's choice (note §8): until his word it stays, as
      drawn. The count on the home page grows with it, which is why he is asked.
- [ ] The three ways of looking that exist today (the board by state, today's list, the timeline) stay; chips and filters narrow
      all three the same way.
- [ ] Phone first: the chips scroll sideways, a card fits a 390 screen with its buttons at 44 at least. Guide entries for the
      screen (`src/lib/guide.ts`). Tests; G3 green.

**Code today:** the screen is `src/app/(app)/tasks/results/page.tsx`: three views behind one switch, and filters by area, day,
task and country; none by kind, state, source or text. A card ends in the link «التفاصيل» (`src/components/tasks/result-cards.tsx:65-73`)
and has no button. The board's columns are by state (`COLUMNS`, `src/core/results-board.ts:16`).
**Waits for:** 9-A. «حوّله لفيديو» waits for order 2-ن, «ولّد الستيكر» for orders 4-ب and 5-د (S4).
**Rule change:** the source links are the owner's request (point 8); the rest is under 9-A. The day control built here changes
no rule by itself: «اليوم» on the numbers screens is note §7 item 23, and step 10 carries it.

## Step 9-C: every task is tied to a business line

Interface track. The owner's decision of 13 Dec, 03:08 (note §0, decision 25): every task on the site is tied to one of his
business lines. Kept narrow on purpose: one list in the settings, one field on the task, one filter. A line is a label and a
filter. It is never a place or a tab, it gives and takes no permission, and no rule and no number reads it.

**The lines, as he listed them.** They are rows of data typed on the site, not a list in code:

| The line | His words about it |
|---|---|
| «منتجات تصنيع» (products he manufactures) | Syria · Egypt · Iraq · Jordan · Libya |
| «منتجات من السوق» (products from the market) | Syria and Jordan · high margin |
| «منتجات من الصين» (products from China) | Syria · Jordan · Iraq · Egypt · Libya |
| «منتجات رقمية» (digital products) | soon |
| «تداول» (trading) | now |
| «عقار وبنية تحتية» (real estate and infrastructure) | Syria · next year |
| «بنية تحتية للذكاء الصناعي» (infrastructure for AI) | long term |
| «دول جديدة للبيع» (new countries to sell in) | — |

**Definition of Done**

- [ ] A business line is a row of data: a stable key, its Arabic name, a short note in the owner's own words (where and
      when), the countries it is for, its place in the order, hidden or not, and the line it was merged into, if any. No
      list of lines lives in code: no seed and no migration carries them. The owner, or the coordinator on his word,
      types the eight above on the settings page, in his order, with his words as the note.
- [ ] The countries of a line are picked by the owner from the site's own list (`Country`, `prisma/schema.prisma:179`). A
      country the site has no row for is never invented: his words stay readable in the note.
- [ ] Only the owner makes, renames, reorders, hides or merges a line, in a section of the settings page of the types
      (9-A) (`owner_only`; each change is logged). No agent, no result and no model makes one: a name nobody listed is
      refused, it does not appear by itself. A line that tasks carry is not deleted: it is hidden or merged, and a merge
      is undone by un-merging, with no task rewritten.
- [ ] The fences of 9-A hold for lines. A name is normalised before it is compared and must be unique after that. It
      cannot be a reserved word (the filter's own «الكل» · «بلا خط» · «عام», the names of the places) nor the name of a
      hidden or merged line. A name and a note are plain text everywhere they are drawn: capped in length, never markup,
      never a link. The number of lines is capped. A line's name and note pass the customer-data filter that a task's
      name passes (`src/server/workflows.ts:555`), and so does the value an agent sends (`src/server/jobs.ts:220`). A
      hidden or merged line is offered by no form and accepted from no push: it stays on the tasks that carry it.
- [ ] Every row of the task list carries its line, agent tasks and site tasks alike: one field on the task, with the shape
      its countries have today (`Workflow.countries`, `prisma/schema.prisma:1138`; `placementOf`,
      `src/core/country-scope.ts:37`). One line; several where the work serves several; or «عام» where it serves them all
      (Stop below). The site's own background jobs (the pulls, the safety checks, the alerts) are not rows of that list
      and carry none. The team's own tasks (the boards) carry no line in this step: he said it of the task list (Stop
      below).
- [ ] A task with no line is never given one by the site's code or by a model. It reads «بلا خط», and «المهام» lists
      such tasks under «بدها خط», as it lists «بدها تحديد بلد» today (`loadUnplaced`, `src/lib/tasks-view.ts:351`): the
      owner places them one by one or several at once. A missing line never stops a task from running, from being
      pushed or from being edited.
- [ ] Who sets it. A signed-in person who may edit tasks, on the task's form. The form of a new task does not save
      without one, and the audit row of a save carries the line before and after. An agent names a line only when its
      push creates a task, as it names the task's countries (`src/server/jobs.ts:245-261`): one of the owner's lines,
      by key or by name. A wrong one refuses that field only, with the sentence that says where lines are added. On a
      task that already exists a push never sets, changes or clears the line: the field is left as it is and the answer
      says so, as it does today for a field the owner changed (`kept_yours`, `src/server/jobs.ts:386`). So the lines of
      today's tasks are placed by him (Stop below), whichever key pushes them. The lines are read once before the loop
      of a push, as the names are (`:209`): today the places are read again for every pushed task (`:250`), and that
      is not copied. A task the assistant builds (step 17) asks him for its line with the rest.
- [ ] A source inside a task may carry a line of its own where it differs from its task's (the sources of 9-A). The
      digital source of the hunting funnel is under «منتجات رقمية»: the owner's addition, task 92. He sets it on the
      settings page of the types (9-A), where the sources are listed.
- [ ] The lines of a result are worked out by code, never typed by an agent. Each of its sources gives its own line where
      it has one, and its task's otherwise; a result with no source takes its task's. So a result found through two
      sources of different lines shows under both.
- [ ] Where it shows. The task's row and its page show the line's name as a small label. «المهام» and «النتائج» get one
      more choice in their filter box: «الكل» first, then his lines in his order, then «بلا خط»; a hidden line is not
      offered. A task or a result with several lines shows under each of them, so the counts of the lines do not add up to
      «الكل», and no screen presents them as a sum. The line choices on «النتائج» carry no count. A result card gets no
      second label: its source label stays the only one.
- [ ] Who sees a line. A role is offered, in a filter, the lines of the tasks it may see. A line with no task, the zero
      beside it and the note of any line show to the owner only: the lines are his own plans. No tool result of an
      agent or of the assistant carries the note.
- [ ] A line with no task is still listed for the owner, in the settings and in his filter of «المهام», with zero beside
      it. That is how he sees that a line of his has no work on the site yet. The count beside a line is folded in
      memory from the one read of the task list, over every task whatever the country and the other filters chosen,
      and it says so («بكل البلدان»): never a count query per line. It is a number only when the list was read: «—»
      otherwise.
- [ ] The agents read the line's name with the task (`get_jobs`), so that a task knows what it works for. The note stays on
      the site. It is one read of the lines per call, behind the same guard as the read of the places
      (`src/server/mcp/tools.ts:293`), with the names resolved in memory: no query per task. The fixture diff of
      `tests/mcp-schemas.snapshot.test.ts` touches `push_jobs` and the description of `get_jobs` only, the new field is
      strict and capped, and the reason is recorded as a decision, as the test's own header asks.
- [ ] Cost. No new column on a card. The filter of «النتائج» is resolved in memory into three short lists of keys (the
      tasks that carry the line, the sources that carry it, and the sources that carry any line of their own), from the
      one read of tasks and the one of sources the source label already makes (9-B). The cards are then asked in two reads
      inside 9-B's date window: by source and date for the second list; by task and date for the first, where "it has a
      source outside the third list, or none" is answered on the rows the index returns. Never an OR of sub-selects, and
      never a lookup per card. On «المهام» the filter, its counts, the list «بدها خط» and its count ride the reads the
      screen already makes (`readJobs`, `src/lib/tasks-view.ts:112`): no new read of the task list, pinned by a test that
      counts reads, as `tests/d197-read-once.test.ts` does. The table of lines is small and steady: its model is added to
      the read cache's list of steady ones (`STEADY`, `src/server/read-cache.ts:15`) and a test pins it. That cache serves
      page reads only, so each call of an agents' tool reads the lines once. The pull request says how many trips each
      screen makes, before and after.
- [ ] The area of a task stays as it is («إعلانات» · «فريق وتشغيل»: `JOB_DOMAINS`, `src/core/jobs.ts:10`). It decides who
      may read a result (`canReadRunResult`, `src/core/run-access.ts:10`); the line never does.
- [ ] Guide entries for the new settings section (`src/lib/guide.ts`). Tests: a task with no line is listed and still
      runs · an agent's unknown line refuses that field only · a push never changes the line of a task that exists · a
      result takes its source's line before its task's · a hidden line leaves the filter and stays on its tasks ·
      another role is not offered a line with no task. G3 green; the migration is additive.

**Code today:** a task has an area of two values held in code (`Workflow.domain`, `prisma/schema.prisma:1070`; `JOB_DOMAINS`,
`src/core/jobs.ts:10`) and the countries it is for (`:1138`), fed by the owner's own list in the settings. It has no business
line, and nothing on the site names one.
**Waits for:** 9-A (the sources and their settings page) and 9-B (the filter box of «النتائج»). The list of lines, the field
on the task and the filter of «المهام» need neither: if the step is split (G1), that part goes first.
**Rule change** (note §7 item 24, the owner's request of 13 Dec): `CLAUDE.md`'s customization sentence gains the business
lines (he adds, renames, hides and merges them). Nothing else changes: a line is not a place, so the map's sentence («ولا
مكان خامس… ولا تبويب جوّا تبويب») holds.
**Stop (S7), the designer's readings.** (1) More than one line on a task, and «عام». He said "a line"; most of today's 22
serve the three product lines at once (the ad round of a country, the morning card), so the field takes several. If he wants
exactly one, it is one check on the form. (2) Only he makes a line. (3) Which line each of the 22 carries is his to say: the
proposal is at the end of `site-v7-tasks-ar.md` §5, and nothing is filled from it without his word. (4) "Every task" is read
as every row of the task list. The team's own tasks on the boards carry no line here.
**Out of scope:** tying a product, a campaign or an ad account to a line (he said tasks); numbers per line; anything a line
would switch on or off.

## Step 10: «الأرقام», its day filter, the team card, and the order system's conclusions

**Definition of Done**

- [ ] «الأرقام ← الخلاصة» shows the order system's conclusions as numbers: kind, family, grade, counts and amounts, with the proposed
      solution on its button. No customer name, phone or address is read, stored or shown.
- [ ] The worker pulls the conclusions on a named slot and stores them; no page view calls the order system (one call may
      wait up to sixty seconds today: `get`, `src/adapters/oms.ts:105-110`). The tab says when they were last pulled.
- [ ] Profit reads «قبل الشحن والرسوم» and the missing fees show «—» until order 1-ج fills them.
- [ ] Four tabs, as drawn: «الخلاصة» · «المنتجات» · «الفريق» · «المخزون». Today's third tab is «التأكيد والشحن»
      (`/numbers/ops`): the pull request lists where each of its sections lands. A section with no drawn home is asked about, not dropped.
- [ ] **A day filter on «الخلاصة», «المنتجات» and «الفريق» (the owner's note, 13 Dec):** today · yesterday · the last 7 days ·
      a picked day or range. It is the control of step 9-B, not a second one, and the choice carries from tab to tab in the
      address. What changes here (note §7 item 23): «اليوم» becomes a choice. Today a window always ends yesterday
      (`comparePeriod`, `src/core/compare.ts:242`); with «اليوم» the numbers read «اليوم لهلق» and show no difference against
      an earlier day, which is what the code already holds for an unfinished day. Everything else keeps today's meaning on
      the three tabs: «الخلاصة» and «المنتجات» open on what they open on today, «آخر 7 أيام» and a picked range end yesterday at
      the latest
      (a comparison is always between finished days), the cap is `MAX_PERIOD_DAYS`, and the choices that exist stay («آخر
      30 يوم» among them). The control prints the dates it covers. «المخزون» is a reading of now and takes no day filter:
      the tab says so.
- [ ] «الفريق» reads the chosen days. Today the team table sits inside «التأكيد والشحن» on a fixed seven days that include
      today (`loadTeam(7, …)`, `src/components/ops/ops-sections.tsx:179`; the loader, `src/server/ops.ts:82`): under the one
      control the tab opens on «آخر 7 أيام», which end yesterday like the other tabs (the one default that changes), and
      today is its own choice. The loader takes a range with
      both ends, reads the stored rows by date with only the columns it sums, and is capped like the other tabs
      (`MAX_PERIOD_DAYS`, `src/core/compare.ts:236`). Each employee: confirmed · pulled · rate. "Pulled" is the stored count
      of orders she took (`PersonDay.claims`, the column «مسكات» of today's table,
      `src/components/ops/ops-sections.tsx:86`); the word on the card is the owner's to choose. The rate is computed in
      `src/core`, has its source badge and «ليش؟», and reads «—» where the days hold no row.
- [ ] **The same card on «الرئيسية» (the owner's note, 13 Dec),** with the same day filter and from the same loader: one
      source, so the two cannot show different numbers. The card opens on «اليوم» (the designer's default: the place
      answers «شو بدّه مني اليوم؟»). Names follow today's rule: a signed-in user who may see people
      (`ops.people`) sees names, anyone else the team's totals only, and no name goes to a model (G8). The server
      decides, in the loader, and it fails closed: a caller that does not say the viewer may see people gets totals only
      (the loader's default becomes totals; its caller of today, `src/components/ops/ops-sections.tsx:179`, already says
      what the viewer may see and keeps doing so), and a test proves that a role without that capability gets no row
      from the home card. The card says when its
      numbers were last filled: they are the rows stored per person per day (`PersonDay`, `prisma/schema.prisma:1560`,
      filled by the numbers push, `src/server/push.ts:142`), so «اليوم» is as fresh as the last push.
- [ ] Cost of the home card. It reads one bounded range, once per page load or change of day, behind its own boundary: a
      change of day neither loads the office's bundle again (`src/server/office-bundle.ts`) nor mounts the map again, a
      live redraw of the home does not read the team's rows again, and a test counts the reads. No query per employee. A
      picked range adds kept answers to the one small store the office and the dashboard share (`MAX_KEYS`,
      `src/server/memo.ts:7`): the pull request says which keys it adds, and they do not push the others out.
- [ ] `CLAUDE.md` names «التشغيل» as a tab of «الأرقام»: that sentence is rewritten in this pull request to name the four tabs
      (note §7 item 1).
- [ ] Tests; G3 green.

**Waits for:** step 9-B for the day control, and order 1-أ for the conclusions: without that order the section shows «—»
with the reason (S4). The numbers behind this place: `src/jobs/truth.ts`,
`src/core/numbers.ts`, `src/core/truth-money.ts`. **Stop (S2):** from how many days of cover the stock reads «راقب».
**Rule change:** note §7 items 1 (the tabs, decided) and 23 (the numbers window: «اليوم» as a choice; his request of 13 Dec).
**Stop (the 13 Dec lines, S6):** two things were not asked and are not guessed. The base of the rate (the design reads it as
confirmed out of pulled). And how fresh «اليوم» must be for the team: the rows are pushed by a task, not read live from the
order system, and a fresher door would be a new order for that system (S4). Ask through the coordinator before the card is built.

## Step 11: every ad account, and a permission per account

Ads track. The owner's points 1 and 16.

**Definition of Done**

- [ ] The ads manager lists every ad account: a row of account chips. (In the drawing they sit above country chips; the country
      chips replace the top picker only after the owner's word on note §7 item 10, S3.)
- [ ] Each account has a permission: «قراءة» or «قراءة وكتابة». A new account starts «قراءة».
- [ ] On a «قراءة» account every button that would write is disabled with the reason under it, no ChangeSet can be executed against
      it, and «وقّف الكل» skips it and says how many it skipped. The check is on the server, not only in the interface.
- [ ] Changing a permission asks for confirmation, is written to the log, and can be undone. Only the owner can change it, as with
      today's switch (`requireCapability("owner_only")` in its route).
- [ ] The site-wide switch stays as a tool for dry-run builds; the owner no longer meets it as his switch.
- [ ] **Nothing changes on deploy.** A write reaches Meta only when both allow it: the site-wide switch (turned by the owner
      only, as today) and the account's permission. No account becomes writable that was not writable the day before, and no account
      that is written to today loses its safety actions without the owner choosing so. How the two combine is part of the rule
      change (note §7 items 8 and 21): write it in the pull request, with the readings of the Stop below, and get the
      owner's word through the coordinator before building it. The designer's readings: an existing account starts on
      what the switch says on the day of the deploy («قراءة وكتابة» if it is live, «قراءة» if it is on trial); and where the
      switch is on trial that day, the owner's first press that makes an account «قراءة وكتابة» asks him in the same
      confirmation to open real writing for the site, and both are stored with who and when (the switch through its own
      owner-only route, `src/app/api/meta-write-mode/route.ts`). Nothing else sets the switch: no migration, no other
      route and no build, and a stored value that is missing or unreadable reads as trial
      (`parseSavedWriteMode`, `src/core/meta-write-mode.ts:26`). No build session turns live writing on (G6).
- [ ] **Turning writing on (the coordinator's answer of 13 Dec, on the owner's delegation).** Real writing acts only on the
      accounts of his list: the accounts he set to «قراءة وكتابة». The switch stops asking for the tick «جرّبت على الحساب
      التجريبي» (`checkSwitch`, `src/core/meta-write-mode.ts:49-55`; the tick is line 52; the decision that wrote it is
      D147). Instead the first change after real writing opens for an account runs as a dry-run by itself (nothing is
      sent, and the change records what would be sent: `src/meta/write.ts:63` and `:70`), its result is shown on the
      change and in the log, and the same change then goes real with no press from him beyond what its kind already
      needs. In this design real writing is by list only: no turn makes every account writable at once. If a build ever
      adds one, the tick stays on it.
- [ ] Fixed, not a reading: the dry-run is never an approval. Which changes wait for him is decided as today (`modeFor`,
      `src/core/autonomy.ts:41`; `approve`, `src/server/changes.ts:229`): a raise or a creation whose first dry-run is
      stored still waits for his approval on the site (G7). The permission and the first dry-run are checked per item, by
      the account each item's object belongs to (`accountOfObject`, `src/server/changes.ts:155`), because one change can
      span accounts or name none («وقّف الكل» names none, `src/server/changes.ts:451`). A change is still executed once:
      the first dry-run is stored beside the simulation, before the change moves to executing, so the rule "an item that
      has an answer is never sent again" (`src/server/changes.ts:307`) and the states of a change stay untouched, and a
      change stamped trial when it was proposed stays trial.
- [ ] What "first" means (the designer's readings: the Stop below, until confirmed). "First" is counted per account, from
      the moment real writing becomes possible for it (the site switch live and the account «قراءة وكتابة», whichever
      comes last). It is a mark on the account's row, claimed in one atomic update. It is cleared when the account's
      permission changes and, for every account, when the site switch goes from trial to live (the confirmation of that
      turn names every account that opens with it): never a search through past changes. It is done only when a dry-run came back clean and that change was
      sent; until then every change on the account starts with a dry-run. A dry-run that fails stops the change with a
      red alarm. One exception: a change that only lowers spend (a pause, a cut, «وقّف الكل», the hourly safety) is never
      held by a failed dry-run: it is sent, and the alarm says so. Code decides "only lowers spend" from the change's
      items (no resume, no creation, no higher budget or cap), never from the kind a caller names. For a change that runs by itself, the dry-run and the
      real send happen in one execution, with no wait for a round or for somebody to read the result.
- [ ] Said as it is: what the first dry-run proves. The record made when a change is proposed is always the site's own
      and asks Meta nothing. For a pause, a resume, a budget or a cap it writes what would be sent and returns as
      verified (`src/meta/write.ts:70`), so by itself it cannot fail: it shows, it does not test. Whether Meta offers a
      validate-only call for a kind of change is read in the documentation of the API version in use before it is relied
      on (G6). Where it does, that call is made only after the change's own approval, inside the one execution and right
      before the send, never at proposal (an unapproved raise or creation reaches Meta in no form), and it is first
      proven on a test ad account to change nothing. "Clean" then means the site's record was made and, where that call
      exists, it accepted the change. Where it does not exist, the card of the change says «تجربة: ما انبعت شي، وما
      انفحص عند ميتا». The tick that goes was the only statement that a real write had been seen working, and the owner
      is told so (note §7 item 21).
- [ ] Tests for the lines above: the first change after writing opens sends nothing before its dry-run is stored; a first
      change that is a raise has its dry-run stored and still waits for approval; a failed dry-run never goes real, and
      the next change on that account starts with a dry-run again; a failed dry-run does not hold a pause; the second
      change after a clean first one takes its own path with no extra dry-run; a change that spans a writable account and
      a «قراءة» one writes to the first only; an item that has a real answer is never sent again; no call reaches Meta for
      a change that still waits for approval; the switch goes to trial and back to live: every writable account starts
      with a dry-run again.
- [ ] Tests, including one that proves a write to a «قراءة» account is refused on the server. G3 green.

**Code today:** `model AdAccount` (`prisma/schema.prisma:149`) already holds many accounts. The one switch: `meta.write_mode`
(`src/core/meta-write-mode.ts:22`, `src/server/write-mode.ts`, read at run time by `writeMode()` in `src/meta/write.ts:26`, route
`src/app/api/meta-write-mode/route.ts`). **Rule change:** note §7 items 8 (his request) and 21 (decided on 13 Dec by the
coordinator's answer, on the owner's delegation). Item 21 replaces the tick that D147 wrote (`docs/DECISIONS.md:1232`): quote it
(G5).

**Stop (S1b), before any code.** "No ChangeSet can be executed against a «قراءة» account" also stops the hourly safety on that
account, which writes through `propose` (`src/jobs/rules-run.ts:157`). That narrows `CLAUDE.md`'s «الأمان تلقائي» (note §7 item 18),
and the owner has not confirmed this reading. Get his word first; if he wants the safety to keep working on a «قراءة» account,
the Definition of Done above changes.
**Stop (the 13 Dec line, S6), before any code:** the readings above go to the owner through the coordinator, with the old
sentence and the new one (G5): what "first" means and when it is done, the exception for a change that only lowers spend,
what turns the site switch live, and what the accounts start on. That the tick goes, and that writing is by list, is
decided (by delegation): the readings are not.

## Step 12: «مين بينفّذ»: a choice per action

**Definition of Done**

- [ ] «القواعد ← مين بينفّذ»: one row per kind of action, and the owner picks one of three for each: «لحاله» · «لحاله إلا…» ·
      «بيقترح». Raising a budget and starting a test are rows here: there is no separate rule for them (note §0 decision 1).
- [ ] The choice is read on the server wherever a change is proposed. An action set to «بيقترح» can never execute by itself.
- [ ] Approval still happens on the site only (G7). Above-cap spending and connecting an asset stay the owner's alone.
- [ ] The starting set does not widen what runs by itself today. The designer proposes the «حارس» set (cuts and reverts by itself,
      the rest proposes); which set to start from is the owner's choice (note §8). Widening is the owner's own act on the site,
      and it is logged.
- [ ] «لحاله» means the site's own code (a rule or a job) executes after the simulation passes. It never means an agent or a
      model executes: a change proposed by an agent still waits for a person, whatever the choice.
- [ ] Today's guards stay, each with a test: the level still drops on a restricted account or an expired key; a customer
      audience never runs by itself; the account's safety net and connecting an asset stay the owner's alone; and a person's
      safety stop still goes through at once, before any level or choice is looked at.
- [ ] Three groups, as drawn: «على الإعلانات» · «على نظام الطلبات» · «على الفريق» (messages and tasks for the team), and the
      locked rows «ما بتتغيّر».
- [ ] Tests for every row and mode; G3 green.

**Code today:** `src/core/autonomy.ts`: one fixed table of action kind by account level 0 to 3 (:26-39, `modeFor` :41); the level is
`AdAccount.autonomyLevel` (`prisma/schema.prisma:157`), read in `src/server/changes.ts`. The guards: `effectiveLevel`
(`src/core/autonomy.ts:56`, used at `src/server/changes.ts:130`); `customer_audience`, `connect_asset` and `safety_net` in the table
(:34-38); "an agent only ever suggests" (`src/server/changes.ts:210-211`); a person's safety stop before the level (:201-206).
**Rule change:** note §7 item 2 (decided). It rewrites `CLAUDE.md`'s «زيادة الصرف والإنشاء بموافقة من الموقع» for the rows the
owner himself sets to «لحاله»; «أبداً من تيليجرام» stays word for word (G7). The pull request quotes the old sentence and the new
one (G5), and no raise or creation runs by itself before that edit is merged and the owner has made the choice on the site.
The order system's rows come alive with step 19, the team's with step 17.

## Step 13: the safety pause per account

Note §0 decision 2.

**Definition of Done**

- [ ] Each account has a second choice, separate from its permission: the pause of a losing ad is «تلقائي» or «يدوي». The owner
      changes it at any time, with a confirmation, and the change is logged. Only the owner can change it.
- [ ] Every account starts on «تلقائي», which is today's written rule: the deploy changes nothing by itself.
- [ ] «تلقائي»: the site pauses the losing ad by itself, through a ChangeSet, and tells the owner.
- [ ] «يدوي»: the site touches nothing. A red alarm appears on «الرئيسية» and a red line on the ad set in the ads manager, with the
      button «وقّف». After the owner pauses, the button reads «شغّلها».
- [ ] The row «توقيف» in «مين بينفّذ» reads «حسب كل حساب» and shows each account's choice.
- [ ] **The last active ad (the coordinator's answer of 13 Dec, on the owner's delegation).** His limits judge an ad that is
      alone in its ad set like any other: today the judge holds it before judging (`judgeAd`, `src/core/rulebook.ts:219`).
      But a rule that judges a losing ad, ad set or product never makes the site pause by itself the last active ad of an
      ad set, a whole ad set or a whole campaign, whatever the account's choice (the answer names the rule: never a whole
      campaign or ad set, or its last ad, without asking). It opens a request for his decision («بانتظار قرارك», with the
      numbers that crossed the limit and the button «وقّف») and pauses only after he approves on the site (G7).
- [ ] What that line does not touch. The owner's own stops («وقّف الكل» on the site, the stop word from Telegram) are his
      acts. And, by the design's reading until his word (the Stop below), the hourly safety of the account stays
      automatic: the pause of its running campaigns when the day's spend reaches the cap he typed, and the cut on a spend
      spike (`SAFETY_ACTION`, `src/core/rules.ts:81`; `src/jobs/rules-run.ts:128-134`).
- [ ] His «وقّف» is carried out by site code, at once. The approval runs the pause as his own stop (a stop a person asks
      for goes through at once, `src/server/changes.ts:201-206`) and marks the request carried out, so that no agent is
      offered it as decided and not carried out yet (`listApprovals`, `src/server/approvals.ts:203-216`). Today an approved
      request executes nothing by itself unless it is a product pick or a step of a run (`afterDecision`,
      `src/server/approvals.ts:277-287`). Test: he approves: the change is executed, and the request is not in the
      agents' list.
- [ ] One request per target (the ad, the ad set or the product), rule and Amman day, whatever he answered. The request
      carries a reference made of the target, the rule and the day, so a second round of the same day finds it instead of opening another (`requestApproval` finds by `ref`,
      `src/server/approvals.ts:143-147`); a refusal or «بعدين» holds until the next day. It ends with its day like any
      request (step 1-B), and the next day's round opens a new one while the ad still crosses the limit. A round's
      requests for one account reach his phone as one notice that lists them, not a notice each.
- [ ] The card says what waiting costs: until he answers, the ad keeps spending. It reads the account's daily cap and says
      which case holds: the cap, where one is typed, or in red «ما في سقف مكتوب لهالحساب», where none is (the cap rule
      fires for a typed cap only, `src/core/rules.ts:60-61`).
- [ ] Tests for the lines above: «تلقائي» and the last active ad: a request and no pause; «تلقائي» and not the last:
      paused; a verdict that would pause a whole ad set or a product's ads: a request and no pause; «يدوي»: the alarm of
      the line above, unchanged; the day's spend reaches the typed cap: the campaigns are paused as today, with no
      request; two rounds in one night over several ad sets of one video each: one request per ad, and one notice.
- [ ] `CLAUDE.md`'s sentence «الأمان تلقائي (إيقاف/تخفيض)» is rewritten in this pull request to say that the pause follows the
      account's choice, and that a rule about a losing ad pauses the last active ad of an ad set, a whole ad set or a whole
      campaign on his approval only.
- [ ] Tests; G3 green.

**Stop (S1), before any code:** get the owner's word on (a) and (b). In particular: whether «يدوي» also holds the hourly account
safety that exists today (`daily_cap` pauses, `spend_spike` cuts: `SAFETY_ACTION` in `src/core/rules.ts`, job `runRules` in
`src/jobs/rules-run.ts:170`), and whether a «قراءة» account with «تلقائي» is ever paused by the site. The design assumed "no" to both.
**Stop (the 13 Dec line, S6), before any code:** four readings to confirm with the owner through the coordinator. (1) A video
that is alone in its ad set is the whole ad set: the design reads the request as replacing the automatic pause at both
levels, in a test too (a guard of the rules screen lets a test's last ad set be paused by itself today: step 15). Where
every video of a test sits in its own ad set, every pause of that test then becomes a request, and a loser keeps spending
until he answers. (2) The answer's parenthesis is read as written: a round's pause of a whole ad set (`judgeAdSet`,
`src/core/rulebook.ts:167`) and of a product's ads for its returns (`judgeProductReturn`, `src/core/rulebook.ts:272`) become
requests too. Today the night round does both by itself under his rules, where the account's level lets a safety pause run
(`src/core/autonomy.ts:28`); if he meant the last ad only, they stay as they are. (3) The hourly account safety is the account's own net and is assumed to stay automatic (S1a), although it pauses
whole campaigns: "never a whole campaign without asking" is read as being about losing ads, not about the cap he typed.
(4) An account with no cap typed has no pause at a cap: while a request waits, only the ad set's own daily budget and the
cut on a spend spike bound its spending. The card says so in red; whether that is enough, or such an account keeps
today's automatic pauses until a cap is typed, is his choice.
**Rule change:** note §7 items 18 and 22 (decided on 13 Dec by the coordinator's answer, on the owner's delegation: G5).

## Step 14: rules per country, and the number we judge by

Note §0 decision 3.

**Definition of Done**

- [ ] Each country has its own choice of the number the rules judge by: the order system's truth · Meta's number · Meta's number
      times a ratio the owner types and edits. The written rule («القرار على حقيقة الـ OMS») stays written as the rule; a country
      the owner sets to one of the other two is marked «استثناء بكلمتك» on the screen and in the log of every decision it produces.
- [ ] Nothing changes on deploy: until the owner chooses, each country is judged as the code judges today. What each country
      starts on is his choice (note §8): ask, do not pick (S2).
- [ ] Every cost on the ads screens shows which of the three it is (its source badge) and «ليش؟».
- [ ] Rules are edited as sentences, per country, with the test rules as their own set.
- [ ] No limit has a value in code, seeds or tests (G8). Tests use invented numbers; G3 green.

**Code today:** one rule set for everything: the setting `campaign.rules` (`src/core/rules-v2.ts`, default in `src/server/settings.ts:80`),
with `realCostFactor` (:24, default 1.16 at :62) and no country dimension. Truth per day: `src/jobs/truth.ts` (`model TruthDaily`,
`prisma/schema.prisma:438`), cost per confirmed order in `src/core/numbers.ts`. Judges: `judgeAdSet` and `judgeAd` (`src/core/rulebook.ts:167, 215`).
How the number is chosen today (`costParams`, `src/core/rulebook.ts:163`): the order system's number when the order is attributed,
the pixel's number times the factor when it is not. So "today" is not one of the three choices: it is a mix by attribution.

**Rule changes:** note §7 item 3 (decided; an explicit exception by the owner's word, 12 Dec) and item 4. **Stop (S3):** splitting the
rules per country is item 4, marked as needing his word: ask before building the split. **Stop (S2):** every limit.

## Step 15: the ad rounds in site code, per country

> **Changed on 13 Dec, 16:26 (decision 2 at the end of this file):** Jordan's night test is removed (tests come back only on the owner's word); Jordan runs a pause/scale round only. Syria's round stays as written below.

Ads track (`site-v7-tasks-ar.md` §9, row 4, after steps 5 and 6 in the approved order). This is where the decision moves from an
agent's hands into code.

**Definition of Done**

- [ ] One round per country in site code: the day rounds pause, the night round raises and reverts, and the night test for the
      country that has one. Times as in `site-v7-tasks-ar.md` §5.
- [ ] Every decision is a ChangeSet and obeys, in this order: the account's permission (step 11), the pause choice (step 13),
      «مين بينفّذ» (step 12), the country's rules and judging number (step 14).
- [ ] The fixed guards of the rules screen hold: a cap on pauses per round, message campaigns are judged from confirmed
      orders only, an account not in dollars is not judged. One of them is overtaken by step 13: "the last running ad set
      of a campaign is not paused unless it is a test" let a round pause every other ad set by itself, and a test's last
      one too.
- [ ] A round never pauses by itself the last active ad of an ad set, a whole ad set or a product's ads, in a test either:
      it opens the request of step 13 (the coordinator's answer of 13 Dec, on the owner's delegation; readings 1 and 2 of
      step 13's Stop). The cap on pauses per round counts what a round pauses by itself; its requests are bounded by step
      13 (one per target, rule and day; one notice per account per round). If the owner narrows the answer to the last ad only, the
      old guard returns as it was. Tests: a losing ad set that is not the last: a request and no pause; a test's last ad
      set: a request and no pause; a product over its returns limit: a request and no pause.
- [ ] The rounds run in dry-run beside the agent's rounds. A comparison of the two is shown to the owner before anything is switched (G10).
- [ ] Tests; G3 green.

**Code today:** the night round exists in code (`runNight`, `src/jobs/night-round.ts:219`; every decision is a change, dry-run until
the switch is turned). The hourly safety is `runRules`. The agent's rounds are tasks 37, 88 and 90. **Gate:** G6 in full.
**Rule change:** note §7 item 22 (decided on 13 Dec by the coordinator's answer, on the owner's delegation: G5).
**Stop (the 13 Dec line, S6), before any code:** readings 1 and 2 of step 13's Stop hold the bullet about what a round never
pauses by itself. Get the owner's word on them first, through the coordinator.
**Stop (S2):** the cap on pauses per round is the owner's number. **Not in this step:** creating the replacement ad set from the
bank (see "Listed in the design, in no step yet").

## Step 16: the video bank

The owner's points 2, 3 and 4; note §0 decisions 4 and 5.

**Definition of Done**

- [ ] The bank holds the finished video only (watched and marked «تم», described, numbered). The file stays on Drive; the site plays
      it inside the page. The route that serves the player checks the session, and takes the file's id from the bank row, never
      from the request. A row can come from an agent or from «المشهد»'s door, so the row alone does not make a file servable:
      a row is accepted, and its file served, only when the file sits inside the folders set in the site's settings. The
      recipe and the description that arrive with a row are parsed by a strict schema and drawn as plain text.
- [ ] Each video shows its state (new · being tested · winner · «مظلوم» · failed), how many times it was used, its sales and its
      cost per sale **over its whole run**. A sale is a confirmed order.
- [ ] The classification follows the owner's three definitions, as editable sentences (note §3.2).
- [ ] The limits are **proposed**, never assumed: the site works them out from the owner's own history (the row per ad per day of
      `src/core/creative-performance.ts`) and shows them as «حدود مقترحة، مستنية موافقتك». **No video gets a verdict before he
      approves.** No limit is written in code, seeds, tests or documents (G8).
- [ ] A failed video is never picked as a replacement. The result of each video goes back to «المشهد» (order 2-ز) when that door
      exists, with a key that can write results only; the doors are reached the way step 6 says.
- [ ] Cost. A video's lifetime numbers (uses, sales, spend over its whole run) are a roll-up per video kept by a worker job,
      not a sum over the whole history on every view, and the proposed limits are computed by a job and stored. The bank's
      list is paged on the server: today the board reads every bank row and every asset row on each view (`loadBank`,
      `src/lib/videos-board.ts:344-352`). Results go back to «المشهد» in one capped batch per slot, not one call per video.
      The folder check of a file runs when its row is accepted and is stored on the row: playing a video or opening the bank
      never lists a Drive folder (`listChildren` pages through a whole folder with no cap and no timeout,
      `src/adapters/drive.ts:85-97`). The player passes range requests through with a timeout and never holds a whole file
      in memory.
- [ ] A ready video arrives with its recipe (order 2-و, widened by decisions 11, 12 and 16): the pieces it was made of, each with
      its kind and its source (real footage or generated), its series, and the mark that it passed «المشهد»'s quality check and
      montage template (order 2-و carries that mark). The video's page shows the recipe, and the bank's filters gain
      «حقيقي · مولّد · مخلوط» and the series. The bank does not judge a video's quality again, and it takes no row from
      «المشهد»'s door that lacks the mark. A video the team made by hand has no recipe to count: it arrives marked «شغل
      الفريق», on a person's «تم», as today, and whether the template should hold for it too is the owner's word
      (`video-line-ar.md`, the open questions). Rows of today's intake stay as they are.
- [ ] This site sends back numbers per video only. Which hook or piece wins is worked out by «المشهد» from those numbers and its
      own recipes: nothing here credits a piece.
- [ ] The pieces themselves, their mix, their caps and the target per product are «المشهد»'s (decisions 11 and 12). This bank
      stays what the owner decided on 12 Dec: the finished video only.
- [ ] Tests with invented numbers; G3 green.

**Code today:** `model VideoBankItem` (`prisma/schema.prisma:1026`), `model CreativeAsset` (:649). Ranking over the last seven days:
`RANK_DAYS` (`src/core/video-board.ts:18`), `rank` (:277), `assetState` (:80); tiredness in `src/core/fatigue.ts`. The row per ad per
day: `GET /api/v1/vp/creative-performance` (D240, `docs/CREATIVE_PERFORMANCE_CONTRACT_AR.md`).

**Stop (S1):** detail (c). **Stop (S2):** the classification limits (proposed on the site, his approval before any verdict).
**Waits for:** order 2-و for the full path from «المشهد»; until then today's intake stays (S4).
**Rule changes:** note §7 items 15 (his request) and 4 (classification: decided).

## Step 17: the assistant as a doer

The owner's points 14 and 15.

**Definition of Done**

- [ ] A request in the owner's words becomes a job card with four stages: asked, the chosen path, running, the result. The assistant
      says what it understood and whether the job only shows something or changes something.
- [ ] It picks the best of up to three paths and says why: who carries it out, with which tool, when, the token cost, where the result lands.
- [ ] A job that changes something goes through the same gates as anything else: the account's permission, the pause choice,
      «مين بينفّذ», a ChangeSet for Meta. The model chooses the path; code carries it out; everything is logged.
- [ ] A running job shows what it is doing and can be stopped. A job with a time or a repeat appears under «المهام».
- [ ] A job that becomes a task asks him for its business line with the rest, once step 9-C is live: the assistant
      offers his lines and never makes one.
- [ ] The model picks one of a fixed list of paths that code offers. Every amount and every target a job uses is shown on the job
      card before it runs and passes the same checks as the button would (limits, the ChangeSet simulation): the model never
      supplies a value that skips them, and it never sees a key.
- [ ] The person asking must hold the capability the same button needs (`TOOL_NEEDS`).
- [ ] A job starts only from a signed-in session on the site: never from Telegram, from an agent's text, from the content of a
      card or from a fetched page.
- [ ] The loop's limits stay (`LIMITS`, `src/core/assistant.ts:27-39`: turns per question, calls per tool, size of a result):
      a job path is one more tool under the same limits, not a way around them.
- [ ] Tests, including one for each of the three lines above; G3 green.

**Code today:** `src/server/assistant/` (`loop.ts`, `tools.ts`, `chat.ts`), `src/core/assistant.ts` (`TOOL_NEEDS` :112; `scrubForModel`
:428). Today its tools touch nothing on Meta and run no job; two of them write the team board at once (`create_task`, `update_task`,
`src/server/assistant/tools.ts:400-421`). **Rule change:** note §7 item 13 (his request). The pull
request says, sentence by sentence, how each written rule still holds: `CLAUDE.md`'s «الموديل بيفسّر بس، وما بيلمس ميتا ولا بيشوف
توكن», and "an agent only ever suggests" (spec 11.1, quoted in `src/server/changes.ts:210`). **Stop (S2):** the token cap above
which a self-running job asks first.

## Step 18: settings: sheet list, library, intelligence

**Definition of Done**

- [ ] «أسماء الموظفات للذكاء» (note §0 decision 6): a setting under «الإعدادات ← الذكاء» that starts on codes («موظفة ١ · ٢»).
      Switching to names asks for confirmation, only the owner can do it, and it is logged. The owner always sees the real name
      on the screen. A test proves that with the setting on codes no staff name reaches a model.
- [ ] Sheet files become a list (name and link) the owner adds to, edits, removes and reorders. The site still neither reads nor
      writes a sheet (D222): it opens it.
- [ ] The library shows the reference folder on Drive (characters, products), three pictures in a row on the phone.
      It reads stored rows, a page at a time: the folder is listed by a worker job or by the owner's «حدّث», never inside
      a page view.
- [ ] Tests; G3 green.

**Code today:** staff keys and names reach the model today, through the assistant: `get_tasks` (`src/server/assistant/tools.ts:299-317`:
the result carries the assignee, and the field description at :306 lists team members' keys) and `draft_job` (:603, keys with names
in the error text; :624, names in the sentence). No masking of staff names exists; the guards that exist are for customer data
(`src/gateway/privacy.ts`, `scrubForModel`). These are the places the setting must cover: list any other you find. Sheet files are a fixed list in code (`SHEET_FILES`,
`src/core/sheet-target.ts:10`). Connections: `src/app/(app)/settings/connections/page.tsx`.
**Rule changes:** note §7 item 19 (decided). **Stop (S3):** items 5 (the sheet list), 9 (the model address typed in the site: if he says yes, only the owner saves it, the scheme and the host are checked before any
request leaves the server, redirects are not followed, and the address is never logged nor returned to an agent or a model) and 16
(uploading a picture to the library is a small write to Drive). **Waits for:** order 5-أ.

## Step 19: solutions on the order system

The owner's point 11.

**Definition of Done**

- [ ] Each kind of solution the order system offers is a row under «مين بينفّذ» (step 12). A solution runs through the order system's
      own "try" door first, shows how many orders it would touch, then "run", and keeps the operation number for the undo.
- [ ] Money, creating, editing or cancelling an order, and any customer data are never executed from here: they become an approval
      card for the owner.
- [ ] The two systems stay separate: each with its own database, talking through doors only.
- [ ] Tests; G3 green.

**Waits for:** orders 1-أ and 1-ب, and the owner's word that execution may be added to the key (`site-v7-other-systems.md` §1).
**Rule change:** note §7 item 12 (his request).

---

## Listed in the design, in no step yet

Each of these needs a step of its own or the coordinator's word to leave it out. Do not build one inside another step.

- **«ولّد الستيكر».** The button and its result card wait for orders 4-ب and 5-د, and order 4-ب itself needs tools from this
  repository (the picture handed to the agent, the files taken back). No step builds those tools.
- **The real token count per agent run** (`site-v7-tasks-ar.md` §5, «شو لازم ينبني»). Step 17 shows a token cost and needs it.
- **«المطلوب هلق» in `get_jobs`** (order 4-د). Today it returns the caller's own tasks, or one by `key`, or all with `all`
  (`src/server/mcp/tools.ts:281-288`), each with its full text.
- **The site's own one-line Telegram message** in place of the agent's.
- **The replacement ad set from the bank** (`site-v7-tasks-ar.md` §5): a creation on Meta, so a ChangeSet, created paused, on the
  owner's word only (G2).
- **The screen «قبل وبعد»** of the task list, and the «7 طرق عرض» of the results board named in the map drawing.
- **A request from a result card to «المشهد»** («حوّله لفيديو»). The door on «المشهد»'s side is order 2-ن; on this side it
  needs a step of its own. When it gets one: site code makes the call, not an agent, after the owner confirms; it sends the
  `https` link and a product code from the site's own list, with a key that can write links only, a daily cap and an audit
  row. The link was written by an agent and ends in a download on the production server, so orders 2-ن and 3 say that the
  links door and the downloader accept public hosts only, with caps on size and time.
- **Who watched an explainer video.** A card of the type «فيديوهات شرح للفريق» shows who watched or answered "if known": it is
  what the task's doer logs. Nothing measures it.
- **Editing the video line's settings from this site** (the target per product, the mix of real and generated, the caps). They
  live in «المشهد»; step 6 only shows them.

## What this plan does not know

- Who wrote each «فاتت» and «فشلت» on the live site, and the real length of each run («الفعلي»: the site measures it; it was not
  read): the live site was not opened. Step 1-A's counter and step 2's measurement are what will show it.
- The state of the live write switch today.
- How the laptop's Claude session gets its jobs today, and under which key (step 3).
- Whether the doors of the other systems exist when a step starts: each step checks first (S4).
- The token figures in `site-v7-tasks-ar.md` are estimates until the site records them.
- Telegram was not opened. The proposed result types stand on the owner's own overview of his groups, on the topics table of
  `docs/almashhad-study/11-from-to-ar.md` §5 and on the task export of 10 Dec: a topic may have been renamed or added since.
- Which task posted the second bank summary on 12 Dec, and from which sheet.
- How many videos a day one laptop session can check, voice and assemble (decision 16 moved that work to it): not measured.
- How many requests a day the "stuck step goes to Claude" rule would open on the live site: step 3 counts it while the rule is off.
- What Muse actually reads in the two tasks named in step 0 (couriers' reports, a sample of replies): not opened.
- Whether Meta offers a validate-only call for each kind of change in the API version in use (step 11's first dry-run): not read.
- How fresh the team's rows are during a day (step 10): a task pushes them, and the live site was not opened.
- Which parts of today's office screen the owner counts as "the drawing", and where he wants it on a phone (step 7).
- Whether the owner has read for himself the three answers the coordinator gave on his delegation on 13 Dec (steps 11, 13
  and 15, and the voice): G5 asks for it before those steps are marked ready.
- How many requests a day the last-active-ad rule would open on the live site, and how many ad sets hold one video: not counted.
- The lines of 13 Dec were written from the code and from his words: no screen was drawn for them, and nothing was tried.
- Task 92: who runs it, what it does step by step and how long it takes. It was added after the export of 10 Dec this plan
  was read from; its name and its time come from the coordinator's message, and its tokens are in no estimate here.
- Which line each of the 22 tasks belongs to: the table in `site-v7-tasks-ar.md` §5 is the designer's proposal.
- Whether the site's country list holds the countries his lines name: that list is data on the live site, and it was not read.
- What each agent's own list holds today (which tasks its next push names, and with which steps): not read. The code says
  what a push can do (step 0); what it does is checked the day after.
- Under whose sign-in the switches of step 0 are pressed, and whether the coordinator holds one on the live site: the
  condition in step 0 is this plan's, from G7; who presses is the owner's to say.
- Which tasks have an incomplete sheet today (the site refuses to switch such a task back on): the copy of step 0 notes it.

---

## Owner decisions of 13 Dec on the 22 tasks (16:26, 16:47 and 16:57)

Written here from the owner's own message, relayed by the coordinator. Docs only: nothing is built by this section, and **nothing in it touches a money guard**. Each task is built as written below when its step comes. Where a decision differs from a step above, this section wins.

| # | Task | Decision |
|---|---|---|
| 1 | Syria ads round | Unchanged. |
| 2 | Jordan ads round | The night test part is removed (tests come back only on his word). A pause/scale round only. |
| 3 | Messages-campaign guard | **Rewritten.** ONE run a night (23:50): for every messages campaign, read the day's spend and its page from the ads manager, read the day's orders from the replies system's own analytics (bot settings → analytics, filtered to that page), and write one line per campaign: page · spend · orders · cost per order. No hourly checks, no thresholds. **This line is a report only, labelled as the replies system's own count: no ad round and no ChangeSet may read it (decisions on a campaign stand on confirmed or delivered orders from the order system, as step 15 holds).** |
| 4 | Sham orders list | Sends the orders only, by the agreed mechanism (11:30, ready Sham orders not sent before, to the agreed Telegram topic), the girl mentioned on the last line. No follow-up check of her statement. |
| 5 | Girls' pull guard | **CANCELLED** (old jobs 70 and 78 cancelled on 13 Dec). |
| 6 | Shipping and couriers | 15:20 and 21:20. Parcels stuck over 7 days: a reminder to the supervisor (not to the staff member who followed shipping before; staff appear here only by role, never by name). The report goes to the Telegram topic «متابعة الشحن». |
| 7 | Team evening message | Sent DIRECTLY at 22:30, **no owner approval** (this replaces «the evening message goes to the owner for approval before it is sent» in step 6). The supervisor is not counted with the girls: per-girl numbers and one note each; a separate note to the supervisor on how to raise their performance; a repeated mistake is marked «مكرر» with how many times it happened for that girl. |
| 8 | Replies quality | Goes to the replies follow-up group. Every run gives a NEW improvement based on their behaviour, never repeating; repeated mistakes go into the team message (7) with their count. |
| 9 | Team training | Something new every time; the supervisor watches it and teaches the girls. |
| 10 | Order-system lesson | **STOPPED** (job 43 cancelled, its scheduled task off). |
| 11 | Morning card | Not sent anywhere: it lives on the media buyer HOME screen as «what happened yesterday and overnight». |
| 12 | End-of-day card | Same: on the HOME screen as «what happened today». No Telegram. |
| 13 | Video links | **CANCELLED** (job 72 cancelled). |
| 14 | Ready-video pull | Not every 15 minutes. Each doer's work is registered at the end of their window in the production plan (Muse window end → record what Muse did; Hermes window end → record; Claude window end → record) = 3 times a day. A ready video pulled from Mashhad is registered in the sheet; every piece gets its own number: clip, hook, voice, scenario, final video: production-system videos AND the boys' videos. |
| 15 | Production card and bank count | Boys' videos: **move (not copy)** into the product's bank folder, named by bank number, a new row in BOTH the Syria and Jordan sheets, added to Mashhad tagged «الشباب»; tested ones marked «تم». Production-system videos: every piece pulled into Mashhad tagged «نظام الإنتاج» with its number, the final video to the bank. The count is read from the sheet. |
| 16 | Page posts | Claude only (job 60 merged into 44). |
| 17 | Product hunt (one funnel) | **Corrected 13 Dec, 16:57; this replaces the 16:26 text of row 17.** TWO lanes on every find. «تصنيع» (manufacture): creams, serums, oils, drops, shampoos, near-natural remedies, AND clothes with few variants/SKUs (like the blanket hoodie): ingredients, ratios, method, cost, pack (for clothes: fabric, sizes, colours, cost). «استيراد» (import): devices, tools, accessories, home and kitchen gadgets, trends: exact product, supplier price, shipping, sale price, margin. **Clothes are NOT import.** Every source: all countries and languages except India; the 70% Arabic rule is cancelled; no fixed list of groups or pages (variety is what matters). **No repeats:** every post, link or product read goes into a «seen» log and is never counted as an idea again. Temu/AliExpress: only NEW and trending items (recently listed, sales rising fast); old items already sold cheaply in shops are excluded. **Schedule: a ROLLING 9-day cycle, not weekdays:** day 1 Facebook groups · 2 YouTube · 3 Temu/AliExpress · 4 Meta ad library (moved here from the market radar) · 5 TikTok/Instagram trends · 6 Google search + Google Trends · 7 forums (Reddit, Quora, Arabic forums) · 8 keyword bank (check, add, widen, diversify; every source draws from it and feeds it) · 9 ranking day (all results stay; ranked strongest first per lane); then day 1 again. Task 92's digital-products source takes its day inside the cycle, as the coordinator sets it. The log and the bank are kept by the hunting agents (no site code). The Monday/Thursday shortlist is cancelled. After ranking, the strongest manufacture idea gets full R&D and the strongest import idea gets supplier price, shipping, sale price and margin. |
| 18 | Market radar | Competitors list + asking them their price + comparison with our prices and offers, in ONE step; the ad-library part moved to 17. Report unchanged. |
| 19 | Suppliers | Unchanged. |
| 20 | Influencers | Every day find a fixed number, log each one on the media buyer, the Google Sheet and Telegram; a weekly table: influencer · followers · day found (no repeats) · contact or not · their reply (yes / no / none). |
| 21 | Daily task check | Unchanged. |
| 22 | Coding-session check | Every half hour for now (two scheduled runs, :05 and :35); he may change or cancel it later. |

### What it means for the code that is built (read before the step that touches it)

- **Step 5 (merged, D250).** The girls' pull guard (`guardPulls`, the `guard.pulls` kind in `src/core/notify-plan.ts`, `silentStaff`, `PullReading`, the `pulls` parts of `GuardSettings` and `GuardState` in `src/core/guards.ts`, its part of `src/app/api/guards/route.ts` and of the panel, and its worker slot) is cancelled: it is removed in a later step, not kept waiting for the order system's door 1-هـ. The messages-campaign guard (`guardMessages`: every two hours inside working hours, speaking on crossing an owner-typed limit and on return) is replaced by ONE nightly run at 23:50 that writes a line per campaign (page · spend · orders · cost per order), the orders from the replies system's own analytics for that page. Nothing is deleted by this docs change.
- **Step 6, evening message (7).** No owner approval: the earlier line «the evening message goes to the owner for approval before it is sent» no longer holds. Sent directly at 22:30. Staff still appear to the model as codes only; the supervisor is not counted with the girls; a repeated mistake carries «مكرر» and its count per girl. **What stays automatic (the builder's reading, for the coordinator to confirm):** every number comes from `src/core`, the model only words it; the text passes the privacy check before it is sent (`assertClean`, `refuseIfPrivate`: no customer name, phone or address); and a message that names an amount or an ad action is not sent directly (as `isTeamMessage` in `src/core/approval-rules.ts` already holds). The old team-message approval piece in `src/core/job-chains/muse-jobs.ts` (`piece: "approve"`) goes in the later code step.
- **Step 6, morning and end-of-day cards (11, 12).** Not on Telegram and not a run of a named task: they live on the media buyer HOME screen («what happened yesterday and overnight», «what happened today»). The card built in step 6 part 2 (D252: posted to the results board as a run of a task the owner names) is read through this; whether it moves to the home screen is the coordinator's call with the owner. The morning REPORT that goes to Telegram is not named by this decision and stays as it is until he says.
- **Step 6, production card and ready-video pull (14, 15).** Not every 15 minutes: three registrations a day, each at the end of a doer's window. Every piece (clip, hook, voice, scenario, final video) gets its own number; boys' videos move (not copy) into the bank folder. The count is read from the sheet, which needs the doors listed in the orders for «المشهد» (2-و, 2-ك) before it can be built here.
- **Tasks that become fewer or stop (5, 10, 13, 16).** Cancelled or merged on the owner's side; step 0 is the coordinator's, so nothing here changes the site.
- **Tasks that are agent work, not site code (1, 2, 4, 6, 8, 9, 17 to 22).** Built as written by the agents and the coordinator; the site only shows their runs. Where a step of the site needs their numbers (2: the ad rounds in step 15, without the night test), step 15's Definition of Done is read through decision 2.
- **Money guards.** None of these decisions loosens a ChangeSet, an approval or a write guard. Two safety alerts change on his word and are named here, not hidden: the same-day spend alert of the messages-campaign guard is replaced by the nightly report (3), and the girls' pull guard is cancelled (5). The coordinator confirms with him that the first is meant. Steps 11, 13 and 15 keep their rule: the old and new sentence go to the owner before they are marked ready (G2).

### Cost notes for the build (the builder's, not the owner's)

- Decision 3: one read of the replies system's analytics per page per night; a cap on campaigns per run, a timeout, and a «—» row (never zero) when a read fails.
- Decision 14: each registration is incremental (only rows or files newer than the last registration mark, with a cap per run), never a rescan of the whole sheet and bank.
- Decision 15: the bank count is computed by a worker run and stored; screens read the stored copy, never Google per page view.
- Decisions 11 and 12: the cards on the home screen are built from data it already reads, or from a stored snapshot, and add no query to it (the one-read-per-request budget, D197).
- Decisions 20 and 22 are agent runs: the site gets no matching worker slot for them.
- Decision 17 (if the site ever holds the «seen» log or the keyword bank; today they are agent work): the log stores only a hash of the normalized link, the source and the first-seen date, unique on the hash, checked a batch at a time, with a retention window the owner sets; the keyword bank is deduplicated, has a size setting, and each source reads a bounded page (ordered by last use), never the whole bank.

## Owner request of 13 Dec, 18:18: the bank table «البنك»

Small; interface and read only. **No write to Meta, no money guard touched, no schema change planned** (a stored snapshot goes in a setting, as the home cards do). It joins the plan **after step 16** (the video bank), outside the numbered order of the table at the top (it adds no step to it);  its home-screen card follows the same stored-snapshot rule as the morning and end-of-day cards (D252).

**What it is.** A compact table on the media buyer: one row per **active product per country** (Syria, Jordan), with three counts: **can go down** (new + wronged once) · **running now** · **finished** (succeeded / failed / wronged twice). It appears in two places: a card on the home screen, and its own place under the video bank (a tab of the bank, not a new place: the four-places rule stands).

**Display only.** The table, the verdicts in it and the «wronged» count are shown to the owner and to Claude as a reference. **No ad round, ChangeSet, replacement picker or agent decision may read them as a decision** (a decision rests on the order system's confirmed orders, not on Meta's purchase alone). The pixel-based success below is the owner's own definition for this table, said as such; it is not a second truth.

**Where the numbers come from.**
- The status of each video is the status column of **each country's sheet tab «بنك الفيديوهات»** (the owner named the sheet as the source of truth for this table; read-only). This is a **deliberate exception** to «the production card counts ready videos from the site's bank» (step 6, D251): that count is unchanged, and the two are reconciled when step 16 gives the site's bank its rows. The existing sheets adapter reads at most 200 rows and 12 columns at once: **a bank larger than that needs a paged range read, which is a change to the adapter with its own review**, not a loop around it.
- Joined with the ads manager's runs **per video number**: ad names carry `{PRODUCT}_V{nnn}`; «JO» in the ad or campaign name = Jordan, otherwise Syria. A video that cannot be joined to a product or a country shows as «—», never zero and never guessed.
- **Old archived videos are excluded** (the owner marks which ranges are archived) which ranges are archived in the settings (S2); the repo names no product or range.

**Definitions the owner approved** (the words are his; the numbers are his settings, S2, typed on the site, empty until he types them, and **never written in the repo**, G8):
- **Wronged («مظلوم»):** a run where Meta spent under his «wronged limit» on that video. A video wronged a second time never returns (the owner's rule; the count «twice» is a setting, S2).
- **Succeeded:** cost per **real order** at or under his «success limit», where a real order = the pixel's purchases divided by his pixel-to-real factor. **Failed:** above it.
- Until a limit is typed, the rows that need it show «—» and the table says which setting is empty; nothing is judged on a guess (as the low-bank limit of the production card, D251).

**Definition of Done**
- [ ] The table is built by code (`src/core`): one pure function from the sheet's statuses and the per-video runs to the three counts per product per country; every count has its source and «ليش؟» (`src/lib/glossary.ts`).
- [ ] A worker run computes it and stores a snapshot; the home card and the bank tab read the stored copy (one read, no Google call and no per-video query on a page view, D197). The snapshot says the hour it was built.
- [ ] The sheet is read with a cap per run and a timeout (paged ranges: see the adapter limit above); a failed read keeps the last snapshot and says it is old (never zero).
- [ ] The wronged and success limits and the pixel factor are settings the owner types (S2); their old values stay in the settings version history.
- [ ] The same stored numbers are Claude's **reference for every bank check** (read-only, numbers only: product, country, counts; no sheet link, no ad token): through the existing read door for agents (scoped read-only token, `assertClean`/`refuseIfPrivate` on what it returns), the exact door decided when built.
- [ ] **Its own classification (the owner's three definitions), not step 16's states and proposed limits; it does not feed them.** The coordinator reconciles the two when step 16 is built. Interface rules: UI kit only, plain Arabic without jargon, «شو هاي الصفحة / الخطوة الجاية / فرجيني», 40/44/48/52 heights, a phone layout checked. Tests; G3 green; a draft PR of its own.
- [ ] No write to the sheet, to Meta, or to the bank rows.

**Waits for:** step 16 (the bank rows and their state) and the owner typing his limits (S2).

## Owner decision of 13 Dec, 18:55: the media buyer is the HUB (H1–H4)

Ahmad: «تم اعمل هيك» — the media buyer is the hub every Zaki system and agent reads from and writes to, so that no task is ever lost again. Why: a task for Hermes sat on the site as «new» all day: Hermes never reads the site, nobody pushed it, and nothing noticed it never started.

**Before any code (H0, the coordinator's order):** the impact table `docs/design/hub-impact-table.md` — which repo sends, which reads, the contract and its version, the risks (money / stock / customer data), and exactly what each OTHER repo must add. The coordinator writes one prompt per affected repo from it. **No contract carries customer data (name, phone, address) or an ad token, and nothing here moves money.**

Four steps, **one draft PR each, each OFF by default behind a switch in the settings, additive migrations only** (`node scripts/release-guard.mjs migrations` says «all additive»); the numbers (N minutes, the fallback order) are the owner's settings (S2), typed on the site, never in the repo (G8):

| # | Step | What it does | Reuses |
|---|---|---|---|
| H1 | Agents read their own tasks | Every agent (Claude sessions, Muse, Hermes, any future one) pulls ITS open tasks with ITS OWN token and writes back «بلّشت» (started) and «خلصت» (done, with proof). Tokens are made from the site's settings, never server env vars. An agent sees only its own tasks: **today this is NOT true in the code** (`list_tasks` and `get_approvals` return everything to any read token, and `update_task` has no ownership check), so H1 forces `assignee` to the token's agent for tasks and handoffs, refuses `update_task` on a task that is not the caller's, and keeps approvals out of an agent's reach — a test for each. | `list_tasks`, `update_task`, `get_handoffs`, `/api/v1/handoffs`, `/api/mcp/tokens`, `agent-seen.ts`, `PROOF_RULE` — extend, do not rebuild |
| H2 | Start watchdog | A task with a due time and no «بلّشت» within N minutes (N a setting, empty until the owner types it; while it is empty the guard stays off) is flagged «ما بلّشت», offered to the next executor in the fallback order (Claude last), and fires ONE notice to the owner (a new notice kind with `asleep: "hold"`: held while the owner's sleep switch is on, never a coded clock window). It only sets a flag and opens a handoff: it never changes `assignee`, `executor` or the task's status, and it offers to Claude only inside the existing daily cap of stuck steps. The same for «بلّشت» with no «خلصت» by its deadline. | the one clock (`runWatchdog`), the queue and presence of steps 3-A and 4-B, `notify-plan.ts` |
| H3 | Reads FROM the other systems | Read-only doors, each linked from that site's own settings: the order system (orders, confirmation, stock: reuse what exists), «المشهد» (clip bank, video bank, Hermes job board), Zaki Workspace (`/api/v1` tasks). A «الربط» screen shows one line per source: connected · last read · error. Reads are stored; no per-view call (D197). | `src/adapters/oms.ts`, `workspace-door.ts`, the stored-snapshot rule of D252 |
| H4 | Doors FOR the other systems | A read-only door with **one token per consuming system** (an extension of `ApiToken`: its own prefix and a new scope name per door; sha256 only, shown once; never reusing the MCP read paths), each door returning an explicit field list and **never** approvals, other agents' or people's tasks, task notes, ad-account or page ids, budgets or spend limits, or any token — no customer data: «المشهد» reads the video bank and test results (this answers «المشهد»'s open question: the source is option (b), the media buyer's door), Workspace reads the agents' tasks, the order system reads campaigns. | the `/api/v1/*` doors and the contracts' pattern |

**Contract of the doors (shape only, before H4 is built): `docs/HUB_READ_CONTRACT_AR.md` (`hub-read.v1`: the video bank and the test results for «المشهد», and what the site expects back from «المشهد» as `mashhad-ready.v1`).**

**Order:** H0 (the table, this change) → H1 → H2 → H3 → H4, each after the owner's word on the switch. H2 needs H1 (there is no «بلّشت» to wait for before it exists). H3/H4 need their counterpart repos to add the other half (listed in the table).

**Definition of Done (for each step):** a draft PR of its own; the switch OFF by default; an additive migration; Arabic UI text without jargon for the owner; privacy check on every text that crosses a contract; tests, including «no customer data and no token in any payload»; G3 green; STATE/PROGRESS/DECISIONS updated; nothing that creates or reassigns a live task without the owner's word (G10); stored text from another system passes `refuseIfPrivate` on arrival and reaches no model unless it passes `assertClean`.


## Owner's plan of the night of 16 Dec (collected by the coordinator; D304–D308)

Everything here is OFF by default, one PR per step, merged when green. Order chosen by the build session, after the step in hand:

1. **Bank of videos and group rules** — `docs/design/bank-groups-plan.md` (B1 merged, B2 migration open, then B3 Drive reader, B4 settings screen and progress bar, B5 verdicts and pull, B6 success analysis, B7 Syria group rules, B8 doors, B9 sheets off). Text and video link only, **no pictures**. «المشهد» and the sheets are cancelled. Every number per country and season on one settings screen (D304).
2. **Task slots (D306/D307):** the 17 tasks each in its own slot, five families with a colour and a filter strip inside «المهام»; the ads tasks on their own page inside «الإعلانات». Slots are built empty and off; the four missing ones (38, 92, 99, 101) are added. Four places stay four.
3. **Two hunts (D305):** «صيد المنتجات الرقمية» (92) and «صيد المنتجات التصنيعية» (36, lines «تصنيع» and «استيراد», the 9-day cycle), each with its own result type, card, filter, schedule, sources, cycle and «شفناه» log. After the bank.
4. **The mobile app with self-update, then the Windows program (D308),** each its own PR, after the site and the night's plan.

No task is switched on by this plan: that is the owner's word.
