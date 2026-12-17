/**
 * «ابنِ مجموعة بديلة» (D363, the owner's order 17/12) — pure. When a group is stopped, the owner presses one button and the site builds a NEW ad group in the same campaign: the same product, the same page and the same daily budget, with the next videos
 * from the bank (how many is the owner's setting `group.build`, 5 to start), «multi-advertiser ads» off, every enhancement off — the very payloads of a launch (`adsetObject` · `creativeObject` · `adObject` of src/core/templates.ts, checked by the v27 guard).
 * Everything is created PAUSED, in one change that WAITS for the owner's press on the site (never by itself, whatever the level), is read back after it is made, and only then switched on. This file decides what the build is made of and says
 * in words what is missing; it writes nothing and touches nothing at Meta.
 */
import { z } from "zod";
import type { ChangeItemDraft } from "./changeset";
import { adObject, adsetObject, creativeObject, type LaunchCreative, type PlannedObject } from "./templates";
import { parseAdSetName, type Market } from "./naming";
import { assertV27Payload } from "./meta-v27-guards";
import { videoProblem } from "./launch-guard";

/** the owner's numbers for the build (`group.build`): how many videos go into the new group */
export interface GroupBuildRules {
  videos: number;
}
export const DEFAULT_GROUP_BUILD: GroupBuildRules = { videos: 5 };
export const MIN_BUILD_VIDEOS = 1;
export const MAX_BUILD_VIDEOS = 10;

export function buildRulesOf(raw: unknown): GroupBuildRules {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const n = o.videos;
  return { videos: typeof n === "number" && Number.isSafeInteger(n) && n >= MIN_BUILD_VIDEOS && n <= MAX_BUILD_VIDEOS ? n : DEFAULT_GROUP_BUILD.videos };
}

export const groupBuildSchema = z.strictObject({ videos: z.number().int("اكتب عدد صحيح").min(MIN_BUILD_VIDEOS, "فيديو واحد على الأقل").max(MAX_BUILD_VIDEOS, `${MAX_BUILD_VIDEOS} فيديوهات بالكتير`) }).nullable();

/** a bank video that could go into the new group (the bank's row joined to its registered creative by the Drive file) */
export interface BankCandidate {
  crCode: string;
  /** the bank's own number for the card («V183») */
  label: string;
  metaVideoId: string | null;
  /** the ad account the video was uploaded to (null: nobody recorded it) */
  metaAccountId: string | null;
  thumbnailHash: string | null;
  hookType: string | null;
  angle: string | null;
  conceptId: string | null;
  /** green · yellow · red · pending */
  policyFlag: string;
  status: string;
  createdAt: number;
}

export interface Picked {
  chosen: BankCandidate[];
  /** the candidates that were passed over, each with the reason in words */
  passed: { label: string; why: string }[];
}

/** Which videos go in: the bank's new videos of the product and country, oldest first (so they are used in the order they came), each one that has a Meta video in THIS account, is not red and is not excluded. */
export function pickVideos(cands: readonly BankCandidate[], o: { accountMetaId: string; accountCount: number; count: number }): Picked {
  const passed: Picked["passed"] = [];
  const ok: BankCandidate[] = [];
  let acct: string | null;
  for (const c of [...cands].sort((a, b) => a.createdAt - b.createdAt || a.label.localeCompare(b.label))) {
    if (!c.metaVideoId) passed.push({ label: c.label, why: "لسا ما انرفع لميتا" });
    else if ((acct = videoProblem(c.metaAccountId, o.accountMetaId, o.accountCount))) passed.push({ label: c.label, why: acct });
    else if (c.policyFlag === "red" || c.status === "excluded" || c.status === "dead") passed.push({ label: c.label, why: "مستبعد" });
    else ok.push(c);
  }
  return { chosen: ok.slice(0, Math.max(1, o.count)), passed };
}

export interface GroupBuildIn {
  /** the stopped group the new one replaces */
  source: { adSetMetaId: string; name: string; campaignMetaId: string };
  accountId: string;
  market: Market;
  productCode: string;
  pageId: string;
  pageCode: string;
  pixelId: string;
  landingUrl: string;
  lpCode: string;
  /** the source's daily budget in dollars; null = the campaign holds the budget (the new group carries none either) */
  budgetUsd: number | null;
  minAge?: number;
  /** the new group's name (`replacementName`): it parses like every other ad set name, so the site keeps reading its page and concept */
  name: string;
  message: string;
  title: string;
  videos: readonly BankCandidate[];
}

const code = (v: string | null, re: RegExp, fallback: string) => (v && re.test(v.trim().toUpperCase()) ? v.trim().toUpperCase() : fallback);

/**
 * The new group's name, in the site's own format (`AUDIENCE_PLACEMENT_PAGE_CPTnnnn_vN`, src/core/naming.ts) — a name that does not parse leaves the group without its page and concept after the next sync. It keeps the stopped group's audience, placement, page and
 * concept (a name that does not parse falls back to the launch's: BROAD_ADV, the group's page, the first video's concept) and takes the next free version among the campaign's ad sets.
 */
export function replacementName(src: { name: string; pageCode: string }, videoConcept: string | null, siblingNames: readonly string[]): string | null {
  const p = parseAdSetName(src.name);
  const page = p?.pageCode ?? src.pageCode;
  if (!/^[A-Z]{2}$/.test(page)) return null;
  const concept = p?.conceptId ?? code(videoConcept, /^CPT\d{4}$/, "CPT0000");
  const prefix = `${p?.audience ?? "BROAD"}_${p?.placement ?? "ADV"}_${page}_${concept}_v`;
  const taken = siblingNames.flatMap((n) => (n.startsWith(prefix) && /^\d+$/.test(n.slice(prefix.length)) ? [Number(n.slice(prefix.length))] : []));
  return `${prefix}${Math.max(p?.version ?? 0, ...taken) + 1}`;
}

export interface GroupBuild {
  name: string;
  plan: PlannedObject[];
  items: ChangeItemDraft[];
  /** what the new group spends a day once it is on (the source's budget) */
  perDayUsd: number;
}

/** The new group as change items: create the ad set (inside the EXISTING campaign), its creatives and ads PAUSED, then switch ad → ad set on after the read-back. Throws (never returns) a payload the v27 guard refuses. */
export function buildGroup(i: GroupBuildIn): GroupBuild {
  const name = i.name;
  const creatives: LaunchCreative[] = i.videos.map((v) => ({
    crCode: v.crCode,
    videoId: v.metaVideoId!,
    thumbnailHash: v.thumbnailHash,
    hookCode: code(v.hookType, /^H\d{2}$/, "H00"),
    angleCode: code(v.angle, /^[A-Z]{3}$/, "GEN"),
    conceptId: code(v.conceptId, /^CPT\d{4}$/, "CPT0000"),
    message: i.message,
    title: i.title,
  }));
  const adset = adsetObject({ ref: "adset1", name, campaign: i.source.campaignMetaId, accountId: i.accountId, pixelId: i.pixelId, market: i.market, minAge: i.minAge, budget: i.budgetUsd });
  const plan: PlannedObject[] = [adset];
  for (const c of creatives) {
    const adName = `${c.crCode}_${c.hookCode}_${c.angleCode}_${i.lpCode}`;
    plan.push(creativeObject(c, { accountId: i.accountId, pageId: i.pageId, landingUrl: i.landingUrl }, adName), adObject(c, adName, "adset1", i.accountId));
  }
  for (const o of plan) assertV27Payload(o.type, o.payload);
  const creates: ChangeItemDraft[] = plan.map((p) => ({
    op: "create",
    objectType: p.type,
    objectId: `{{ref:${p.ref}}}`,
    before: {},
    after: {
      endpoint: p.endpoint,
      payload: p.payload,
      ref: p.ref,
      name: p.name,
      ...(p.type === "adset" && i.budgetUsd !== null ? { dailyBudget: i.budgetUsd } : {}),
      expect: p.type === "adset" ? { type: "adset", countries: [i.market], minAge: i.minAge ?? 18, pixelId: i.pixelId } : p.type === "creative" ? { type: "creative", pageId: i.pageId, videoId: creatives.find((c) => p.ref === `creative_${c.crCode}`)?.videoId } : { type: "ad" },
    } as ChangeItemDraft["after"],
  }));
  const order: PlannedObject["type"][] = ["ad", "adset"];
  const switches: ChangeItemDraft[] = order.flatMap((type) => plan.filter((p) => p.type === type).map((p) => ({ op: "resume" as const, objectType: p.type, objectId: `{{ref:${p.ref}}}`, before: { status: "PAUSED" }, after: { status: "ACTIVE" } })));
  return { name, plan, items: [...creates, ...switches], perDayUsd: i.budgetUsd ?? 0 };
}

/** The ad's words may not carry a destination or a phone number of their own: the link of the ad is the owner's registered landing page, and a number in a text is a customer's or somebody else's. Returns the sentence, or null. */
export function adTextProblem(texts: readonly string[]): string | null {
  for (const t of texts) {
    if (/https?:\/\/|www\.|wa\.me|t\.me\/|\b[a-z0-9-]+\.(com|net|org|io|me|co)\b/i.test(t)) return "النص فيه رابط: الرابط بيجي من صفحة الهبوط المسجّلة بس";
    if (/(?:\d[\s\-.]?){7,}/.test(t.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))))) return "النص فيه رقم هاتف أو رقم طويل: شيلو";
  }
  return null;
}
