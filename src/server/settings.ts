/**
 * SETTINGS WITH VERSIONS (spec 13.5 «Setting بنسخ ورجوع»). Every change writes a new version; `restoreSetting`
 * brings an old one back as a NEW version (history is never rewritten). Defaults come from the spec (16.2, 6.4,
 * 6.5) and are used until the owner changes a value.
 */
import { DEFAULT_TEAM_STALE_MIN } from "@/core/ops";
import { STARTING_AD_RESULTS, STARTING_BANK_FLOW, STARTING_VIDEO_VERDICT } from "@/core/starting-values";
import { DEFAULT_START_WATCH, type StartWatchSettings } from "@/core/start-watch";
import { DEFAULT_PULL, type PullSettings } from "@/core/video-pull";
import type { WorkLogEntry } from "@/core/work-log";
import { DEFAULT_BANK, EMPTY_SNAPSHOT, type BankSettings, type BankSnapshot } from "@/core/bank-table";
import { EMPTY_VIDEOS } from "@/core/hub-results";
import { DEFAULT_HUB_AGENTS, type HubAgentsSettings } from "@/core/hub-agents";
import { DEFAULT_HUB_READ, type HubReadSettings } from "@/core/hub-read";
import { DEFAULT_HOME_CARDS, DEFAULT_PRODUCTION, type HomeCards, type ProductionSettings } from "@/core/site-cards";
import type { Prisma } from "@prisma/client";
import { cache } from "react";
import type { OwnerRates } from "@/core/currency";
import { DEFAULT_REJECTION_RULES } from "@/core/rejection";
import { emptyUi, type UiConfig } from "@/core/customize";
import type { ProductConflict } from "@/core/markets";
import { DEFAULT_RING, type RingSettings } from "@/core/ring";
import { DEFAULT_ASLEEP, type AsleepSetting } from "@/core/presence";
import { DEFAULT_SUMMARY_BOOK, type SummaryBook } from "@/core/summary-source";
import { DEFAULT_STUCK, type StuckSetting } from "@/core/stuck-rule";
import { DEFAULT_SILENCE_RULE, DEFAULT_WINDOW_STARTS, type SilenceRule, type WindowStarts } from "@/core/task-window";
import { DEFAULT_MODE, type NightPermission, type OwnerMode } from "@/core/mode";
import { DEFAULT_RULES, type CampaignRules } from "@/core/rules-v2";
import { emptyBook, type TopicBook } from "@/core/telegram-topics";
import { db } from "./db";
import { audit } from "./audit";
import { forget } from "./memo";

export const DEFAULT_SETTINGS = {
  "attribution.window": "7d_click",
  "economics.fx_fee": 0.01,
  "economics.overhead_factor": 0.97,
  "economics.profit_min_share": 0.3,
  "economics.default_C": 0.65,
  "economics.default_D": 0.75,
  /** v6 · P11 — the owner's exchange rates: how many units of a currency make one dollar, and when he wrote it. The pegged defaults live in src/core/currency.ts */
  "currency.rates": {} as OwnerRates,
  /** v6 · P11 — market → the ad account (`act_…`) its videos are uploaded to, when the owner has more than one that could take them (src/core/launch-guard.ts) */
  "creative.upload_accounts": {} as Record<string, string>,
  /** v6 · P11 — product codes the last OMS pull found saying two different things (src/core/markets.ts) */
  "oms.product_conflicts": [] as ProductConflict[],
  /** T11 · D188 — the market the owner confirmed for a product whose market nobody knew (a suggestion he pressed confirm on): product code → country code. Read by the country screens (videos) only */
  "country.product_markets": {} as Record<string, string>,
  "truth.confirm_window_h": 24,
  "budget.split": { scale: 0.7, test: 0.2, new: 0.1 },
  "rules.loser_spend_x": 2,
  "rules.return_stop": 0.32,
  "scale.proof_days": 3,
  "scale.min_confirmed": 5,
  "scale.step_pct": 0.2,
  "scale.step_hours": 48,
  "scale.max_week_pct": 0.5,
  "scale.learning_guard_hours": 72,
  "scale.max_steps_per_day": 1,
  /** the most a product may spend per day, USD, by product code — above it the ladder stops (spec 6.5 «سقف المنتج») */
  "scale.product_caps": {} as Record<string, number>,
  /** agents' daily caps in USD (spec 11.2) and the monthly cap for all of them */
  "agents.daily_caps": { M01: 0.5, M02: 3, M03: 3, M04: 1, M05: 2, M06: 2, M07: 2, M09: 1, M10: 5, M11: 0.5, M12: 3 } as Record<string, number>,
  "agents.monthly_cap": 80,
  /** audit A16: the most Claude's paid interface may cost the tasks in a month (USD). 0 = no call at all */
  "tasks.claude_cap": 0,
  /** v7 · step 2 (D244): the window a NEW task starts with, by the kind of its doer — grace (minutes after its time before «فاتت») and silence (minutes before «انقطعت»). Today's numbers until the owner types his own (src/core/task-window.ts) */
  "tasks.window_start": DEFAULT_WINDOW_STARTS as WindowStarts,
  /** v7 · step 2 (D244): how the silence limit follows a task's length: factor × length, between a floor and a ceiling (minutes) */
  "tasks.silence_rule": DEFAULT_SILENCE_RULE as SilenceRule,
  /** v7 · step 4-A (D247): what each doer has — an agent key → the needs it can meet (laptop_browser · muse_browser · server). Over the built-in ones (src/core/needs.ts); EMPTY until the owner says which agent is the laptop's */
  "agents.has": {} as Record<string, string[]>,
  /** v7 · step 4-C (D249): the lists a task picks its published summary's name and its source from (src/core/summary-source.ts) */
  "summaries.book": DEFAULT_SUMMARY_BOOK as SummaryBook,
  /** v7 · step 4-C: the ONE source the owner named for a summary: summary name → source. Only the owner writes it */
  "summaries.approved": {} as Record<string, string>,
  /** v7 · 9-A (D269): the Telegram topics (keys of the register) the owner marked «فيه بيانات زباين»: never a source of a result, never read. EMPTY until he marks them on the site */
  "results.customerTopics": [] as string[],
  /** v7 · 9-A2 (D273): the name (or key) of the Telegram topic where the owner's own requests are answered. EMPTY until he writes it: nothing is seeded from it before. The tasks whose results go to it are marked «طلبو المالك» once (`requestedBy`) */
  "results.ownerTopic": "" as string,
  /** v7 · step 3-A (D245): the hours the owner marks as an agent's sleep, by agent key («23:00» ← «07:00», Amman clock). EMPTY until he writes them: nobody is «نايم», as before (src/core/presence.ts) */
  "agents.asleep_hours": DEFAULT_ASLEEP as AsleepSetting,
  /** v7 · step 3-B (D246): «a stuck step goes to Claude by itself». OFF, with no cap and no way chosen: it only COUNTS what it would open until the owner types his daily cap AND chooses how far a fix goes (src/core/stuck-rule.ts) */
  "tasks.stuck_to_claude": DEFAULT_STUCK as StuckSetting,
  /** v7 · step 3-B (D246): the steps («job:node») a person marked «safe to do twice». Empty until he marks one; only the owner's door writes it */
  "tasks.safe_twice": { keys: [] } as { keys: string[] },
  /** v7 · step 3-A (D245): the connection to the Claude routine was refused (a refusal that sending again cannot change: 400 · 401 · 403 · 404). Set by the sender, cleared when the owner repairs it. While set, nothing is sent and the slots read «مستنية الاتصال» (src/core/routine.ts) */
  "routine.cut": null as { at: string; status: number | null; note: string; fp: string } | null,
  /** Workspace W2: which column of one board each stage of a person's task is (matched once by the owner) */
  "workspace.map": { boardId: null, columns: {} } as { boardId: string | null; columns: Record<string, string> },
  /** D134: the two columns a recurring task's card moves between, picked once by the owner */
  "workspace.jobs": { boardId: null, done: null, planned: null, since: null } as { boardId: string | null; done: string | null; planned: string | null; since: string | null },
  /** v7 · step 6 (D251): the production card — the task whose runs carry it and the low-bank limit (both typed by the owner; empty = not posted / nobody judged) */
  "cards.production": DEFAULT_PRODUCTION as ProductionSettings,
  // v7 · step 6 (D260): the clock time of each doer's registration of ready videos; empty until the owner types them
  "video.pull": DEFAULT_PULL as PullSettings,
  /** v7 · H1 (D261): the media buyer as the hub — an agent reads and moves only its own tasks and decisions, and says «بلّشت»/«خلصت» with a proof. Off until the owner switches it on. */
  "hub.agents": DEFAULT_HUB_AGENTS as HubAgentsSettings,
  /** owner request 13/12 18:18 (D270): the bank table «البنك» — the owner's sheets, words, limits and archived ranges; EVERY number empty until he types it (src/core/bank-table.ts) */
  "bank.table": DEFAULT_BANK as BankSettings,
  /** D270: the stored copy of the bank table (the hour it was built, the table, the last failure). Written by the worker, read by every screen and by Claude; no version history */
  "bank.snapshot": EMPTY_SNAPSHOT as BankSnapshot,
  /** v7 · hub per country (D276): a row per (video, country) with the owner's rule's verdict, built with the bank table and read by `/api/v1/hub/test-results`; packed, no version history */
  "bank.videos": EMPTY_VIDEOS as unknown,
  /** owner request 13/12, item 14 (D271): what each executor did, one entry per doer per day written at the end of its window; display only, newest last, at most 90 */
  "work.log": { entries: [] } as { entries: WorkLogEntry[] },
  /** v7 · H4 (D265): the doors for OTHER systems to read the bank of videos (and later the test results) with their own tokens. Off until the owner switches it on. */
  "hub.read": DEFAULT_HUB_READ as HubReadSettings,
  /** v7 · H2 (D262): the start watchdog — minutes after a task's time without «بلّشت» (empty = off) and the order of the doers it is offered to */
  "hub.start_watch": DEFAULT_START_WATCH as StartWatchSettings,
  /** v7 · step 6 part 2 (D252): the cards of the media buyer's home screen, built by code and kept as a snapshot (src/core/site-cards.ts) */
  "home.cards": DEFAULT_HOME_CARDS as HomeCards,
  /** the replies inbox limits (spec 9.3): above them message campaigns are not raised — src/core/replies.ts */
  "replies.limits": { maxUnanswered: 50, maxP50Min: 30, staleHours: 2 } as { maxUnanswered: number; maxP50Min: number; staleHours: number },
  /** audit A16: «the site runs these tasks» per agent — on, since when, and the task keys whose waking it took over (so switching off gives exactly those back) */
  "routine.claude": { on: false, since: null, switched: [] } as { on: boolean; since: string | null; switched: string[] },
  "routine.muse": { on: false, since: null, switched: [] } as { on: boolean; since: string | null; switched: string[] },
  "capi.purchase_on": "confirmed",
  /** the site's own clock jobs the owner switched OFF (src/core/worker-jobs.ts); empty = all run as always */
  "worker.jobs_off": [] as string[],
  /** T5 · D144 — the owner's «تجريبي / حقيقي» switch for writes to Meta (src/core/meta-write-mode.ts). A trial until he confirms «حقيقي» from «الربط» (who + when are kept); the server environment is not read */
  /** step 18: what a model reads for a staff member — «codes» (موظفة ١ · ٢) until the owner chooses «names» (src/core/staff-mask.ts); anything incomplete counts as codes */
  "ai.staff_names": { mode: "codes", by: null, at: null } as { mode: "codes" | "names"; by: string | null; at: string | null },
  "meta.write_mode": { mode: "dry_run", confirmedAt: null, by: null } as { mode: "dry_run" | "live"; confirmedAt: string | null; by: string | null },
  /** T6 · D150 — the owner's «إرسال أحداث الشراء لميتا» switch (src/core/capi-switch.ts). null = never saved (then the old server value, if any, counts); saved = off unless he confirmed «شغّال» (who + when) */
  "capi.send": null as { on: boolean; confirmedAt: string | null; by: string | null } | null,
  /** when the OMS address or token was last saved from the site (ISO): a failure before it is not counted against the OMS, and the worker pulls at its first turn after it (R-26) */
  "oms.linkedAt": null as string | null,
  "market.SY": { msg_channel: "whatsapp", min_age: 18, team_hours_until: "17:00", payment_note: "الدفع من حساب مالي برّا سوريا" },
  "market.JO": { msg_channel: null, min_age: 18, team_hours_until: null },
  "pages.codes": { SP: "صحة بلس", VP: "فيتا فارما", AJ: "أسرار الجمال" },
  /** the landing pages of each product (LP1 · LP2 …) — the launch wizard fills the link from here */
  "landing.pages": [] as { productCode: string; lpCode: string; url: string }[],
  /** v4 · D — the owner's awake / asleep switch (src/core/mode.ts) and what may run, and wake him, while he sleeps */
  "owner.mode": DEFAULT_MODE as OwnerMode,
  "owner.night_permissions": [] as NightPermission[],
  /** kinds of decision that may ring him while he sleeps («يصحّيني») */
  "owner.wake_kinds": [] as string[],
  /** v4 · F — the campaign rules v2 (src/core/rules-v2.ts): no amount of money until the owner types it */
  "campaign.rules": DEFAULT_RULES as CampaignRules,
  /** T9 · D168 — the Telegram topics register: each group's number and each topic's number, written by the owner from «الإعدادات ← الإشعارات». Empty until he writes it: nothing of it is in the code */
  "telegram.topics": emptyBook() as TopicBook,
  /** D226 — the red ring that repeats until it is opened: minutes between rings, how many more times, the tone and the vibration (src/core/ring.ts) */
  "notify.ring": DEFAULT_RING as RingSettings,
  /** D231 — the owner's mark on a campaign: `sales` or `other` (hiring, followers …); a campaign with no mark follows Meta's objective (src/core/campaign-kind.ts) */
  "campaign.kind": {} as Record<string, "sales" | "other">,
  /** D233 — the product the owner chose for a Drive folder the site could not place: folder key → { folder, code } (src/core/folder-map.ts) */
  "drive.folder_products": {} as Record<string, { folder: string; code: string }>,
  /** who gets which alert: a person's key → the Telegram chat id to reach them on (the owner's is TELEGRAM_OWNER_CHAT_ID) */
  "notify.contacts": {} as Record<string, string>,
  /** v3 · D — the least a video must spend (USD, over its last 7 days) before it is ranked as a winner. null until the owner types it: then twice the cost he aims for per order */
  "videos.min_spend": null as number | null,
  /** v3 · K — the owner's boards and fields of the team's tasks over the built-in ones (src/core/customize.ts); v6 · P8 (Q5): the pages and buttons it used to hold are no longer drawn */
  "ui.config": emptyUi() as UiConfig,
  /** v5 · P9 — the limits for the flags beside a team member (src/core/ops.ts). Empty until the owner writes them: no limit = no flag */
  /** LEGO PARITY P5 · D115 — «وضع التجربة»: sample numbers and examples. OFF unless the owner switches it on; on a production server nothing else turns it on (src/server/demo.ts) */
  "demo.enabled": false as boolean,
  /** D193 — «بريد المالك»: the address the site treats as the owner's (src/core/owner-email.ts). null = never saved: the server's OWNER_EMAIL counts, as before. Saving it never changes an account or its role */
  "owner.email": null as string | null,
  /** D198 — ad accounts to pull beside the ones `me/adaccounts` lists (act_…): an account the token reaches but Meta does not list for it. Empty until the owner adds one */
  "meta.extra_accounts": [] as string[],
  /** D202 — per ad account, the days of Meta's spend that were really pulled (ranges `{from,to}`): a day not in every account's ranges is «ناقص» in the numbers, never a small spend (src/core/coverage.ts) */
  "meta.coverage": {} as Record<string, { from: string; to: string }[]>,
  /** D218 — why an order was refused → which of the four sources it points at (ad · offer · shipping · unspecified). The starting table is src/core/rejection.ts; the owner's saved table is laid over it */
  "rejection.rules": DEFAULT_REJECTION_RULES as Record<string, string>,
  /** D218 — the owner's links that place spend in a country when a campaign's name does not: an ad account (`act_…`) → a country, a campaign-name prefix → a country (src/core/market-link.ts) */
  "country.links": { accounts: {}, prefixes: {} } as { accounts: Record<string, string>; prefixes: Record<string, string> },
  /** v7 · 1-B — the old open requests (made before a request had an end) that the owner chose to keep: «خلّيها» (src/core/old-requests.ts) */
  "approvals.old_kept": [] as string[],
  /** v7 · 1-B — when the owner last closed the note «انتهت بلا قرار» on the home (ISO): what ended before it is not told again */
  "approvals.ended_told_at": null as string | null,
  /** step 12 · «مين بينفّذ»: the owner's choice per kind of action (src/core/who-executes.ts). Empty = every row «حسب مستوى الحساب» = today's table. Written only by /api/autonomy/choices (logged, with what it widened). */
  "autonomy.choices": {} as Record<string, { mode: string; maxItems?: number }>,
  /** step 13 · the pause of a losing ad per ad account: only «manual» is stored (src/core/pause-gate.ts). Empty = every account «تلقائي» = today's rule. Written only by POST /api/accounts/[id]/pause-mode. */
  "pause.modes": {} as Record<string, string>,
  /** step 14 · the owner's rules per country: a country code → the part of the rules it changes (src/core/country-rules.ts). Empty = every country judged by `campaign.rules`, today's rules. Written only by PUT /api/rules/countries. */
  "rules.countries": {} as Record<string, Record<string, unknown>>,
  /** step 18 · the owner's list of Google sheet files (name + https link): key · label · url (src/core/sheet-target.ts). null = the three built-in files. Written only by PUT /api/sheets/files (owner only, logged). The site only opens a link, never reads or writes a sheet. */
  "sheets.files": null as { key: string; label: string; url: string | null }[] | null,
  /** step 16 · the owner's APPROVED limits for classifying a video (src/core/video-bank.ts). null = none approved: no video gets a verdict. Written only by POST /api/videos/limits (owner only, logged). */
  "video.limits": null as { limits: Record<string, number | null>; approvedAt: string; by: string } | null,
  /** step 16 · the last roll-up of every video's whole-run numbers and the limits the site PROPOSES from them (never in force until approved). Written only by the on-demand roll-up. */
  "video.lifetime": null as { builtAt: string; days: { from: string; to: string }; lives: unknown[]; proposal: unknown } | null,
  /** step 17 · the most a job the assistant plans may cost the model in a day before it asks the owner first (src/core/job-card.ts). null = the safe start. Written only by PUT /api/assistant/self-run-cap (owner only, logged). */
  "assistant.selfRunCap": null as number | null,
  /** B1 · the bank's flow numbers per country and season (src/core/bank-flow.ts): slots per product, the share that goes up first, the room for wronged videos, how many times a video may be wronged. null = nothing typed, nothing planned. Written by the settings door of the bank (B4). */
  "bank.flow": STARTING_BANK_FLOW as Record<string, unknown> | null,
  /** B7d · the template of the replacement group (src/core/group-replace.ts): Meta's copy endpoint and fields as the documentation names them, typed by the owner. Off, unverified, empty. */
  "group.copy": null as Record<string, unknown> | null,
  /** D323 · the owner's names, families and links of the task slots (src/core/task-slots.ts): only what he changed, over the catalogue. */
  "tasks.slots": null as Record<string, unknown> | null,
  /** The owner's mode for each built-in rule (src/core/rule-mode.ts): عارض · تنفيذي بزر تأكيد · تنفيذي, by the rule's name. null / a rule not in it = what it does today. */
  "rules.modes": null as Record<string, unknown> | null,
  /** The video verdict rules (src/core/video-verdict.ts): the owner's written rules (pieces: the group's state, the video's share of its spend, days, cost of a real order, times wronged → success / wronged / failed, stop or keep), the number of live videos a running group keeps, and the switch that lets the night round carry out the stops. the starting rules ARE the setting's own value (D372: the owner's dictated rules, every number editable on the rules page; never numbers in code), the stops off. */
  "video.verdict": STARTING_VIDEO_VERDICT as Record<string, unknown> | null,
  /** B7e · true = the night round also runs the group rules (propose raises/reverts/stops/replacements), the same proposals the owner's «اقترح التغييرات» press makes, through the same doors and autonomy level. Off by default: nothing changes until he turns it on. */
  "group.round": false as boolean,
  /** B9 · true = no sheet is read or written by the site (src/server/sheets-switch.ts). Off by default. */
  "sheets.off": false as boolean,
  /** B7 · the group rules per country and season (src/core/group-rules.ts): every N days an ad group is judged on its real cost per order. Off until a country is switched on. */
  "group.rules": null as Record<string, unknown> | null,
  /** B3 · the bank intake's numbers (src/core/bank-intake.ts): the tag each maker writes at the end of a file name, the kinds of file, the limits of a package. null = the owner's starting values. Written by the settings door of the bank (B4). */
  "bank.intake": null as Record<string, unknown> | null,
  /** B3b · packages the reader refused (a list of {package id, size, the limits it was judged by}, newest last), so a press does not download the same bad file again; a changed file (another size) or changed limits are tried again. Only content refusals are kept, never a network failure. Written by «اقرا هلق» only, 300 at most. */
  "bank.refused": [] as { id: string; size: number; cfg: string }[],
  /** D339 · the colour verdicts of the video rules, kept so the campaigns table shows them on its rows (src/core/verdict-snapshot.ts). Written only by «حدّث الحكم» (the owner), one row, no history. */
  "verdict.snapshot": null as Record<string, unknown> | null,
  /** D338 · each bank video's whole life (how many ads used it, its real orders, its spend) as the last «حدّث الحالات» counted it: the bank page reads this stored copy, never the ads. Written by that pass only. */
  /** D354 · the ad accounts the owner does not want on the ads page (Meta ids): hidden from the page and its filters, never removed or stopped. Written by the owner from the accounts card in the settings. */
  "ads.hidden_accounts": [] as string[],
  /** D359 · campaigns that are somebody else's (Meta ids): their spend leaves the numbers and they leave the ads page, never stopped or removed in Meta. The owner takes one off with a button on «صرف بلا منتج». */
  "ads.hidden_campaigns": [] as string[],
  /** D368 · the product the owner said a campaign is (Meta campaign id → product code) when its name does not say: the structure sync keeps it (it would otherwise wipe a product it cannot read from the name). Written only by «حدّد المنتج». */
  "campaign.products": {} as Record<string, string>,
  /** D363 · «ابنِ مجموعة بديلة»: how many bank videos go into the new group (src/core/group-build.ts). The owner's number; 5 to start. */
  "group.build": null as Record<string, unknown> | null,
  /** D359 · the refusal codes whose CANCELLED orders are not a new customer (a copy of another order): they leave «طلبات جديدة» and the confirmation rate. Starting value: the duplicate (src/core/order-count.ts). An empty list counts everything. */
  "numbers.not_counted": ["DUPLICATE_ORDER"] as string[],
  /** D355 · D372 · the limits that give a video or a group its result (src/core/ad-results.ts): success under · fail over · «مظلوم» under a share · the last days · the least spend before a video with no sale fails (null = the fail limit). The starting numbers live HERE, in the rule itself, never in code; the owner changes them on the rules page. */
  "ads.results": STARTING_AD_RESULTS as Record<string, unknown> | null,
  "bank.lives": null as Record<string, unknown> | null,
  /** D353 · what the last whole walk of the owner's Drive folders saw, per product (one row written by the worker; never editable) */
  "bank.finals.last": null as Record<string, unknown> | null,
  "ops.rules": { stuckMax: null, noAnswerMargin: null, newDays: null, teamStaleMin: DEFAULT_TEAM_STALE_MIN, teamFillTask: "" } as { stuckMax: number | null; noAnswerMargin: number | null; newDays: number | null; teamStaleMin: number | null; teamFillTask: string },
} as const;

export type SettingKey = keyof typeof DEFAULT_SETTINGS;

/**
 * D201: one request reads a key once (a page asks the same setting from five places: 15 reads of `Setting` on the dashboard). The read is remembered for the request only — `cache` is per request — and a write made through
 * `setSetting` / `mutateSetting` moves `epoch`, which is part of the key, so a read after a write in the same request is a new read.
 */
let epoch = 0;
const readOnce = cache(async (key: string, _epoch: number) => (await db.setting.findUnique({ where: { key } }))?.value);

export async function getSetting<K extends SettingKey>(key: K): Promise<(typeof DEFAULT_SETTINGS)[K]> {
  const value = await readOnce(key, epoch);
  return (value ?? DEFAULT_SETTINGS[key]) as (typeof DEFAULT_SETTINGS)[K];
}

export async function setSetting(key: SettingKey, value: unknown, by: string | null): Promise<number> {
  const json = value as Prisma.InputJsonValue;
  const version = await db.$transaction(async (tx) => {
    const old = await tx.setting.findUnique({ where: { key } });
    const next = (old?.version ?? 0) + 1;
    await tx.setting.upsert({ where: { key }, create: { key, value: json, version: next, updatedBy: by }, update: { value: json, version: next, updatedBy: by } });
    await tx.settingVersion.create({ data: { key, version: next, value: json, changedBy: by } });
    return next;
  });
  epoch++;
  forget("numbers:");
  if (key === "ops.rules") forget("team:"); // the kept team's flags stand on these limits (a save, a restore, any way in)
  await audit(by ? { type: "user", id: by } : { type: "system" }, "setting.set", { type: "setting", id: key }, { after: value });
  return version;
}

/**
 * Changes a setting under a lock: the current value comes in, `fn` makes the next one — it may do other database work in the SAME
 * transaction (a merge of two boards moves their tasks while it rewrites the config: both happen or neither does) — and the result is
 * written as a new version. Two edits at once wait for each other, so neither overwrites the other. `fn` returns null for «no change».
 */
export async function mutateSetting<K extends SettingKey, R>(
  key: K,
  fn: (current: (typeof DEFAULT_SETTINGS)[K], tx: Prisma.TransactionClient) => Promise<{ value: (typeof DEFAULT_SETTINGS)[K]; result: R } | null>,
  by: string | null,
): Promise<{ version: number; value: (typeof DEFAULT_SETTINGS)[K]; result: R } | null> {
  const out = await db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`setting:${key}`}))`;
      const old = await tx.setting.findUnique({ where: { key } });
      const made = await fn((old?.value ?? DEFAULT_SETTINGS[key]) as (typeof DEFAULT_SETTINGS)[K], tx);
      if (!made) return null;
      const json = made.value as unknown as Prisma.InputJsonValue;
      const next = (old?.version ?? 0) + 1;
      await tx.setting.upsert({ where: { key }, create: { key, value: json, version: next, updatedBy: by }, update: { value: json, version: next, updatedBy: by } });
      await tx.settingVersion.create({ data: { key, version: next, value: json, changedBy: by } });
      return { version: next, value: made.value, result: made.result };
    },
    { timeout: 20_000 },
  );
  epoch++;
  forget("numbers:");
  if (key === "ops.rules") forget("team:");
  if (out) await audit(by ? { type: "user", id: by } : { type: "system" }, "setting.set", { type: "setting", id: key }, { after: out.value });
  return out;
}

/** Brings back an old version as a new one. */
export async function restoreSetting(key: SettingKey, version: number, by: string | null): Promise<number> {
  const old = await db.settingVersion.findUnique({ where: { key_version: { key, version } } });
  if (!old) throw new Error(`no version ${version} of ${key}`);
  return setSetting(key, old.value, by);
}
