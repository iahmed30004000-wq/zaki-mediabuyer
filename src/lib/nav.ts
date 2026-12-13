/**
 * THE MAP (LEGO PARITY · P2) — the only one. Four places and the settings, in the order of the bar (the «＋» sits in the middle of it):
 *   المكتب        «شو صاير هلق، وشو بدّه مني؟»           /office      the office (who works now) and «بانتظار قرارك»
 *   المهام        «مين عم يشتغل شو، ووين وصل؟»           /tasks       هلق · جدول اليوم · كل المهام · النتائج
 *   ＋             (the add button, not a place)
 *   القواعد       «شو ممنوع، وشو لازم، وشو بدّه موافقتي؟»  /rules       the caps, the rules as sentences, the standing orders
 *   لوحة التحكم   «وين كنا، وكيف صرنا؟»                  /dashboard   the old home's sections on top, then two tabs: الأرقام · الإعلانات
 *   الإعدادات     مرة وبتنتسى
 *
 * «بانتظارك» is not a place: the decisions are the first part of the office and `/inbox` opens from «كل القرارات». One question per place; two levels of navigation at most (a place, then a tab).
 * The old addresses still open: next.config.mjs redirects them (`LEGACY_REDIRECTS`; tests/nav.test.ts holds the table and tests/old-routes.test.ts keeps the code from linking to them). Only the
 * exact roots `/`, `/numbers`, `/ads` and `/settings/rules` moved; the deeper pages (`/numbers/products/:code`, `/ads/videos`…) keep their own addresses (D114).
 */
import type { LucideIcon } from "lucide-react";
import { Armchair, LayoutDashboard, Layers, Settings, ShieldCheck } from "lucide-react";
import type { PlaceId } from "@/core/roles";

/** The four places. */
export type PlaceKey = "office" | "tasks" | "rules" | "dashboard";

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
  /** Other roots whose pages belong to this place (the dashboard holds `/numbers/…` and `/ads/…`, which keep their addresses). */
  also?: readonly string[];
  /** A place that is the ads' AND the operations' («لوحة التحكم»): a role that has any one of these in its bar is given it. Used instead of `role`. */
  roles?: readonly PlaceId[];
}

export const PLACES: readonly Place[] = [
  { key: "office", href: "/office", label: "المكتب", title: "المكتب", question: "شو صاير هلق، وشو بدّه مني؟", icon: Armchair, tabs: [], role: "home" },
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
      { href: "/tasks/results", label: "النتائج" },
    ],
    role: "work",
  },
  { key: "rules", href: "/rules", label: "القواعد", title: "القواعد", question: "شو ممنوع، وشو لازم، وشو بدّه موافقتي؟", icon: ShieldCheck, tabs: [], role: "rules" },
  {
    key: "dashboard",
    href: "/dashboard",
    label: "لوحة التحكم",
    title: "لوحة التحكم",
    question: "وين كنا، وكيف صرنا؟",
    icon: LayoutDashboard,
    // the two inner tabs; the numbers' and the ads' own deeper tabs (`NUMBERS_TABS`, `ADS_TABS`) are pages of their own
    tabs: [
      { href: "/dashboard", label: "الأرقام", prefixes: ["/numbers"] },
      { href: "/dashboard?tab=ads", label: "الإعلانات", prefixes: ["/ads"] },
    ],
    also: ["/numbers", "/ads"],
    roles: ["ads", "ops"],
  },
];

/** The deeper tabs of the numbers (the first is the summary, which lives in the dashboard's «الأرقام» tab). They keep their own addresses. */
export const NUMBERS_TABS: readonly PlaceTab[] = [
  { href: "/dashboard", label: "الخلاصة" },
  { href: "/numbers/products", label: "المنتجات" },
  { href: "/numbers/ops", label: "التأكيد والشحن" },
  { href: "/numbers/stock", label: "المخزون" },
];

// «صحة البيانات» and «سلّم التكبير» are not tabs: they open from two links above the campaigns table
/** The deeper tabs of the ads (the first is the campaigns table, which lives in the dashboard's «الإعلانات» tab). They keep their own addresses. */
export const ADS_TABS: readonly PlaceTab[] = [
  { href: "/dashboard?tab=ads", label: "الحملات" },
  { href: "/ads/videos", label: "الفيديوهات" },
  { href: "/ads/tests", label: "الاختبارات" },
];

/** The tabs of the decisions list (`/inbox`): it is under no place, it opens from the home. */
export const INBOX_TABS: readonly PlaceTab[] = [
  { href: "/inbox", label: "بانتظار قرارك" },
  { href: "/inbox/later", label: "مؤجّلة" },
  { href: "/inbox/done", label: "قررتها" },
];

/** The places a role's bar has. */
export function placesFor(roleBar: readonly string[]): Place[] {
  return PLACES.filter((p) => (p.roles ? p.roles.some((r) => roleBar.includes(r)) : roleBar.includes(p.role ?? p.key)));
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

/** Screens that are under no place: the decisions list (it opens from the office) and the settings. */
const OTHER: readonly Where[] = [
  { key: "inbox", label: "بانتظارك", title: "بانتظارك", question: "شو بدّه قراري؟", href: "/inbox" },
  { key: "settings", label: SETTINGS.label, title: SETTINGS.title, question: SETTINGS.question, href: SETTINGS.href },
];

const under = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);
const inPlace = (p: Place, pathname: string): boolean => under(pathname, p.href) || (p.also ?? []).some((a) => under(pathname, a));

/** The place (or the decisions, or the settings) of an address; anything unknown is the office. */
export function placeOf(pathname: string): Where {
  const hit = PLACES.find((p) => inPlace(p, pathname));
  if (hit) return { key: hit.key, label: hit.label, title: hit.title, question: hit.question, href: hit.href };
  const other = OTHER.find((o) => under(pathname, o.href));
  if (other) return other;
  const home = PLACES[0]!;
  return { key: home.key, label: home.label, title: home.title, question: home.question, href: home.href };
}

/** The tab of an address inside its place (the longest address that matches), or null for a place without tabs. */
export function tabOf(pathname: string): PlaceTab | null {
  const place = PLACES.find((p) => inPlace(p, pathname));
  if (!place) return null;
  const matching = place.tabs.filter((t) => pathname === t.href || (t.href !== place.href && pathname.startsWith(`${t.href}/`)) || (t.prefixes ?? []).some((a) => under(pathname, a)));
  return matching.sort((a, b) => b.href.length - a.href.length)[0] ?? place.tabs[0] ?? null;
}
