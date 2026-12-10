# 01 — Current state: where videos, hooks, links, numbers and tasks live today

Study date: 10/12/2026. Read-only study of this repo (`main` at `bd5be03`), plus the read doors of `zaki-command` and `zaki-ai-OSM`.
Nothing live was opened: no site, no Sheet, no Drive, no Meta. The two Google Sheets workbooks could not be read, so they are
treated as what the brief says they are: the current, failing store.

Every claim below cites the file it comes from. Line numbers are those of `bd5be03`.

---

## 1. The short answer

1. **A "video" has no single home.** It lives in five to six places that are stitched together only when a screen is drawn.
2. **The libraries Ahmad describes do not exist as data.** There is no table for a link, a hook, a B-roll clip, an ending, a call to buy,
   a selling point, a celebrity or a winning combination. There is a video bank counter and a creative file register. That is all.
3. **"No duplicate" is enforced in exactly one narrow place**: the exact bytes (MD5) of a file dropped in one Drive inbox.
   A link is never stored, so a link can never be refused. A re-encoded or renamed copy passes.
4. **The numbers per ad are already here and already honest**: Meta spend per ad per day, joined to OMS confirmed and delivered orders.
   What is missing is the bridge from an ad to the *pieces* of its video.
5. **The crowding is real and measurable**: 48 page routes, 80 database tables, 30 agent tools, 19 different tables that all mean
   "someone has to do something", and five to six redesign generations still visible in names and documents.

---

## 2. Map: where each thing lives

### 2.1 Videos

| What | Where | Evidence |
|---|---|---|
| The video bank (count per product, what is ready) | table `VideoBankItem`, unique only on (`job`, `vName`). No link, no hash, no file | `prisma/schema.prisma:1026`, `:1042` |
| Pushed into the bank by an agent | MCP tool `push_videos` → `applyVideos` | `src/server/push.ts:364-388`, `src/server/mcp/tools.ts` |
| The creative file (name, MD5, frames, status) | table `CreativeAsset`, `md5 @unique`, `dupOf` | `prisma/schema.prisma:649`, `:662`, `:677` |
| How a file enters | worker job reads one Drive inbox, hashes, renames, moves | `src/jobs/creative-intake.ts:60-61`, `src/core/creative.ts`, `src/core/drive-library.ts` |
| Cover candidates | table `ThumbnailCandidate` | `prisma/schema.prisma:727` |
| The videos board Ahmad sees | built at read time by merging bank rows with creative rows and ads | `src/core/video-board.ts` (`mergeBank`, `linkAds`), `src/lib/videos-board.ts`, `src/components/videos/board-view.tsx` |
| Bank target and ranking window | constants in code: `BANK_TARGET = 50`, `RANK_DAYS = 7` | `src/core/video-board.ts:16`, `:18` |
| Requests on a video (more like it, new hooks, to test, tired…) | table `VideoRequest` | `prisma/schema.prisma:1475`, `src/server/video-requests.ts` |
| A second, separate queue for "new hooks" | table `CreativeRequest`, written by the fatigue job. It has no screen | `prisma/schema.prisma:935`, `src/jobs/fatigue.ts:52` |
| The montage studio | a separate program on a local machine, reached by draft routes | `src/app/api/vidpattern/*`, `src/app/api/v1/vp/*`, `docs/STUDIO_DATA_CONTRACT_AR.md` |
| Outside this repo | Google Sheets written by Muse, three Drive trees, Hermes, Workspace cards | D222 in `docs/DECISIONS.md` ("the site neither reads nor writes Sheets") |

The board shows seven number cells per video and nothing else: no stills, no source link, no hook, no ending
(`src/components/videos/board-view.tsx`).

### 2.2 Hooks, clips, endings, selling points, celebrities, combinations

None of these is an entity. Searching `prisma/schema.prisma` (80 models) finds no table for any of them.
The only traces are:

- "new hooks" as a *kind of request* on a video (`REQUEST_KINDS` in `src/core/video-board.ts`), twice (see 4.1);
- "lessons" from a weekly ranking, written to table `Lesson` (`prisma/schema.prisma:919`, `src/core/weekly.ts`) and never shown:
  `loadReportsView` in `src/lib/launch-view.ts:231` has no caller;
- file naming rules that put a product code and a creative number in the file name (`src/core/naming.ts`).

So a "winning pattern" cannot be recognised today: the system knows which *ad* won, not which hook, clip and ending it was made of.

### 2.3 Links

There is no link table and no link column. Reference links that Muse collects go to a Sheet tab and a Telegram topic
(task «روابط فيديوهات التيست» in the live task file). Consequences:

- the same link can be collected twice, by two agents or on two days, and nothing notices;
- the rule "never from his own pages" and the rule "no Indian content" exist only as sentences in task rules;
- "two still frames for every link" has nowhere to be stored.

### 2.4 Numbers (performance and order truth)

This part is in good shape and should be reused, not rebuilt.

| What | Where | Evidence |
|---|---|---|
| Ad, ad set | `Ad`, `AdSet` | `prisma/schema.prisma:283`, `:259` |
| Meta numbers per ad per day | `InsightDaily` | `prisma/schema.prisma:315` |
| OMS orders tied to an ad (status only, no customer data) | `AttributedOrder` | `prisma/schema.prisma:352` |
| The daily truth (confirmed, delivered) | `TruthDaily` | `prisma/schema.prisma:438` |
| Real order cost factor | a setting with default 1.16: "real order cost = pixel cost × this factor" | `src/core/rules-v2.ts:24`, `:62` |
| Three-second views and full plays per ad per day | columns `video3s`, `thruplays` of `InsightDaily` | `prisma/schema.prisma:331-332` |
| A read door that already gives numbers per ad and day to another system | for the montage studio: spend, orders, delivered, three-second views ÷ impressions; only ads tied to a studio script | `src/app/api/vidpattern/ad-performance/route.ts`, `src/core/studio-contract.ts`, `src/jobs/studio-performance.ts` |
| Product economics (the inputs of break-even) | `ProductEconomics` | `prisma/schema.prisma:482` |
| Dollar targets and break-even | **not in the repo on purpose**: the repo is public (D21, `docs/DECISIONS.md`) | — |

All numbers are computed in code (`src/core`), a missing number is shown as «—», and every number carries its source
(`src/lib/glossary.ts`, `src/components/mb/num.tsx`).

### 2.5 Tasks, runs, results, Telegram

| What | Where | Evidence |
|---|---|---|
| A recurring task | table `Workflow`, 60 columns (schedule, doer, countries, steps, result topic, sheet targets, rules…) | `prisma/schema.prisma:1047` |
| One run of a task | table `WorkflowRun`: `summary` ≤ 300, `report` ≤ 6000, `metrics`, `artifacts` ≤ 10 (label, https link, text). **No image field** | `prisma/schema.prisma:1163`, `src/server/workflows.ts:109-112` |
| The clock | a watchdog every minute; by default the agent wakes itself and the site only writes "missed" | `src/jobs/watchdog.ts`, `src/core/watch-plan.ts` |
| How agents read and log | 30 MCP tools (`get_jobs`, `log_run`, `push_jobs`, …) | `src/server/mcp/tools.ts` |
| What the site sends to Telegram | plain text only: "<task name> خلصت" + the 300-character summary + one link. No picture, no button, no formatting | `src/adapters/telegram.ts:47`, `src/jobs/topic-feed.ts:201` |
| The 6000-character report | **never sent by the site**. It is shown only on the run page | `src/components/tasks/report-view.tsx` |
| The results page | a plain list, summary cut at 160 characters | `src/server/reports.ts:34` |
| Topics | 17 topic keys in 4 groups | `src/core/telegram-topics.ts` |

Two consequences matter for part 2 of this study:

- **The long walls of text in Telegram are written by the agents themselves**, not by the site. The site's own line is short.
- The site already has a structured report shape (`src/core/report-body.ts`: facts, tables, sections) but **no result card** and
  nowhere to put a picture.

---

## 3. Why it feels crowded: the count

| Measure | Count | Evidence |
|---|---|---|
| Page routes | 48 (38 real + 10 under `/dev`) | `src/app/(app)/**/page.tsx` |
| Places in the navigation | 4 + settings, but the dashboard is three levels deep | `src/lib/nav.ts:47-79` |
| Settings pages | 13, with 45 component files | `src/lib/settings-nav.ts`, `src/components/settings/` |
| Old addresses kept alive by redirect | 35 | `next.config.mjs` (`LEGACY_REDIRECTS`) |
| Database tables | 80, across 64 migrations | `prisma/schema.prisma`, `prisma/migrations/` |
| Agent (MCP) tools | 30 (the README still says 24) | `src/server/mcp/tools.ts`, `README.md` |
| Tables that mean "someone must do something" | 19 | see 4.2 |
| Worker job slots | 36 | `worker/index.ts` |
| Environment variables | 76 | `.env.example` |
| Decisions log | 1,869 lines, D1 → D235 in six weeks | `docs/DECISIONS.md` |
| Source files / test files / doc files | 1,151 / 432 / 749 | `src/`, `tests/`, `docs/` |
| Live checks recorded | 0 | `docs/STATE.md` |

The documents no longer agree with the code about the basic shape of the site: `CLAUDE.md` and `README.md` name the four places as
«الرئيسية · المهام · الأرقام · الإعلانات», while the code has «المكتب · المهام · القواعد · لوحة التحكم» (`src/lib/nav.ts:50-76`).

## 4. Duplicated concepts

### 4.1 The same idea built twice

- **Two "new hooks" queues that never meet**: `VideoRequest` kind "new hooks" (`src/server/video-requests.ts`) and `CreativeRequest`
  written by the fatigue job (`src/jobs/fatigue.ts:52`).
- **Two registers of a video**: `VideoBankItem` (what agents push) and `CreativeAsset` (what the intake job finds), merged only on read
  (`src/core/video-board.ts`).
- **The word «بانتظارك»** is both the inbox (`src/lib/nav.ts`) and a stage of a video (`src/core/ads-model.ts`).
- **The steps of a request** are named in three files that can drift: `src/core/video-board.ts`, `src/components/videos/board-view.tsx`,
  `src/core/workflow.ts`.

### 4.2 Nineteen tables for "work to do"

`Task`, `Workflow`, `WorkflowVersion`, `WorkflowRun`, `Handoff`, `VideoRequest`, `CreativeRequest`, `LaunchRequest`, `Approval`, `ChangeSet`,
`StandingOrder`, `SentenceRule`, `Goal`, `Notification`, `Alert`, `RunAlert`, `Report`, `Experiment`, `RoutineFire` (all in `prisma/schema.prisma`).
Several overlap in meaning: `Task` / `Handoff` / `VideoRequest` / `WorkflowRun` are all "someone must do X";
`Approval` / `ChangeSet` / `StandingOrder` all feed the same inbox; `Alert` → `Notification`, with `RunAlert` never shown.

### 4.3 Vocabulary

The same thing is called workflow, job, مهمة, ورك فلو, قطعة, خطوة, بلوك, handoff and تسليم across code and documents, and the documents
carry the marks of five to six redesigns (v3 … v6, LEGO, parity, rebuild).

## 5. Built but not running

| Thing | State | Evidence |
|---|---|---|
| Sending purchase events back to Meta | off by default | `src/core/capi-switch.ts:5` |
| The montage studio contract | draft, local only | `docs/STUDIO_DATA_CONTRACT_AR.md`, `src/app/api/v1/vp/*` |
| Demo data module | kept for the demo mode and still imported by 11 files behind the screens (`src/lib/*-view.ts`, `src/agents/consultant.ts`, `src/adapters/fixtures.ts`); no screen imports it: the UI ratchet counts 0 | `src/lib/mock/data.ts`, `scripts/ui-rules.ts` |
| Weekly lessons | written, never read | `src/lib/launch-view.ts:231` |
| `CreativeRequest` | written, no screen | `src/jobs/fatigue.ts:52` |
| `RunAlert` | written, never shown | `prisma/schema.prisma` |
| The "to test" button on a video | records a request only; it does not build a test | `src/server/video-requests.ts` |
| n8n flows | three JSON files marked old | `n8n/README.md` |
| Android app | 24 files, a separate release path | D234, D235 in `docs/DECISIONS.md` |

## 6. The no-duplicate rule, as it really works today

| Rule Ahmad wants | Enforced today? | Why |
|---|---|---|
| Never the same link twice | **No** | there is no link record |
| Never the same video twice (same bytes) | Partly | MD5 on one intake path only (`src/jobs/creative-intake.ts:60-61`); videos pushed by agents carry no hash |
| Never the same video under another name or after re-upload | **No** | MD5 changes with any re-encode; no picture-based fingerprint exists |
| Two still frames for every video or link | **No** | frames are extracted for covers only; links have no record |
| Never from his own pages | **No** | a sentence in task rules |
| No Indian content | **No** | a sentence in task rules |
| A combination never repeats until the bank is used up | **No** | combinations are not data |

So today the rule is kept by people and by agents remembering a sentence. That is exactly what the brief says must end.

## 7. What the other two systems offer (read doors only)

**OMS** (`zaki-ai-OSM`): `GET /api/v1/orders/attribution` gives, per order, the ad / ad set / campaign ids, product code, country, status
and the dates of each status, **with no customer data**. `GET /api/v1/ad-spend` and `GET /api/v1/products` exist too. Access is by system
tokens with scopes. The OMS holds **no content data** at all (no video, hook, influencer or selling point). The media buyer already
consumes the attribution door: that is where `AttributedOrder` comes from.

**Zaki Command** (`zaki-command`): one door per system, `GET {door}/api/v1/command/snapshot`. For the media buyer it carries daily ad
totals, rounds, the bank count per product and pending approvals (`src/core/command-snapshot.ts`). **No per-ad and no per-video data.**

Both repeat the two ecosystem rules this study must keep: no customer data to any model, and ad tokens never reach a model.

## 8. What could not be verified

- The two Google Sheets workbooks and the Drive folders (not opened, by instruction).
- Whether agents really log every run: the 9/12 task map says most rounds had not logged for three days.
- Which Telegram topics are really filled and by whom: the code shows the site sends only the short line.
- Anything about the live sites: the study never logged in.

## 9. Two rule texts that disagree (for Ahmad, see `06-decisions-for-ahmad.md`)

- The repo and the brief say *real order cost = pixel cost × 1.16* (`src/core/rules-v2.ts:24`). The 9/12 task map writes it as
  *spend ÷ (pixel purchases × 1.16)*. These give different numbers. **Settled on 10/12: multiplication is the rule** (Ahmad's
  written rule). The task map's wording for the night round is the one to correct, and it comes about a quarter lower than the rule
  for the same ad. This study edited no task: the correction belongs to the tasks sheet (decision 12).
- The bank target is 50 in code (`src/core/video-board.ts:16`) and in the 9/12 task map, and 90 in the brief.
