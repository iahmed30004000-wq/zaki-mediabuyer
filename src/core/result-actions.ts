/**
 * «النتائج» (v7 · 9-B part 2, D279) — what a card offers its reader, drawn by code:
 *  · «اضغط هنا»: the page where the thing was found, from the card's own links. https only, never this site's own address, no sign-in inside the address; the label is the host.
 *  · the decision buttons: the keys the card picked, in the words and with the effect the owner set for its type (data, `ResultButton`). A button is shown disabled WITH its reason when this person may not press it; a decided card
 *    offers none. The press itself is `/api/results/press` (one writer wins, the effect is one of five fixed in code).
 */
import { redactMoneyText } from "./redact-money";
import { can, type RoleKey } from "./roles";
import { BUTTONS_PER_CARD, isEffect, type Effect } from "./result-buttons";

export interface SourceLink {
  href: string;
  /** the address' host, without `www.` — shown beside the words */
  host: string;
}

/** a host as compared: lower case, no `www.`, no closing dot (`app.example.com.` is the same site) */
const plain = (h: string) => h.toLowerCase().replace(/\.+$/, "").replace(/^www\./, "");
const hostOf = (u: URL) => plain(u.hostname);

/** the first link of the card that is an https page of somewhere else (never a sign-in inside the address, never this site) */
export function sourceLink(links: readonly string[] | null | undefined, own: readonly string[], mayReadMoney = true): SourceLink | null {
  const mine = new Set(own.map((h) => plain(h.replace(/:\d+$/, ""))));
  for (const raw of links ?? []) {
    let u: URL;
    try {
      u = new URL(raw);
    } catch {
      continue;
    }
    if (u.protocol !== "https:" || u.username || u.password || !u.hostname) continue;
    const host = hostOf(u);
    if (mine.has(host)) continue;
    // a role that may not read the money does not get an address that carries a figure (a price or a spend in its path or its query)
    if (!mayReadMoney && redactMoneyText(u.toString()) !== u.toString()) continue;
    return { href: u.toString(), host };
  }
  return null;
}

export interface ButtonData {
  key: string;
  typeKey: string;
  words: string;
  effect: string;
  hidden: boolean;
  sortOrder: number;
}

export interface OfferedButton {
  key: string;
  words: string;
  effect: Effect;
  /** why it cannot be pressed by this person; null = it can */
  why: string | null;
}

/** the states in which a card still waits for a decision */
const OPEN_STATES = ["waiting", "problem", "other"];

/** the buttons of one card for one role (at most three, the card's own order); none once decided or while a press is running */
export function offerButtons(card: { typeKey: string; filterState: string; buttons: readonly string[] }, rows: readonly ButtonData[] | ReadonlyMap<string, ButtonData>, role: RoleKey | null, doerKey: string | null): OfferedButton[] {
  if (!OPEN_STATES.includes(card.filterState) || !card.typeKey) return [];
  // a role that may not decide anywhere is offered no button at all (the same refusal on every card would only be noise); the reasons left are the card's own
  if (role && !can(role, "tasks.manage")) return [];
  const out: OfferedButton[] = [];
  // a page builds the map once for all its cards and hands it in
  const byKey = rows instanceof Map ? rows : new Map((rows as readonly ButtonData[]).map((r) => [r.key, r]));
  for (const key of card.buttons) {
    const b = byKey.get(key);
    if (!b || b.hidden || b.typeKey !== card.typeKey || !isEffect(b.effect)) continue;
    // the same doors the press has: the capability of the screen, and a job needs its own and a doer
    const why = b.effect === "open_job" && role && !can(role, "work.create") ? "دورك ما بيسمح تفتح شغلة" : b.effect === "open_job" && !doerKey ? "المهمة بلا منفّذ معروف" : null;
    out.push({ key, words: b.words, effect: b.effect, why });
    if (out.length >= BUTTONS_PER_CARD) break;
  }
  return out;
}
