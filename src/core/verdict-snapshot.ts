/**
 * THE VERDICT IN THE CAMPAIGNS TABLE (D339): the colour verdict of the video rules (src/core/video-verdict.ts) kept as ONE stored copy, so the table can show it on the row itself instead of behind a button.
 * The copy is made by «حدّث الحكم» (the same read the colour screen has always done) and read by the table without any other read. Pure: the shape, the safe parse and the words.
 */
import { GROUP_STATES, VERDICTS, type GroupState, type Verdict } from "./video-verdict";

/** one video-ad: its verdict, its share of the group's spend, its spend, orders and cost per order, and the «why» line */
export interface SnapAd {
  /** the video it carries, «TRF01_V183» */
  vn: string;
  v: Verdict | null;
  sh: number | null;
  sp: number | null;
  o: number | null;
  c: number | null;
  w: string;
  /** the rule says stop and it may be carried out */
  st?: 1;
  /** the rule says stop but the group would be left with too few live videos */
  hd?: 1;
}
/** one ad group: running (green) or stopped (red), its spend and how many videos run in it */
export interface SnapGroup {
  s: GroupState;
  sp: number | null;
  n: number;
}
export interface VerdictSnap {
  /** ISO time of the read; null = never */
  builtAt: string | null;
  /** Meta's numbers were old when it was read: the colours are approximate */
  stale: boolean;
  /** why nothing was read (a gate), or null */
  gate: string | null;
  groups: Record<string, SnapGroup>;
  ads: Record<string, SnapAd>;
}
export const EMPTY_SNAP: VerdictSnap = { builtAt: null, stale: false, gate: null, groups: {}, ads: {} };

/** the most groups and ads one copy holds (a technical bound: the store is one row) */
export const MAX_SNAP_GROUPS = 700;
export const MAX_SNAP_ADS = 6000;

interface PlanLike {
  gate: string | null;
  stale: boolean;
  groups: {
    adSetId: string;
    state: GroupState;
    spendUsd: number | null;
    liveVideos: number;
    videos: { adId: string; video: string; verdict: Verdict | null; sharePct: number | null; spendUsd: number | null; orders: number | null; cpo: number | null; why: string; stop: boolean; stopHeld: boolean }[];
  }[];
}

/** the «why» without its first part («حصته 8% من صرف المجموعة»): the table shows the share on its own line */
const withoutShare = (why: string): string => (why.startsWith("حصته") || why.startsWith("حصة") ? why.split(" · ").slice(1).join(" · ") : why).slice(0, 200);

const r2 = (n: number | null) => (n === null ? null : Math.round(n * 100) / 100);

/** the plan, kept compact */
export function snapOf(plan: PlanLike, now: Date): VerdictSnap {
  const groups: Record<string, SnapGroup> = {};
  const ads: Record<string, SnapAd> = {};
  let nAds = 0;
  for (const g of plan.groups.slice(0, MAX_SNAP_GROUPS)) {
    groups[g.adSetId] = { s: g.state, sp: r2(g.spendUsd), n: g.liveVideos };
    for (const v of g.videos) {
      if (nAds >= MAX_SNAP_ADS) break;
      nAds++;
      ads[v.adId] = { vn: v.video.slice(0, 60), v: v.verdict, sh: v.sharePct === null ? null : Math.round(v.sharePct * 10) / 10, sp: r2(v.spendUsd), o: v.orders, c: r2(v.cpo), w: withoutShare(v.why), ...(v.stop ? { st: 1 as const } : {}), ...(v.stopHeld ? { hd: 1 as const } : {}) };
    }
  }
  return { builtAt: now.toISOString(), stale: plan.stale, gate: plan.gate, groups, ads };
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** the stored copy as it is read: what does not hold is left out, never made into a verdict */
export function parseSnap(raw: unknown): VerdictSnap {
  if (!isObj(raw)) return EMPTY_SNAP;
  const builtAt = typeof raw.builtAt === "string" && !Number.isNaN(Date.parse(raw.builtAt)) ? raw.builtAt : null;
  const groups: Record<string, SnapGroup> = {};
  if (isObj(raw.groups)) {
    for (const [id, g] of Object.entries(raw.groups).slice(0, MAX_SNAP_GROUPS)) {
      if (!isObj(g) || !(GROUP_STATES as readonly string[]).includes(String(g.s))) continue;
      groups[id] = { s: g.s as GroupState, sp: num(g.sp), n: num(g.n) ?? 0 };
    }
  }
  const ads: Record<string, SnapAd> = {};
  if (isObj(raw.ads)) {
    for (const [id, a] of Object.entries(raw.ads).slice(0, MAX_SNAP_ADS)) {
      if (!isObj(a)) continue;
      const v = (VERDICTS as readonly string[]).includes(String(a.v)) ? (a.v as Verdict) : null;
      ads[id] = { vn: typeof a.vn === "string" ? a.vn.slice(0, 60) : "", v, sh: num(a.sh), sp: num(a.sp), o: num(a.o), c: num(a.c), w: typeof a.w === "string" ? a.w.slice(0, 200) : "", ...(a.st === 1 ? { st: 1 as const } : {}), ...(a.hd === 1 ? { hd: 1 as const } : {}) };
    }
  }
  return { builtAt, stale: raw.stale === true, gate: typeof raw.gate === "string" ? raw.gate : null, groups, ads };
}

/** only the entries of rows the table has (the snapshot may hold groups the screen's scope never draws: they stay out of the page's payload) */
export function snapFor(snap: VerdictSnap, rows: readonly { id: string; children: readonly { id: string; children: readonly { id: string }[] }[] }[]): VerdictSnap {
  if (!snap.builtAt) return snap;
  const groups: Record<string, SnapGroup> = {};
  const ads: Record<string, SnapAd> = {};
  for (const c of rows) {
    for (const s of c.children) {
      const g = snap.groups[s.id];
      if (g) groups[s.id] = g;
      for (const a of s.children) {
        const v = snap.ads[a.id];
        if (v) ads[a.id] = v;
      }
    }
  }
  return { ...snap, groups, ads };
}
