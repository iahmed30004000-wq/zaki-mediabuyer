/**
 * D369 · A bank video joined to its ads, its country, its maker and ONE state word (pure; nothing here reads a database).
 *  - A final video of the Drive has no `V` number in its name, so its ads are found through its CREATIVE: the Drive file of the video is the registered creative's file (`CreativeAsset.driveFileId`) and the ad carries that creative's code (`Ad.creativeCode`).
 *    The server joins them (src/server/bank-links.ts) and hands the runs here as `AdRun`s that carry the row's id (`bankId`).
 *  - Its country is the country of its ads: the campaign's market, and for an ad whose campaign says none the owner's own name rule («JO» in the name, else Syria). Said only when every ad agrees (two countries = no country).
 *  - Its maker is the maker of the Drive folder it sits under (the owner types folder → maker in the settings; the letter in the name still wins).
 *  - One state word («شارة حالة وحدة»): what the video is doing now, in the owner's words.
 */
import type { AdRun } from "./bank-table";
import type { BankCard, Maker, Tone } from "./bank-page";

const isMaker = (v: unknown): v is Maker => v === "muse" || v === "shabab" || v === "test";

/** the country every run agrees on; null when there is no run or two countries (never a guess) */
export function derivedCountry(runs: readonly Pick<AdRun, "country" | "inferred">[]): string | null {
  // one guessed run makes the whole answer a guess: nothing is said
  if (runs.some((r) => r.inferred)) return null;
  const set = new Set(runs.map((r) => r.country));
  return set.size === 1 ? [...set][0]! : null;
}

/** folder id → maker, as the owner typed it, read safely (an id that is not a Drive id or a maker that is not one of the three is dropped) */
export function parseFolderMakers(raw: unknown): Record<string, Maker> {
  const out: Record<string, Maker> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [id, maker] of Object.entries(raw as Record<string, unknown>).slice(0, 6)) if (/^[A-Za-z0-9_-]{10,100}$/.test(id) && isMaker(maker)) out[id] = maker;
  return out;
}

/** the maker for a file: the letter of its name when the owner's letters know it, else the maker of the typed folder the walk found it under, else nobody (never a guess) */
export const makerFor = (letterMaker: Maker | null, rootFolderId: string, folderMakers: Readonly<Record<string, Maker>>): Maker | null => letterMaker ?? folderMakers[rootFolderId] ?? null;

export type BadgeKey = "legacy" | "running" | "success" | "wronged" | "failed" | "stopped" | "uploaded_unused" | "not_uploaded" | "in_bank";
export interface Badge {
  key: BadgeKey;
  word: string;
  tone: Tone;
}
export const BADGE_WORD: Record<BadgeKey, string> = {
  running: "شغّال",
  success: "ناجح",
  wronged: "مظلوم",
  failed: "فاشل",
  stopped: "موقوف",
  uploaded_unused: "مرفوع وما انحط بإعلان",
  not_uploaded: "مش مرفوع",
  in_bank: "بالبنك",
  legacy: "",
};

/**
 * The ONE word on a video (the owner 17/12: «مرفوع · متوقف · مرفوع/بالبنك» contradicted each other). The order says what matters most:
 * an ad of it delivering now → شغّال · else the bank's verdict (ناجح · مظلوم · فاشل) · else it ran and stopped → موقوف · else it is on Meta but in no ad → مرفوع وما انحط بإعلان ·
 * else known not to be on Meta → مش مرفوع · else (an old row nobody can tell about) → بالبنك.
 */
export function badgeOf(c: Pick<BankCard, "status" | "run" | "uploaded" | "uses"> & { statusWord?: string }): Badge {
  const mk = (key: BadgeKey, tone: Tone): Badge => ({ key, word: BADGE_WORD[key], tone });
  // an old row (pushed by Claude, no flow state) that carries its own verdict word keeps it: رابح · تعبان · مرفوض · مطلوب · جاهز · بالتجربة — never replaced by a guess
  if (c.status === null && c.statusWord && c.statusWord !== "بالبنك" && c.statusWord !== "مرفوع" && c.run !== "running") return { key: "legacy", word: c.statusWord, tone: "plain" };
  if (c.run === "running" || c.status === "in_ad") return mk("running", "plain");
  if (c.status === "success") return mk("success", "ok");
  if (c.status === "wronged") return mk("wronged", "warn");
  if (c.status === "failed") return mk("failed", "danger");
  if ((c.uses ?? 0) > 0) return mk("stopped", "plain");
  if (c.uploaded === true) return mk("uploaded_unused", "plain");
  if (c.run === "stopped") return mk("stopped", "plain");
  if (c.uploaded === false || c.run === "unused") return mk("not_uploaded", "plain");
  return mk("in_bank", "plain");
}

/** the `V` number a bank row's NAME carries when the row has none of its own (`KAMAAEYE_V183_…`, `YUVA_V12`); null when the name has none (a final video `YUVA-261208-M13` has none) */
export function numberInName(vName: string): number | null {
  const m = /(?:^|[^A-Za-z0-9])V0*(\d{1,6})(?![0-9])/i.exec(vName);
  return m ? Number(m[1]) : null;
}

/**
 * The runs of a video that has no number of its own: the ones joined through its creative (when there are any), else the ads whose NAME carries its product and the `V` number in the video's name — in any country, so the country is then read from the ads (never typed over).
 * Each run is handed back tagged with the row's id, so the states and the lives treat it like any other joined run. Pure: the caller passes the runs it read.
 */
export function runsOfBankRow(row: { id: string; productCode: string; vName: string }, viaCreative: readonly AdRun[], byName: NameIndex): AdRun[] {
  const mine = viaCreative.filter((r) => r.bankId === row.id);
  if (mine.length > 0) return mine;
  const n = numberInName(row.vName);
  if (n === null) return [];
  return (byName.get(`${row.productCode.toUpperCase()}|${n}`) ?? []).map((r) => ({ ...r, bankId: row.id, nameCopy: true }));
}

/** the ads' runs by `PRODUCT|number` (built once, so a thousand videos do not each scan every run); a run already joined to a video is left out */
export type NameIndex = ReadonlyMap<string, readonly AdRun[]>;
export function indexByName(runs: readonly AdRun[]): NameIndex {
  const by = new Map<string, AdRun[]>();
  for (const r of runs) {
    if (r.bankId) continue;
    const k = `${r.product}|${r.number}`;
    (by.get(k) ?? by.set(k, []).get(k)!).push(r);
  }
  return by;
}
