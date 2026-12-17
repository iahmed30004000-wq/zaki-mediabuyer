/**
 * B5 · the server half of the bank's states: «حدّث الحالات» (moves videos by the real ads, on demand only) and the view of the bank (bars, counts, who goes up next). Reads the ads and the owner's numbers; writes only
 * `flowStatus` / `flowStatusAt` / `wrongedTimes` / `lastAdAt` of the bank's own rows, each move conditional on the status it was read with (a second press or another tab cannot move a video twice). Nothing goes to Meta.
 */
import { videoKey } from "@/core/video-board";
import { ammanKey } from "@/core/dates";
import { firstWave, flowAt, isBankStatus, parseFlow, progressAll, progressFromCounts, pullNext, type BankItem, type BankStatus, type Progress, type StateCount } from "@/core/bank-flow";
import { bankOf, type AdRun } from "@/core/bank-table";
import { analyseSuccesses, lifetimeOf, type SuccessGroup, type SuccessRow } from "@/core/bank-success";
import { nextStates, numberOf, type StateItem } from "@/core/bank-states";
import { livesOf } from "@/core/bank-page";
import { derivedCountry, indexByName } from "@/core/bank-link";
import { db } from "./db";
import { loadAdRuns } from "./bank-table";
import { loadCreativeRuns } from "./bank-links";
import { getSetting } from "./settings";

/** a technical bound on one pass (a bigger bank says so instead of being half read) */
const MAX_ITEMS = 5000;

export class StatesError extends Error {
  /** videos already moved when the pass stopped */
  changed = 0;
}
let running = false;

export interface StatesReport {
  checked: number;
  changed: number;
  moves: { id: string; name: string; from: BankStatus; to: BankStatus; why: string }[];
  /** a move the database refused because the video had already moved */
  skipped: number;
  /** D369: videos that got their country from their ads (a video with no country is nobody's) */
  countries?: number;
}

export async function refreshStates(now: Date): Promise<StatesReport> {
  if (running) throw new StatesError("التحديث شغّال هلق، استنى شوي");
  running = true;
  try {
    const rows = await db.videoBankItem.findMany({
      // D369: a video with no number is read too (its ads are joined through its creative, or the `V` number in its name), and an old row nobody gave a state (`flowStatus` empty, still «in the bank» or «uploaded») starts as «new» and is moved like the rest
      where: { OR: [{ flowStatus: { in: ["new", "in_ad", "wronged"] } }, { flowStatus: null, status: { in: ["bank", "ready", "uploaded", "testing"] } }] },
      select: { id: true, vName: true, productCode: true, videoNumber: true, country: true, flowStatus: true, status: true, wrongedTimes: true },
      orderBy: { id: "asc" },
      take: MAX_ITEMS + 1,
    });
    if (rows.length > MAX_ITEMS) throw new StatesError("فيديوهات البنك أكتر من الحد، ما بنحدّث نص تحديث");
    // nothing open AND no video that can be joined in the bank: nothing to do (a bank of finished videos still rebuilds the lives below)
    if (rows.length === 0 && (await db.videoBankItem.count({ where: { OR: [{ videoNumber: { not: null } }, { driveFileId: { not: null } }] } })) === 0) return { checked: 0, changed: 0, skipped: 0, moves: [] };
    const named = await loadAdRuns();
    if (named.capped) throw new StatesError("إعلانات الحساب أكتر من الحد، ما بنحدّث نص تحديث");
    // D369: the ads of a final video, joined through its creative. A failed read stops the pass BEFORE anything is written (a half read would write the lives without those videos and show them «never used»)
    const viaCreative = await loadCreativeRuns(named.runs).catch(() => null);
    if (!viaCreative) throw new StatesError("ما قدرنا نقرا إعلانات الفيديوهات، جرّب كمان شوي");
    const runs = [...named.runs, ...viaCreative.runs];
    // the runs by video (one pass each): never a scan of every run per video
    const byBank = new Map<string, typeof runs>();
    for (const r of viaCreative.runs) (byBank.get(r.bankId!) ?? byBank.set(r.bankId!, []).get(r.bankId!)!).push(r);
    const byName = indexByName(named.runs);
    const items: StateItem[] = [];
    const countryFor = new Map<string, string>();
    const adopt: string[] = [];
    for (const r of rows) {
      const status = r.flowStatus === null ? "new" : r.flowStatus;
      // an old row nobody gave a state: «in the bank» / «ready» starts as «new»; one that says «uploaded» / «testing» is already on Meta, so it is taken only once an ad is joined to it (it never comes back as «who goes up next»)
      if (r.flowStatus === null) {
        const joined = r.videoNumber === null ? byBank.has(r.id) : (byName.get(`${r.productCode.toUpperCase()}|${numberOf(r.videoNumber)}`) ?? []).length > 0;
        if (r.status === "uploaded" || r.status === "testing") {
          if (!joined) continue;
        }
        adopt.push(r.id);
      }
      if (!isBankStatus(status)) continue;
      const n = numberOf(r.videoNumber);
      if (r.videoNumber !== null && n === null) continue;
      let country = r.country || null;
      if (!country) {
        // a video no country was typed for: the country of its ads' campaigns, when they all agree
        const c = derivedCountry(n === null ? (byBank.get(r.id) ?? []) : (byName.get(`${r.productCode.toUpperCase()}|${n}`) ?? []));
        if (c) {
          country = c;
          countryFor.set(r.id, c);
        }
      }
      items.push({ id: r.id, product: r.productCode, number: n, country, status, wrongedTimes: r.wrongedTimes });
    }
    const settings = bankOf(await getSetting("bank.table"));
    // D338: the same pass leaves each video's whole life (its ads, real orders and spend) for the bank page to read; a write that fails never stops the moves below
    // (one row, no version history, like `bank.snapshot`: it is rebuilt every press)
    const stored = { builtAt: now.toISOString(), lives: livesOf(runs.filter((r) => r.livedHours !== null), settings.pixelFactor) };
    try {
      await db.setting.upsert({ where: { key: "bank.lives" }, create: { key: "bank.lives", value: stored as never, version: 1, updatedBy: null }, update: { value: stored as never } });
    } catch {
      /* the numbers on the cards stay as they were; the moves below are not held back */
    }
    if (items.length === 0) return { checked: 0, changed: 0, skipped: 0, moves: [] };
    // an old row with no state starts as «new» (only while it still has none: a state already there is never overwritten)
    // a failed write leaves those videos out of this pass (a move from «new» would match no row): they are tried again next time
    if (adopt.length > 0) {
      const ok = await db.videoBankItem.updateMany({ where: { id: { in: adopt }, flowStatus: null }, data: { flowStatus: "new", flowStatusAt: now } }).then(() => true, () => false);
      if (!ok) {
        const out = new Set(adopt);
        for (let i = items.length - 1; i >= 0; i--) if (out.has(items[i]!.id)) items.splice(i, 1);
      }
    }
    // the derived country is written only where the row still has none (a typed country is never overwritten); one write per country, not per video
    let countries = 0;
    const perCountry = new Map<string, string[]>();
    for (const [id, c] of countryFor) (perCountry.get(c) ?? perCountry.set(c, []).get(c)!).push(id);
    for (const [c, ids] of perCountry) countries += (await db.videoBankItem.updateMany({ where: { id: { in: ids }, country: null }, data: { country: c } }).catch(() => ({ count: 0 }))).count;
    const flow = parseFlow(await getSetting("bank.flow"));
    const day = ammanKey(now);
    const changes = nextStates(items, runs, settings, (country) => flowAt(flow, day, country ?? undefined).maxWrongedTimes, (country) => flowAt(flow, day, country ?? undefined).successMinSales);
    const name = new Map(rows.map((r) => [r.id, r.vName]));
    const was = new Map(items.map((i) => [i.id, i.wrongedTimes]));
    // one conditional write per kind of move: only the videos still in the status AND at the count they were read with move
    const groups = new Map<string, { from: BankStatus; to: BankStatus; read: number; write: number; ids: string[] }>();
    for (const c of changes) {
      const read = was.get(c.id) ?? 0;
      const k = `${c.from}|${c.to}|${read}|${c.wrongedTimes}`;
      const g = groups.get(k) ?? { from: c.from, to: c.to, read, write: c.wrongedTimes, ids: [] };
      g.ids.push(c.id);
      groups.set(k, g);
    }
    let changed = 0;
    try {
      for (const g of groups.values()) {
        const done = await db.videoBankItem.updateMany({
          where: { id: { in: g.ids }, flowStatus: g.from, wrongedTimes: g.read },
          data: { flowStatus: g.to, flowStatusAt: now, wrongedTimes: g.write, ...(g.to === "in_ad" ? { lastAdAt: now } : {}) },
        });
        changed += done.count;
      }
    } catch {
      throw Object.assign(new StatesError(`وقف التحديث بنصو${changed ? ` (اتحرّك ${changed})` : ""}. اضغط تاني: اللي اتحرّك ما بيتحرّك مرتين`), { changed });
    }
    return { checked: items.length, changed, skipped: changes.length - changed, countries, moves: changes.slice(0, 100).map((c) => ({ id: c.id, name: name.get(c.id) ?? "", from: c.from, to: c.to, why: c.why })) };
  } finally {
    running = false;
  }
}

export interface BankViewRow extends Progress {
  /** «النص الأول»: how many should be up and how many more go up now; null = not typed */
  wave: { target: number; toLaunch: number } | null;
  /** who goes up next (names) and why or why not, in words */
  next: { names: string[]; more: number; note: string };
}

export interface BankView {
  rows: BankViewRow[];
  /** videos read with no country: they are in no bar */
  noCountry: number;
  /** more videos than the screen reads: the bars are of the first part by id */
  cut: boolean;
  /** the read failed: the screen says so instead of «no videos» */
  error?: boolean;
}

/** The bars and the next pull, read only. A pair with slots but no video yet is a bar at zero. */
export async function loadBankView(now: Date): Promise<BankView> {
  const rows = await db.videoBankItem.findMany({
    where: { flowStatus: { not: null } },
    select: { id: true, vName: true, productCode: true, country: true, flowStatus: true, wrongedTimes: true, createdAt: true },
    orderBy: { id: "asc" },
    take: MAX_ITEMS + 1,
  });
  const cut = rows.length > MAX_ITEMS;
  const items: BankItem[] = [];
  const names = new Map<string, string>();
  let noCountry = 0;
  for (const r of rows.slice(0, MAX_ITEMS)) {
    if (!r.country) noCountry++;
    else if (isBankStatus(r.flowStatus)) {
      items.push({ id: r.id, product: r.productCode, country: r.country, status: r.flowStatus, wrongedTimes: r.wrongedTimes, addedAt: r.createdAt.toISOString() });
      names.set(r.id, r.vName);
    }
  }
  const flow = parseFlow(await getSetting("bank.flow"));
  const day = ammanKey(now);
  const slots = flowAt(flow, day).slots;
  const out = progressAll(items, { slots }).map((p): BankViewRow => {
    const f = flowAt(flow, day, p.country);
    const wave = firstWave(items, { slots: f.slots, firstWaveShare: f.firstWaveShare }, p.product, p.country);
    const pull = pullNext(items, { wrongedSlots: f.wrongedSlots }, p.product, p.country, wave?.toLaunch ?? 0);
    return { ...p, wave, next: { names: pull.ids.slice(0, 5).map((id) => names.get(id) ?? ""), more: Math.max(0, pull.ids.length - 5), note: pull.note } };
  });
  return { rows: out, noCountry, cut };
}

/**
 * D342 · the bars with COUNTS the database makes (one groupBy): no video is read, so the home's cost does not grow with the bank. The same bars as `loadBankView` without «who goes up next» (the home does not draw it).
 */
export async function loadBankCounts(now: Date): Promise<BankView> {
  const [groups, noCountry, flowRaw] = await Promise.all([
    db.videoBankItem.groupBy({ by: ["productCode", "country", "flowStatus"], where: { flowStatus: { not: null }, country: { not: null } }, _count: { _all: true } }),
    db.videoBankItem.count({ where: { flowStatus: { not: null }, country: null } }),
    getSetting("bank.flow"),
  ]);
  const counts: StateCount[] = [];
  for (const g of groups) if (g.country && g.flowStatus && isBankStatus(g.flowStatus)) counts.push({ product: g.productCode, country: g.country, status: g.flowStatus, n: g._count._all });
  const flow = parseFlow(flowRaw);
  const slots = flowAt(flow, ammanKey(now)).slots;
  return { rows: progressFromCounts(counts, { slots }).map((p): BankViewRow => ({ ...p, wave: null, next: { names: [], more: 0, note: "" } })), noCountry, cut: false };
}

export interface SuccessView {
  groups: (Omit<SuccessGroup, "best"> & { best: (SuccessRow & { key: string })[] })[];
  /** how many successes the bank has (the groups cover at most the newest `MAX_SUCCESSES`) */
  total: number;
  /** how many the groups can cover at most */
  max: number;
}
const MAX_SUCCESSES = 500;
let analysing = false;

/** B6 · the numbers of the successes, on demand (it reads the ads of the account, so it is a button, not a page load). Nothing is written. */
export async function loadSuccesses(): Promise<SuccessView> {
  if (analysing) throw new StatesError("التحليل شغّال هلق، استنى شوي");
  analysing = true;
  try {
    return await readSuccesses();
  } finally {
    analysing = false;
  }
}

async function readSuccesses(): Promise<SuccessView> {
  const where = { flowStatus: "success", videoNumber: { not: null } } as const;
  const [rows, total] = await Promise.all([
    db.videoBankItem.findMany({ where, select: { id: true, vName: true, job: true, productCode: true, videoNumber: true, country: true, maker: true }, orderBy: [{ flowStatusAt: "desc" }, { id: "asc" }], take: MAX_SUCCESSES }),
    db.videoBankItem.count({ where }),
  ]);
  if (rows.length === 0) return { groups: [], total, max: MAX_SUCCESSES };
  const { runs, capped } = await loadAdRuns();
  if (capped) throw new StatesError("إعلانات الحساب أكتر من الحد، ما بنحلّل نص تحليل");
  const settings = bankOf(await getSetting("bank.table"));
  const by = new Map<string, AdRun[]>();
  for (const r of runs) {
    const k = `${r.product}|${r.number}|${r.country}`;
    (by.get(k) ?? by.set(k, []).get(k)!).push(r);
  }
  const keyOf = new Map<string, string>();
  const list: SuccessRow[] = [];
  for (const r of rows) {
    const n = numberOf(r.videoNumber);
    const mine = n === null || !r.country ? [] : (by.get(`${r.productCode.toUpperCase()}|${n}|${r.country.toUpperCase()}`) ?? []);
    // the same runs the judgement counts: an ad that never delivered is not part of the video's life
    const life = lifetimeOf(mine.filter((x) => x.livedHours !== null), settings.pixelFactor);
    list.push({ id: r.id, name: r.vName, product: r.productCode, country: r.country, maker: r.maker, orders: life.orders, spendUsd: life.spendUsd, hours: life.hours });
    keyOf.set(r.id, videoKey(r.job, r.vName));
  }
  return { groups: analyseSuccesses(list).map((g) => ({ ...g, best: g.best.map((b) => ({ ...b, key: keyOf.get(b.id) ?? "" })) })), total, max: MAX_SUCCESSES };
}
