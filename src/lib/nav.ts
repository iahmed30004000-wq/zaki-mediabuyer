/**
 * THE MAP (v7 · step 7, D266) — the only one. FOUR places for every day, in the order of the bar (the «＋» sits in the middle of it, and the assistant is its first line), and THREE for arranging, under «⋯» (المزيد):
 *   الرئيسية      «شو بدّه مني اليوم؟»                    /office      the office (who works now, the animated map) and «بانتظار قرارك»
 *   النتائج       «شو طلع معنا؟»                         /tasks/results   what the tasks brought back
 *   ＋             (the add button, not a place)
 *   الإعلانات     «وين مصاريي بكل حساب، وشو بغيّر؟»      /ads         campaigns · videos · tests
 *   الأرقام       «وين كنا، وكيف صرنا؟»                  /numbers     summary · products · team · stock
 *   —— under «المزيد» ——
 *   المهام        «مين عم يشتغل شو، ووين وصل؟»           /tasks       هلق · جدول اليوم · كل المهام
 *   القواعد       «شو ممنوع، وشو لازم، وشو بدّه موافقتي؟»  /rules
 *   الإعدادات     مرة وبتنتسى                            /settings
 *
 * «بانتظارك» is not a place: the decisions are the first part of the home and `/inbox` opens from «كل القرارات». One question per place; two levels of navigation at most (a place, then a tab).
 * The old addresses still open: next.config.mjs redirects them (`LEGACY_REDIRECTS`; tests/nav.test.ts holds the table and tests/old-routes.test.ts keeps the code from linking to them). `/dashboard` is the screen of the goals,
 * the last results and the tasks' table (it stays, under «النتائج»); its numbers and its ads moved to `/numbers` and `/ads`, and `/dashboard?tab=ads|numbers` redirects there.
 */
import type { LucideIcon } from "lucide-react";
import { Armchair, BarChart3, ClipboardCheck, Layers, Megaphone, Settings, ShieldCheck } from "lucide-react";
import { ROLE_PLACES, canOpenPath, type PlaceId, type RoleKey } from "@/core/roles";

/** The four places of every day and the two of arranging. */
export type PlaceKey = "office" | "results" | "ads" | "numbers" | "tasks" | "rules";

export interface PlaceTab {
  /** The address of the tab; a `?query` part is matched too. */
  href: string;
  label: string;
  /** Other addresses that belong to this tab (the deeper pages of the numbers and of the ads keep their own paths). */
  prefixes?: readonly string[];
}

export interface Place {
  key: PlaceKey;
  href: string;
  /** The name in the side menu and the bottom bar. */
  label: string;
  /** The title on the page header. */
  title: string;
  /** The one question the place answers (shown under the title). */
  question: string;
  icon: LucideIcon;
  /** Four at most; the first is the short answer (03 §7). */
  tabs: readonly PlaceTab[];
  /** The place of a role's bar it belongs to (`ROLE_PLACES`). */
  role?: PlaceId;
  /** Other roots whose pages belong to this place (`/dashboard` belongs to «النتائج»). */
  also?: readonly string[];
  /** A place that is the ads' AND the operations' («لوحة التحكم»): a role that has any one of these in its bar is given it. Used instead of `role`. */
  roles?: readonly PlaceId[];
  /** Where a role that may not open the place's own address is led instead (the member has no «المهام» list but has its own board): its name and address. */
  alt?: { href: string; label: string };
}

/** The four places of every day, in the order of the bar. */
export const PLACES: readonly Place[] = [
  { key: "office", href: "/office", label: "الرئيسية", title: "الرئيسية", question: "شو بدّه مني اليوم؟", icon: Armchair, tabs: [], role: "home" },
  {
    key: "results",
    href: "/tasks/results",
    label: "النتائج",
    title: "النتائج",
    question: "شو طلع معنا؟",
    icon: ClipboardCheck,
    // «الأهداف والتشغيل» is the old dashboard's screen (goals, last results, the tasks' table): its one home
    tabs: [
      { href: "/tasks/results", label: "النتائج" },
      { href: "/dashboard", label: "الأهداف والتشغيل" },
    ],
    also: ["/dashboard"],
    // the viewer (no «work» place) reads it too, so does any role of the ads or the numbers that holds `work.view`: `barFor` keeps only the ones that may open it
    roles: ["work", "ads", "ops"],
  },
  {
    key: "ads",
    href: "/ads",
    label: "الإعلانات",
    title: "الإعلانات",
    question: "وين مصاريي بكل حساب، وشو بغيّر؟",
    icon: Megaphone,
    // the deeper pages (`/ads/videos`, `/ads/tests`…) keep their addresses; the tabs of the place are `ADS_TABS`
    tabs: [
      { href: "/ads", label: "الحملات" },
      { href: "/ads/videos", label: "الفيديوهات" },
      { href: "/ads/tests", label: "الاختبارات" },
      { href: "/ads/tasks", label: "مهام الإعلانات" },
    ],
    role: "ads",
  },
  {
    key: "numbers",
    href: "/numbers",
    label: "الأرقام",
    title: "الأرقام",
    question: "وين كنا، وكيف صرنا؟",
    icon: BarChart3,
    tabs: [
      { href: "/numbers", label: "الخلاصة" },
      { href: "/numbers/products", label: "المنتجات" },
      { href: "/numbers/team", label: "الفريق" },
      { href: "/numbers/stock", label: "المخزون" },
    ],
    roles: ["ads", "ops"],
  },
];

/** The two places of arranging, under «المزيد» (the settings are the third, `SETTINGS`). */
export const MORE_PLACES: readonly Place[] = [
  {
    key: "tasks",
    href: "/tasks",
    label: "المهام",
    title: "المهام",
    question: "مين عم يشتغل شو، ووين وصل؟",
    icon: Layers,
    tabs: [
      { href: "/tasks", label: "هلق" },
      { href: "/tasks/day", label: "جدول اليوم" },
      { href: "/tasks/all", label: "كل المهام" },
    ],
    // a member has no list of the work, only its own board: the bar leads it there (`barFor`)
    alt: { href: "/tasks/team", label: "مهامي" },
    role: "work",
  },
  { key: "rules", href: "/rules", label: "القواعد", title: "القواعد", question: "شو ممنوع، وشو لازم، وشو بدّه موافقتي؟", icon: ShieldCheck, tabs: [], role: "rules" },
];

/** Every place the site has (the bar's and «المزيد»'s). */
export const ALL_PLACES: readonly Place[] = [...PLACES, ...MORE_PLACES];

/** The tabs of the numbers (the first is the summary). Each keeps its own address. */
export const NUMBERS_TABS: readonly PlaceTab[] = PLACES.find((p) => p.key === "numbers")!.tabs;

// «صحة البيانات» and «سلّم التكبير» are not tabs: they open from two links above the campaigns table
/** The tabs of the ads (the first is the campaigns table). Each keeps its own address. */
export const ADS_TABS: readonly PlaceTab[] = PLACES.find((p) => p.key === "ads")!.tabs;

/** The tabs of the decisions list (`/inbox`): it is under no place, it opens from the home. */
export const INBOX_TABS: readonly PlaceTab[] = [
  { href: "/inbox", label: "بانتظار قرارك" },
  { href: "/inbox/later", label: "مؤجّلة" },
  { href: "/inbox/done", label: "قررتها" },
];

const mine = (roleBar: readonly string[]) => (p: Place) => (p.roles ? p.roles.some((r) => roleBar.includes(r)) : roleBar.includes(p.role ?? p.key));

/** The places of every day a role's bar has. */
export function placesFor(roleBar: readonly string[]): Place[] {
  return PLACES.filter(mine(roleBar));
}

/** The places of arranging (under «المزيد») a role is given. */
export function morePlacesFor(roleBar: readonly string[]): Place[] {
  return MORE_PLACES.filter(mine(roleBar));
}

/**
 * The bar of a role, built from the permissions themselves (the Coordinator's order, step 7): a place is in it only if the role may open its address — the same function that guards the page
 * (`canOpenPath`). So no link of the bar, the sidebar or «المزيد» leads to «مش من صلاحياتك». The viewer is given «النتائج» (read only) though «work» is not in its list.
 */
export function barFor(role: RoleKey): { places: Place[]; more: Place[] } {
  const bar = ROLE_PLACES[role];
  const reach = (p: Place): Place | null => (canOpenPath(role, p.href) ? p : p.alt && canOpenPath(role, p.alt.href) ? { ...p, href: p.alt.href, label: p.alt.label } : null);
  const open = (list: Place[]): Place[] => list.flatMap((p) => reach(p) ?? []);
  return { places: open(placesFor(bar)), more: open(morePlacesFor(bar)) };
}

/** The settings live under the side menu, not in the places. */
export const SETTINGS = { key: "settings" as const, href: "/settings", label: "الإعدادات", title: "الإعدادات", question: "الربط والفريق والقواعد — مرة وبتنتسى", icon: Settings };

/** What the page header shows: a place, the decisions list, or the settings. */
export interface Where {
  key: PlaceKey | "inbox" | "settings";
  label: string;
  title: string;
  question: string;
  href: string;
}

/** Screens that are under no place: the decisions list (it opens from the home) and the settings. */
const OTHER: readonly Where[] = [
  { key: "inbox", label: "بانتظارك", title: "بانتظارك", question: "شو بدّه قراري؟", href: "/inbox" },
  { key: "settings", label: SETTINGS.label, title: SETTINGS.title, question: SETTINGS.question, href: SETTINGS.href },
];

const under = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);
/** How long the address of the place that holds this path is (0 = not in it): the longest one wins, so `/tasks/results` is «النتائج» and not «المهام». */
const holds = (p: Place, pathname: string): number => Math.max(0, ...[p.href, ...(p.also ?? [])].filter((a) => under(pathname, a)).map((a) => a.length));
const inPlace = (p: Place, pathname: string): boolean => holds(p, pathname) > 0;
/** The place that holds an address (the bar's or «المزيد»'s), or null. */
export function placeHolding(pathname: string): Place | null {
  let best: Place | null = null;
  for (const p of ALL_PLACES) if (holds(p, pathname) > (best ? holds(best, pathname) : 0)) best = p;
  return best;
}

/** The place (or the decisions, or the settings) of an address; anything unknown is the office. */
export function placeOf(pathname: string): Where {
  const hit = placeHolding(pathname);
  if (hit) return { key: hit.key, label: hit.label, title: hit.title, question: hit.question, href: hit.href };
  const other = OTHER.find((o) => under(pathname, o.href));
  if (other) return other;
  const home = PLACES[0]!;
  return { key: home.key, label: home.label, title: home.title, question: home.question, href: home.href };
}

/** The tab of an address inside its place (the longest address that matches), or null for a place without tabs. */
export function tabOf(pathname: string): PlaceTab | null {
  const place = placeHolding(pathname);
  if (!place) return null;
  const matching = place.tabs.filter((t) => pathname === t.href || (t.href !== place.href && pathname.startsWith(`${t.href}/`)) || (t.prefixes ?? []).some((a) => under(pathname, a)));
  return matching.sort((a, b) => b.href.length - a.href.length)[0] ?? place.tabs[0] ?? null;
}
