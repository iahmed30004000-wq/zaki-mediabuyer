/**
 * «النتائج» (v7 · 9-B part 2, D279) — what a card offers its reader, drawn by code:
 *  · «اضغط هنا»: the page where the thing was found, from the card's own links. https only, never this site's own address, no sign-in inside the address; the label is the host.
 *  · the decision buttons: the keys the card picked, in the words and with the effect the owner set for its type (data, `ResultButton`). A button is shown disabled WITH its reason when this person may not press it; a decided card
 *    offers none. The press itself is `/api/results/press` (one writer wins, the effect is one of five fixed in code).
 */
import { can, type RoleKey } from "./roles";
import { BUTTONS_PER_CARD, isEffect, type Effect } from "./result-buttons";

export interface SourceLink {
  href: string;
  /** the address' host, without `www.` — shown beside the words */
  host: string;
}

const hostOf = (u: URL) => u.hostname.toLowerCase().replace(/^www\./, "");

/** the first link of the card that is an https page of somewhere else (never a sign-in inside the address, never this site) */
export function sourceLink(links: readonly string[] | null | undefined, own: readonly string[]): SourceLink | null {
  const mine = new Set(own.map((h) => h.toLowerCase().replace(/^www\./, "").replace(/:\d+$/, "")));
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
export function offerButtons(card: { typeKey: string; filterState: string; buttons: readonly string[] }, rows: readonly ButtonData[], role: RoleKey | null, doerKey: string | null): OfferedButton[] {
  if (!OPEN_STATES.includes(card.filterState) || !card.typeKey) return [];
  const out: OfferedButton[] = [];
  for (const key of card.buttons) {
    const b = rows.find((r) => r.key === key);
    if (!b || b.hidden || b.typeKey !== card.typeKey || !isEffect(b.effect)) continue;
    // the same doors the press has: the capability of the screen, and a job needs its own and a doer
    const why = role && !can(role, "tasks.manage") ? "دورك ما بيسمح تقرّر هون" : b.effect === "open_job" && role && !can(role, "work.create") ? "دورك ما بيسمح تفتح شغلة" : b.effect === "open_job" && !doerKey ? "المهمة بلا منفّذ معروف" : null;
    out.push({ key, words: b.words, effect: b.effect, why });
    if (out.length >= BUTTONS_PER_CARD) break;
  }
  return out;
}
