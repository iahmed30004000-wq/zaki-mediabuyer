/**
 * D239 · RESULT CARDS (docs/almashhad-study/08-result-cards.md): a run's result as «one card = one thing a person can act on», not one paragraph. A card has a kind, a title, at most three facts (each with where
 * it came from), at most one warning and a link «التفاصيل». The agent sends them in `log_run` (`cards`, ten at most); this file checks what comes in and says how it reads. Pure.
 *
 * Rules held here (08 §2 and §8): the kind and the state are from fixed lists · a title has at most 60 characters, a label 20, a value 60, a warning 60 · three facts at most, never four · a missing value is «—», never zero
 * and never a guess · links start with https:// · colour belongs to the page (gold «بدّه قرارك», red «خطر», nothing else) · and nothing here decides anything: a card never asks for a decision itself.
 */
import { isHttpsUrl } from "./safe-url";
import { z } from "zod";

export const CARD_KINDS = [
  "supplier",
  "competitor",
  "product_idea",
  "reference_links",
  "influencer",
  "watch_alert",
  "ads_round",
  "summary",
] as const;
export type CardKind = (typeof CARD_KINDS)[number];
export const KIND_AR: Record<CardKind, string> = {
  supplier: "مورد",
  competitor: "منافس",
  product_idea: "فكرة منتج",
  reference_links: "روابط مرجعية",
  influencer: "مشاهير",
  watch_alert: "تنبيه مراقبة",
  ads_round: "جولة إعلانات",
  summary: "ملخص",
};

export const CARD_STATES = [
  "new",
  "changed",
  "seen_before",
  "needs_decision",
  "danger",
  "fyi",
] as const;
export type CardState = (typeof CARD_STATES)[number];
/** The six chips of 08 §3. The board writes the gold one «بانتظار قرارك» (09 §3); this is the one spelling the build uses. */
export const STATE_AR: Record<CardState, string> = {
  new: "جديد",
  changed: "تغيّر",
  seen_before: "شفناه قبل",
  needs_decision: "بانتظار قرارك",
  danger: "خطر",
  fyi: "للعلم",
};

const https = z
  .string()
  .trim()
  .max(300)
  .regex(/^https:\/\//i, "الرابط لازم يبدأ بـ https://");

export const CardFact = z
  .object({
    label: z.string().trim().min(1).max(20),
    value: z.string().trim().max(60).optional(),
    source: z.string().trim().max(40).optional(),
  })
  .strict();

export const CardInput = z
  .object({
    /** an agent that still sends a kind is accepted; one that sends none names its `type` (or its task's type is used). Neither: the card reads as a summary */
    kind: z.enum(CARD_KINDS).optional(),
    key: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .optional()
      .describe(
        "مفتاح «نفس الشي» (مثلاً supplier:example.com) — نفس المفتاح بيحدّث نفس الشي",
      ),
    title: z.string().trim().min(1).max(60),
    state: z.enum(CARD_STATES).optional(),
    facts: z.array(CardFact).max(3).optional(),
    warn: z.string().trim().max(60).optional(),
    changed: z.string().trim().max(80).optional(),
    image: https.optional(),
    details: https.optional(),
    /** v7 · 9-A2: the type of result as the task names it (its own list; a name nobody met becomes a «new» type, owner-only). Left out = the task's first type, else the kind's */
    type: z.string().trim().min(1).max(40).optional(),
    /** v7 · 9-A2: where the task found this one thing (a site, a search, a topic), by name, up to three; a name nobody met becomes a «new» source, owner-only */
    sources: z.array(z.string().trim().min(1).max(40)).max(3).optional(),
    /** v7 · 9-A2: more links, https only (the page the thing was found on, the product page…) */
    links: z.array(https).max(3).optional(),
    /** v7 · 9-A3b: the keys of the decision buttons this card offers, among its type's own (up to three; a key the type does not have is dropped). The agent never sets a button's words or effect */
    buttons: z.array(z.string().trim().min(1).max(60)).max(3).optional(),
  })
  .strict();
export type CardInputT = z.infer<typeof CardInput>;

export const MAX_CARDS = 10;
export const CardsInput = z.array(CardInput).max(MAX_CARDS);

/**
 * Where a card built by the site's OWN code came from, as data (v7 · step 6, the owner's note of 13 Dec): the job that built it and the sources its numbers were read from, by key. Only site code sets it
 * (an agent's card cannot carry one: the agent's input schema has no such field); a card of site code that arrives without one is a bug (`tests/step-6-cards.test.ts` holds it).
 */
export const CARD_SOURCES = ["oms", "meta", "video_bank", "almashhad", "site_numbers"] as const;
export type CardSource = (typeof CARD_SOURCES)[number];
export interface CardBuiltBy {
  job: string;
  from: CardSource[];
}
const isCardSource = (v: unknown): v is CardSource => typeof v === "string" && (CARD_SOURCES as readonly string[]).includes(v);

/** A card as stored and drawn: every list is there, every missing value is null (shown «—»). */
export interface ResultCard {
  kind: CardKind;
  key: string | null;
  title: string;
  state: CardState;
  facts: { label: string; value: string | null; source: string | null }[];
  warn: string | null;
  changed: string | null;
  image: string | null;
  details: string | null;
  /** set by the site's own code only: the job and the sources of its numbers (null = an agent's card) */
  built_by: CardBuiltBy | null;
}

/** What goes into the run's row: the card as the agent sent it, with nothing added (a state it left out is «للعلم» here — the site sets «جديد»/«تغيّر» itself later, from the key). */
export function normalizeCards(input: readonly CardInputT[], builtBy: CardBuiltBy | null = null): ResultCard[] {
  return input.map((c) => ({
    kind: c.kind ?? "summary",
    key: c.key ?? null,
    title: c.title,
    state: c.state ?? "fyi",
    facts: (c.facts ?? [])
      .slice(0, 3)
      .map((f) => ({
        label: f.label,
        value: f.value?.trim() ? f.value.trim() : null,
        source: f.source?.trim() ? f.source.trim() : null,
      })),
    warn: c.warn?.trim() ? c.warn.trim() : null,
    changed: c.changed?.trim() ? c.changed.trim() : null,
    image: c.image ?? null,
    details: c.details ?? null,
    built_by: builtBy,
  }));
}

const isCardKind = (v: unknown): v is CardKind =>
  typeof v === "string" && (CARD_KINDS as readonly string[]).includes(v);
const isCardState = (v: unknown): v is CardState =>
  typeof v === "string" && (CARD_STATES as readonly string[]).includes(v);
const text = (v: unknown, max: number): string | null =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;
const httpsOrNull = (v: unknown): string | null =>
  isHttpsUrl(typeof v === "string" ? v.trim() : v) && (v as string).trim().length <= 300 ? (v as string).trim() : null;

const builtByOf = (v: unknown): CardBuiltBy | null => {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const job = text(o.job, 60);
  const from = Array.isArray(o.from) ? [...new Set(o.from.filter(isCardSource))] : [];
  return job && from.length ? { job, from } : null;
};

/** Cards as read back from the database (a Json column): whatever is not a card is dropped, never guessed into one. */
export function readCards(raw: unknown): ResultCard[] {
  if (!Array.isArray(raw)) return [];
  const out: ResultCard[] = [];
  for (const c of raw.slice(0, MAX_CARDS)) {
    if (!c || typeof c !== "object") continue;
    const o = c as Record<string, unknown>;
    const title = text(o.title, 60);
    if (!isCardKind(o.kind) || !title) continue;
    const facts = (Array.isArray(o.facts) ? o.facts : [])
      .slice(0, 3)
      .filter((f): f is Record<string, unknown> => !!f && typeof f === "object")
      .map((f) => ({
        label: text(f.label, 20) ?? "—",
        value: text(f.value, 60),
        source: text(f.source, 40),
      }));
    out.push({
      kind: o.kind,
      key: text(o.key, 120),
      title,
      state: isCardState(o.state) ? o.state : "fyi",
      facts,
      warn: text(o.warn, 60),
      changed: text(o.changed, 80),
      image: httpsOrNull(o.image),
      details: httpsOrNull(o.details),
      built_by: builtByOf(o.built_by),
    });
  }
  return out;
}

/** The strings of cards that must pass the customer-data filter (everything an agent wrote on them, links included). */
export const cardTexts = (
  cards: readonly CardInputT[],
): (string | undefined)[] =>
  cards.flatMap((c) => [
    c.key,
    c.title,
    c.warn,
    c.changed,
    c.image,
    c.details,
    c.type,
    ...(c.sources ?? []),
    ...(c.links ?? []),
    ...(c.facts ?? []).flatMap((f) => [f.label, f.value, f.source]),
  ]);

/** The state that shows on a board card for a run that has several: the one that asks most of the owner (a decision, then a danger, then a change, then new). */
const URGENCY: Record<CardState, number> = {
  needs_decision: 5,
  danger: 4,
  changed: 3,
  new: 2,
  seen_before: 1,
  fyi: 0,
};
export function mostUrgent(cards: readonly ResultCard[]): CardState | null {
  let best: CardState | null = null;
  for (const c of cards)
    if (best === null || URGENCY[c.state] > URGENCY[best]) best = c.state;
  return best;
}
