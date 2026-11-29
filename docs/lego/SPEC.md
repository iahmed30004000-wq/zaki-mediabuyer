# LEGO — build prompt for Zaki Media Buyer

**Session:** Claude Code on the repo `iahmed30004000-wq/zaki-mediabuyer` (the live site mediabuyer.zakiai.io).
**Model:** Sonnet. **To the owner:** Arabic (Jordanian, simple), no technical words. **Code and fields:** English.

---

## 1. ROLE

You are the senior engineer of Zaki Media Buyer (Next.js 14, Prisma, Tailwind theme tokens, a strict UI kit). You EXTEND the existing site. You do not start a new app and you do not fork what already exists. You also design the final look yourself, inside the site's theme, to a very high bar (section 2.4).

## 2. CONTEXT

### 2.1 What the owner approved (30/11/2026)

The owner (Ahmad: not a programmer, judges everything on his phone first) approved a clickable mockup called «ليغو». Two earlier looks were rejected as ugly and "specialist" (his words: like ManyChat or Odoo). What he approved, and what you build:

1. **One grammar everywhere.** A *piece* («قطعة») is a coloured block that reads as one plain Arabic sentence. The words that can change are **white chips** inside the sentence. A tap on a chip opens a short list; choosing closes it. No forms, no settings panel per step.
2. **A task** = one trigger piece («إيمتى») + a chain of pieces snapped under each other. Adding a piece is one tap, in a tray of six colour families or on a suggestion row «شو بعدها؟». A new piece arrives complete, with sensible defaults.
3. **Three independent choices** per piece: the tool (the piece itself), the place (a system), the doer (an actor). The doer is a small **character** on the corner of the piece; a tap swaps him. The same piece can be done by the site itself, Claude, Muse, ChatGPT, a bot or a person.
4. **«المكتب»**: who is working now, drawn as an office. Every agent and every person sits at a desk with one line saying what he is doing, who is waiting, and who is cut off from a system.
5. **Rules** are sentences of the same grammar, each with a switch.
6. Two additions he asked for after approving: **any number of agents** (ChatGPT, Gemini, Grok and whatever comes next), and **goals** («هدف أسبوعي: 5000 لايك، 5000 دولار، 5000 أي شي» with «كيف نوصل؟»).
7. His guiding idea is Photoshop: a full kit of generic tools with which he can build every kind of task. Nothing about his business is written in code.

Optional visual reference, a private page: https://claude.ai/artifact/56Cd4cmidvBTUJMdmA5bNR. Read it only if you have a tool that can open it. Never ask the owner for a file: Appendix B describes the look fully.

### 2.2 What already exists (inspect before you write; extend, never fork)

- Rules of the repo: `CLAUDE.md`. State: `docs/STATE.md`. Reference: `docs/SPEC.md`. Progress: `docs/PROGRESS.md`. Decisions (last is D83): `docs/DECISIONS.md`.
- The map (`src/lib/nav.ts`): four places and the settings. It does not change.
- Tasks: `Workflow` (graph Json, schedule, per-node `executor` and `assignee`, `enabled`, `archivedAt`, versions), `WorkflowRun` (`nodeStates`), `Approval`, `Handoff`, `StandingOrder`, `Actor` (person | agent, `lastSeenAt`). Pure model in `src/core/workflow.ts` (`NodeSchema` is strict), `src/core/job-draft.ts` (seven verbs, each with a text box), `src/core/workflow-edit.ts`, `src/core/job-templates.ts` (six templates), `src/core/recipes.ts` (four site recipes).
- Screens: `src/components/tasks/` (`steps-builder.tsx`, `edit-steps.tsx`, `new-job.tsx`, `write-it.tsx` «اكتبها», `now-lanes.tsx`, `agents-strip.tsx`, `job-actions.tsx`, `tidy-panel.tsx`, `versions-sheet.tsx`), home sections in `src/components/home/`, rules at `/settings/rules`, team at `/settings/team`, connections at `/settings/connections`.
- Who is alive: `src/core/agent-state.ts`, `src/core/directory.ts` (people and agents are DATA; the repo is public, so no name is ever written in code).
- Connections as data: `src/core/connections.ts` (a key of one of our systems is made on that system's own tokens page and pasted once in «الإعدادات ← الربط»).
- Numbers: `src/core/numbers.ts` (`SET_KEYS`), `WATCH_METRICS` in `src/core/recipes.ts`. Campaign rules engine: `src/core/rules-v2.ts` (do not change its behaviour).
- Tools for agents: `src/server/mcp/tools.ts`, 24 tools, schemas frozen by `tests/mcp-schemas.snapshot.test.ts`.
- UI kit `src/components/ui`, tokens `src/lib/themes/palettes.ts` (`cat-1`…`cat-6` exist), ratchet `scripts/ui-rules.ts` with every metric at zero.

### 2.3 Where each approved screen lands (the map stays as it is)

| Approved in the mockup | Lands in the site |
|---|---|
| «المكتب» | `/tasks` (tab «هلق») becomes the office; the home section «مين شغّال» shows a short strip of it |
| Task list | `/tasks/all`, each card with a mini chain of coloured pieces |
| Building a task | `/tasks/new` and `/tasks/[key]/edit`; `/tasks/[key]` shows the chain with live lamps |
| «القواعد» | `/settings/rules` (sentence rules first; the campaign numbers editor and the standing orders stay below them) |
| Goals | a section at the top of the home and of `/numbers`; created and edited in a sheet |

### 2.4 The look (you design it)

The owner's words: «الإدارة وسير المهام لازم يكونوا بشكل خرافي، زي المكتب بس أجمل». Build it natively in the site's theme system (both themes, the two faces Changa and IBM Plex Sans Arabic, the six text sizes, the key edge instead of shadows). Appendix B lists what he liked. Spend the boldness on the pieces and the office; keep everything around them quiet. Judge every screen at 390 px wide first.

### 2.5 The phone is the product

*(Addendum from the owner, added after L0 was opened; it applies to every block from L0 on.)*

The owner uses the site as the installed app on his phone. Every LEGO screen is designed for 360–430 px first; desktop is the secondary layout.
- Navigation: the existing bottom bar stays. In the builder, a sticky dock above it holds «＋ قطعة» and «جرّبها». Nothing important sits at the top edge out of thumb reach.
- Sheets: everything opens as a bottom sheet with a handle; swipe down or the phone's back button closes it (history entry). Never a centered modal.
- The tray opens from the bottom like a keyboard, respects safe-area insets, and leaves the last piece of the chain visible above it.
- Touch: keys at least 44 px, word chips at least 36 px tall with enough gap to not mis-tap; nothing depends on hover. Long-press a piece to drag it (the up/down buttons stay). A short vibration on snap and on done, where the phone supports it.
- Text: sentences never below 14 px; chips wrap with the sentence; no horizontal scroll anywhere; the on-screen keyboard never covers the field being typed (visualViewport).
- Office on the phone: agents two desks per row, people three per row; pull down to refresh.
- Installed app: standalone mode, status bar color follows the theme, works on a mid-range Android over slow 4G (first screen under 2 s, motion only on transform and opacity).
- Quality gate for every block: screenshots at 360, 390 and 430 px in both themes, plus one desktop shot; the block is not done if any phone shot needs zooming or sideways scrolling.

## 3. TASK

Build in twelve blocks, L0 to L11. **One block per session and one pull request per block.** A green PR is released automatically, so every block must leave the site working and coherent. **No switch** (owner's order, D86): there is no «الشكل الجديد للمهام» setting and none is built. Every block replaces the old screen directly, in its place, so what merges is what everyone sees. The site must work at every merge: a screen is replaced only when its new version does everything the old one did (anything the old one did that the new one does not yet is kept reachable, in its place, until a block covers it).

In THIS session do **L0 only**.

### L0 — الأساس (nothing visible changes)
- Save this whole prompt as `docs/lego/SPEC.md` (verbatim). Add D84 to `docs/DECISIONS.md`: the owner approved LEGO on 30/11/2026 (pieces, office, sentence rules, goals, unlimited agents, permanent delete), and the kit gains the visuals of Appendix B. Add rows L0–L11 to `docs/PROGRESS.md`.
- `src/core/pieces.ts` (pure, tested): the catalog of Appendix A as data, plus `renderSentence`, `pieceToNode`, `nodeToPiece`, `suggestNext`, `validatePiece`, `instructionFor` (the words an agent reads for one piece).
- `NodeSchema`: add optional `piece`, `slots` (record of strings, bounded) and `otherwise`. A node without `piece` is a legacy step and stays valid. `label` stays the sentence, cut to 120 characters. Add the executor `agent`, whose doer is `assignee` (an Actor key), so any future agent needs no code.
- Additive migration only: `SystemRow` (key, name, icon, capabilities[], active, order), `SystemObject` (system, capability, label, permission, active), `ActorReach` (actorKey, system, state ok|limited|cut, way, note, checkedAt, updatedBy), `SlotValue` (piece, slot, value: what the owner typed, offered next time), `SentenceRule` (kind, segs Json, then, scope, enabled, order, source), `Goal`, `CounterDay` (key, day, value, source), and on `Actor`: `preset`, `thinks` (boolean), `look` (Json, the character). Seed `SystemRow` with the generic starter list of Appendix A.4 and nothing else.
- Done when: all checks pass, old tasks open exactly as before, the snapshot test is updated on purpose with the additive fields only.

### L1 — العدّة (kit)
New kit components in `src/components/ui`, shown on `/dev/kit`: `Piece`, `WordChip`, `PieceTray`, `SuggestRow`, `MiniChain`, `Character`, `Desk`, `OfficeRoom`, `GoalBar`. Map the six families to `cat-1`…`cat-6` (add tokens in `palettes.ts` for both themes only if truly needed). If a rule of the ratchet blocks a needed visual (a word chip inside a sentence is lower than a key), solve it inside the kit and record it in D84; never weaken a metric for screens.
Done when: `/dev/kit` shows every state (resting, selected, off, running, done, stopped, waiting for the owner) in both themes at 390 px.

### L2 — بناء المهمة
Replace the steps builder with the piece builder on `/tasks/new` and `/tasks/[key]/edit`; show the chain on `/tasks/[key]`.
- Trigger piece: the six patterns of A.3. Changing the time happens here, on the task page.
- Tray (six families, a grid of pieces) and «شو بعدها؟» (three suggestions from `suggestNext`, then «كل القطع»).
- Chip sheets by slot type (A.2). A value the owner types is saved to `SlotValue` and offered next time.
- Piece actions when tapped: who does it, up, down, copy, switch off, remove (with «تراجع»).
- Task menu: rename, change time, pause, copy, versions, and **delete permanently** (D85: owner only, a confirm sheet, not while running, a row in the audit log; archive stays as it is). Add «احذف كل المؤرشف» to the tidy panel.
- Legacy steps show as a «نص حر» piece and stay editable. A drawing that is not a plain line stays read-only, as today.
Done when: the owner can build, edit, reorder and delete a task with taps only, and a saved task is the same `Workflow` the tools already read.

### L3 — مهمة جديدة
Three doors on `/tasks/new`: «احكيها بكلامك» (extend the existing «اكتبها» so the assistant returns pieces; when the assistant is not connected, a pure keyword reader builds what it understands and says what it did not), «من قالب» (the eight shapes of A.5, merged with the six existing templates; no number, no name), «ابدأ فاضي».

### L4 — تحميل الشغل الحقيقي (tools for agents)
Additive changes in `src/server/mcp/tools.ts`: `get_jobs` returns for each node `piece`, `slots`, `sentence`, `instruction`; `push_jobs` accepts pieces. New tools: `push_systems` (systems and their objects), `push_directory` (actors, presets, reach), `push_sentence_rules`, `push_goals`, `push_counters`, `report_reach`. Every one validates, refuses customer data, supports `dry_run`, and is idempotent by key. The planner (Claude in the owner's main chat) will load the owner's real tasks, rules, agents and objects through these tools. **None of that data is ever committed to this public repo.**

### L5 — المكتب
`/tasks` («هلق») becomes the office.
- Rooms: «الوكلاء» and one room per team of the directory. A desk per actor: character, name, one line («عم يقرا من …» · «ناطر موافقتك» · «مقطوع عن …» · «جاهز» · «موقوف»), built only from what the site saw (runs and their node states, approvals, handoffs, `lastSeenAt`, reach). Never a guess, never an example.
- Top: three counters (working, waiting, cut off) and «ناطرين قرارك» with the existing decision cards.
- Desk sheet: what he is doing now, his tasks, where he reaches, and for a cut link what fixes it.
- «مكتب جديد»: presets of A.6 or a custom one, without limit. With more than twelve desks: rooms fold, silent desks group at the end, and a search appears.
- Everything `now-lanes` shows today stays reachable under the office.

### L6 — الوصلات ومين بينفّذ
- `ActorReach` shown in the desk sheet and, with advanced wording, in «الإعدادات ← الربط».
- Pure `bestActor(piece, slots)`: the site first when it can, then the agents in the order of their desks (the owner reorders desks in the office); a thinking piece only to an actor that `thinks`. A piece whose doer cannot reach its system shows it on the piece and on the desk.
- Default fallback for every piece: on failure, timeout or a cut link it goes to Claude through the existing handoff queue, then to the owner. `report_reach` keeps the table true without the owner.

### L7 — القواعد جمل
`/settings/rules`: sentence rules with the shapes of A.7, chips, «وإذا انكسرت», scope (all tasks or one), switch, copy, delete with «تراجع». A pure conflict check refuses a rule that contradicts another and shows which. Rules reach agents through `get_rules` (additive `sentences`) and the site checks what it can check itself (time window of approvals, the shape of a message it sends, a repeat inside a period). The campaign numbers engine is untouched; its values may be shown as sentence pieces bound to the same stored fields.

### L8 — الأهداف
- `Goal`: name, what is counted (a key of `SET_KEYS` or a `CounterDay` key, so it can be anything), unit, target, period (day, week, month), scope, «وإذا تأخرنا» (notify · ask for a plan · run a task).
- Pure `src/core/goals.ts`: reached, expected by now, needed per remaining day, state (ahead, on pace, behind), all nullable («—», never zero, never a guess).
- A goal is created as a sentence piece: «هدف (أسبوعي): نوصل (5000) (لايك) على (…)، وإذا تأخرنا (اقترح خطة)».
- Home and `/numbers`: a `GoalBar` per goal with the pace line («لازم 620 باليوم، وإحنا على 540») and a source badge with «ليش؟».
- «كيف نوصل؟»: the assistant proposes a plan as draft tasks inside a decision card; nothing runs before the owner says yes. A task can be tied to a goal, and a trigger «لما هدف يتأخر» exists.

### L9 — التشغيل
- A run driven by the site for piece chains: a site piece runs in the worker; an agent's or a person's piece becomes a handoff with its instruction and the short result of the piece before it; an approval piece is the existing approval; results are short, filtered for customer data, and kept with the node state.
- The chain lights up live on `/tasks/[key]/runs/[id]`: running, done with its one-line result, stopped and who took it over, waiting for the owner with the two buttons in place.
- «جرّبها»: a dry run that touches nothing and says for every piece who would do it, from where, which rules apply and what is missing.

### L10 — الموقع بينفّذ لحاله
Adapters so the site itself runs mechanical pieces where a connection exists: the pure ones first (remove repeats, keep only, pick top, count, compare, match, split, name), then one system per PR (orders system reads, Google Sheets rows, Drive watching, Telegram posting, Workspace posting and cards, a web address, n8n). If another Zaki system lacks an endpoint, do not touch that repo: write the gap in `docs/lego/GAPS.md` for the planner.

### L11 — الصقل
A full design pass on the office and the builder in both themes, motion (respecting reduced motion), empty and error states, guide entries in `src/lib/guide.ts`, keyboard and screen reader labels, speed on a slow phone, and `docs/STATE.md` brought up to date.

## 4. CONSTRAINTS

- Every rule of `CLAUDE.md` holds, the ratchet stays at zero, and the map does not change. A needed exception is a numbered decision, never a silent one.
- Additive migrations only. Old tasks, runs and tools keep working at every block. The 24 tools keep their names and inputs; changes are additive and the snapshot is updated on purpose.
- The repo is public: no person's name, no price, no threshold, no topic name, no key in code, tests or docs. Business data arrives through the screens or the tools.
- Keys and tokens are entered only in «الإعدادات ← الربط». Do not touch Coolify, production variables, secrets or `META_WRITE_MODE`.
- No customer data (name, phone, address) in any piece, result, log or instruction.
- Spending, creating and deleting on Meta stay behind the existing approval path. A piece never bypasses a ChangeSet.
- UI text: simple Jordanian Arabic, and none of the words the ratchet lists as jargon. Screens show real rows or «—».
- Phone first: every action reachable with one thumb at 390 px, no sideways scroll, targets big enough to tap.
- Permissions come from the existing roles (`can()`): only the owner changes a task's pieces, rules, goals, desks and links unless the roles table already says otherwise; a goal counted in money needs `money.view`.
- Do not improve or restructure anything outside the block you are on. Propose it in the summary instead.

## 5. OUTPUT FORMAT (end of every block)

1. A summary for the owner in Arabic, five lines at most, no technical words: what he can do now that he could not, and where to tap to see it.
2. Screenshots at 390 px, light and dark, saved under `docs/lego/shots/<block>/` and listed.
3. For the planner, in English: files changed, the migration name, decisions added, anything you chose not to do and why.
4. The four checks with their results, and the PR link.
5. Then STOP. The owner starts the next block, in this session or a new one, with: «كمّل البلوك اللي بعده من docs/lego/SPEC.md».

## 6. QUALITY GATES

- `npm test`, `npx tsc --noEmit`, `npm run ui:baseline` (every count zero) and `npm run lint` all pass.
- The migration runs on a copy of the current schema and is additive.
- Every pure function added has tests, including the refusals (a piece without its system, a rule that conflicts, a goal with no number yet).
- A non-programmer can do the block's main action without reading an instruction. If it needs a label that explains, redesign it.
- Both themes look intended, not inverted. Reduced motion is respected.
- Ask yourself before the PR: would the owner call this screen «خرافي»? If not, it is not done.

## 7. ACTIVATION

Read `CLAUDE.md`, `docs/STATE.md`, and the files of section 2.2. Then carry out **L0** and stop with the output of section 5. Do not ask the owner questions: where this prompt is silent, choose what keeps the site simple for him and write the choice in the summary for the planner.

---

## Appendix A — the catalog (generic, safe for a public repo)

### A.1 Families

| key | name | what it is for | who can do it |
|---|---|---|---|
| get | جيب | bring information from anywhere | whoever reaches the system |
| proc | رتّب | filter, count, compare (no model) | the site |
| ai | فكّر | understand, write, make | an actor that thinks |
| flow | قرّر | wait, check, approve | the site and the owner |
| ppl | ناس | hand over, ask, remind | the person or agent named |
| out | طلّع | publish, save, carry out | whoever reaches the system |

### A.2 Slot types

`sys` (a system that has the piece's capability) · `what` (an object of that system for that capability, plus typed values) · `pick` (generic presets plus the owner's `SlotValue`) · `num` · `dur` (30 دقيقة، ساعة، ساعتين، لآخر اليوم، بلا مهلة) · `time` · `actor` (from the directory; `all` or people only; optional «بلا») · `actors` (several) · `cond` (a number of `SET_KEYS` or a counter + أكتر من / أقل من + a value or a named rule value, or the owner's own words) · `metric` · `text`.

### A.3 Trigger patterns

كل يوم (one or more hours) · بأيام محددة (days + hours) · كل (period, from, to) · مرة وحدة (day, hour) · لما (an event: a new file arrives, a card is marked done, a message that starts with a word, another task ends, a number crosses a limit, a goal falls behind) · بكبسة مني.

### A.4 Pieces

Sentence in Arabic, slots in braces. `cap` is the capability the system must have. `→` is the node type when it is not `step`. `tail` is a second line inside the piece.

**get**
- `read` اقرا {what} من {sys} · cap read
- `search` دوّر على {what} بـ{sys} · cap search
- `watch` راقب {what} على {sys} · cap watch

**proc**
- `dedupe` شيل المكرر مقابل {pick: السجل · الشيت · البنك · آخر 30 يوم}
- `filter` خلّي بس اللي {cond}
- `top` اختار أقوى {num} حسب {pick: التقييم · المبيعات · الأحدث · الأرخص}
- `calc` احسب {metric}
- `compare` قارن مع {pick: مبارح · آخر 7 أيام · الأسبوع الماضي · مرجع القواعد}
- `count` عدّ لكل {pick: شخص · منتج · صفحة · يوم · سبب}
- `match` طابق مع {what}
- `split` وزّع على {actors} {pick: حسب الأداء · بالتساوي · بالدور}
- `name` سمّي ورقّم بنمط {pick: the patterns of src/core/naming.ts}

**ai**
- `sum` لخّص بـ{pick: سطرين · 12 سطر · تقرير كامل}
- `classify` صنّف لـ{pick}
- `score` قيّم {pick: من 10 · من 100}
- `write` اكتب {pick: قائمة · رسالة · تقرير قصير · سكربت فيديو · منشور}
- `extract` طلّع {pick: الشكاوى · الأسعار · الروابط · الأسماء}
- `see` شوف الفيديو واقرا {pick: اسم العبوة وشكلها · النص على الشاشة · ملاحظات السياسة}
- `deep` ابحث بعمق عن {text}
- `image` اعمل صورة: {what} بـ{sys} · cap image
- `voice` اعمل صوت: {what} بـ{sys} · cap voice
- `video` اعمل فيديو: {what} بـ{sys} · cap video

**flow**
- `approve` استنّى موافقتي على {text} · tail: وإذا رفضت: {pick: وقّف · ذكّرني بعد ساعة · رجّعها لـClaude يعدّل} · → approval
- `if` كمّل بس إذا {cond} · tail: وإلا: {pick: خلّص بهدوء · نبّهني ووقّف · رجّعها لـClaude} · → condition
- `wait` استنّى {dur or لحد الساعة {time}} · → wait

**ppl**
- `hand` سلّم لـ{actor} واستنّى «تم»، مهلة {dur} · tail: وإذا ما إجا رد: {pick: تذكير كل ساعة · بلّغني · حوّلها لحدا تاني · كمّل بدون رد}
- `ask` اطلب من {actor}: {text}
- `remind` ذكّر {actor} {pick: مرة وحدة · كل ساعة لحد وقت · بعد 48 ساعة}
- `draft` جهّز مسودة لـ{actor: people} على {pick: واتساب · تيليجرام · الورك سبيس} (the owner sends it himself)
- `audit` شيّك {num} عيّنات من شغل {actor}
- `msg` ابعت رسالة لـ{actor} على {sys} · cap msg

**out**
- `post` انشر بـ{what} على {sys} · tail: المنشن: {actor or بلا} · cap post
- `rows` سجّل بـ{what} على {sys} · cap rows
- `save` احفظ بـ{what} على {sys} · cap save
- `upload` ارفع على {what} بـ{sys} · cap upload
- `publish` انشر منشور على {what} · cap publish
- `card` حدّث الكرت: {what} · cap card
- `act` نفّذ {what} بـ{sys} · cap act (the object's own permission decides: yellow inside a rule, red asks the owner first)
- `actif` إذا {cond} نفّذ {what} بـ{sys} · cap act
- `notify` نبّهني {pick: بصمت · برنّة · برنّة عالية} · → notify

Next-piece suggestions (`suggestNext`), first three shown: start → read, search, watch, hand · read → filter, calc, count · search → dedupe, extract, score · watch → dedupe, see, name · dedupe → score, top, rows · filter → top, write, count · top → approve, deep, post · calc → actif, compare, post · compare → sum, notify, post · count → sum, post, rows · match → name, save, notify · split → act, post, msg · name → save, upload, rows · sum → post, msg, approve · classify → count, if, post · score → top, rows, filter · write → approve, hand, post · extract → dedupe, score, rows · see → match, name, classify · deep → rows, approve, post · image → approve, publish, save · voice → video, save, approve · video → upload, approve, post · approve → act, publish, post · if → notify, act, post · wait → read, search, remind · hand → act, msg, card · ask → sum, audit, post · remind → wait, notify, card · draft → approve, notify, post · audit → post, notify, card · msg → card, wait, post · post → card, msg, notify · rows → post, card, top · save → post, upload, card · upload → post, card, msg · publish → card, post, notify · card → post, msg, notify · act → post, card, notify · actif → actif, post, card · notify → card, post, msg.

**Starter systems (seed of `SystemRow`; generic names the owner can rename, add to or remove; objects are data, not code):**
نظام الطلبات (read, act) · الورك سبيس (read, watch, post, msg, card) · صفحات الهبوط (read, act) · نظام الردود (read) · بنك الفيديوهات (read, save) · الميديا باير (read) · مدير الإعلانات (read, act, upload) · مكتبة الإعلانات (search) · جروبات فيسبوك (search) · صفحات فيسبوك (search, read, publish) · انستغرام (search, msg) · تيكتوك (search) · يوتيوب (search, upload) · X (search) · متجر خارجي (read) · واتساب (read) · تيليجرام (read, watch, post, msg) · الإيميل (read) · Google Sheets (read, rows) · Google Drive (read, watch, save) · موقع شركة الشحن (read) · الويب (search) · أداة صور (image) · أداة صوت (voice) · أداة فيديو (video) · جهاز المالك (read, save).

### A.5 The eight shapes (templates; no number, no name)

صيد وتسجيل: search → dedupe → score → rows → post · جولة أرقام وحكم: read → calc → actif → post · تكليف ومتابعة: read → write → hand → card · مراقبة وتنبيه: read → if → post · إنتاج ونشر: write → video → upload → post · استلام وفحص: watch → dedupe → see → name → save · تقرير موحّد: read → ask → sum → post · فوّض وشيّك: hand → audit → card.

### A.6 Actor presets (an actor is a row; the list has no limit)

Agents that think: Claude · ChatGPT · Gemini · Grok · DeepSeek · GLM · Kimi · ميوز · هيرمز · وكيل على السيرفر · وكيل تاني (custom). Doers that do not think: الموقع · n8n · بوت تيليجرام · بوت الورك سبيس. People: موظف / موظفة (through the existing team screen).
An agent gets its work in one of three ways, chosen when the desk is made and worded for the owner without technical terms: it connects to the site by itself (the tools door with its own key), the site sends to it (an address or a bot), or it works from a browser under a person's eye. Each agent has its own key, scopes and `lastSeenAt`.

### A.7 Rule shapes (each: segments with chips · «وإذا انكسرت» · scope · switch)

- `ban` ممنوع {المحتوى · الأفكار · الفيديوهات · المصادر · الرسائل والمنشورات} اللي {بلده · لغته · فئته · عمره · فيه} {a value that depends on the field; the owner types his own}
- `banact` ممنوع على {أي منفّذ or one actor} {تسجيل الخروج من أي موقع · الموافقة بدال المالك · النشر من حساب غير حسابه · الدفع أو كتابة كلمة سر · …}
- `once` ممنوع يتكرر {نفس المنتج · نفس الفكرة · نفس الفيديو · نفس الرسالة} خلال {period}
- `halt` وقّف كل شي إذا {طلع تحذير نشاط غير عادي بأي موقع · فشلت 3 قطع ورا بعض · انقطعت وصلة مهمة · …}
- `must` لازم {target or كل تشغيل} {يكون فيها · تكون بصيغة · يخلص مع} {value}
- `mix` لازم {percent} على الأقل من {المصادر · الفيديوهات المرجعية · الأفكار} تكون {value}
- `time` {أي قطعة بدها موافقتي · تغييرات الحملات · الرسائل للفريق · النشر على الصفحات} بس {a time window}
- `appr` {حملة جديدة · صرف زيادة · رسالة لزبون · تغيير سعر · أي حذف نهائي · …} لازم بموافقتي
- `limit` إذا {a number} {أكتر من · أقل من} {value}
- «وإذا انكسرت»: ارفضه وكمّل · وقّف وارجع لـClaude · اسألني · نبّهني بس · صلّحه لحالك · أجّله للوقت المسموح · بدّل الصياغة · كمّل من غيره.

---

## Appendix B — what the owner liked (a starting point; make it more beautiful)

**The piece.** The whole block is one saturated family colour with light text; the yellow family carries dark text. Start side: a soft tile with the piece's icon. The sentence follows, the verb in the heavy weight. Changeable words are white chips with the family's dark colour as text, clearly tappable, wrapping with the sentence. A second, smaller line holds «وإذا…». Depth is the key edge, never a blurred shadow. Between two pieces a small tab of the upper piece plugs into the lower one, so the chain reads as snapped together. A new piece drops in with one short snap; a changed chip pops once.

**The doer.** A round badge overlapping the end corner of the piece holds the doer's character. A red ring and a worried face mean he cannot reach this piece's system. During a run, when a piece stops and another actor takes it over, the badge swaps in front of the owner.

**Characters.** Agents: a rounded square head, a dark visor with two eyes, an antenna whose lamp is the state (green working, gold waiting, red cut, white ready). People: a round head in a light tint of their colour, two eyes, a small smile, shoulders in their colour; the owner wears a small crown. Eyes blink now and then. No photos, no initials, no brand logos, and no likeness of any known toy figure.

**The office.** A wall on top with the title «المكتب», a clock at the real time and a window whose sky follows the hour (night with a moon, day with a sun). Under it three counters. Then «ناطرين قرارك». Then rooms: a tiled floor, a small sign with the room's name, a plant. A desk is a scene: chair, the character behind a desk, a monitor whose screen is the state colour and shows the icon of the piece he is on, three bouncing dots while working, a mug. An inactive actor is an empty chair at a dim desk. A red plug badge marks a desk with a cut link. Under each desk: the name on a small plate and one line in plain words.

**The tray.** It opens over the bottom like a keyboard: six family tabs (icon tile and name), one line saying what the family is for, a two-column grid of small pieces (icon, verb, a few words). One tap adds; the tray stays open; «تم» closes it. With a piece selected, the new one lands right under it.

**The task card.** Icon, name, the schedule in words, a row of small coloured squares (one per piece, each with its icon), the characters of everyone taking part, the last state, and the switch.

**A rule.** The same piece shape: red family for «ممنوع» and «وقّف», green for «لازم», gold for approval, time and limits; the switch sits inside the piece; a tap opens «وإذا انكسرت» and the scope.

**What he rejected before:** beige, literal toy studs, forms with many fields, four tabs of settings, grey cards with a thin coloured stripe, and words like API or MCP on the main screens.
