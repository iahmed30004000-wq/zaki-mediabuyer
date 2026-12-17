/**
 * THE FINAL VIDEOS OF THE DRIVE as bank rows (D347, the owner's folders 16/12) — pure. The owner's finals folder holds one folder per product and, in each, the finished videos named
 * `PRODUCT-YYMMDD-M13.mp4` (the letter says who made it: M = ميوز · L = الشباب; the number is that maker's own), sometimes with a prefix word and a copy mark: `تم ✅ CLIARDEN-261118-M01 (1).mp4`.
 * Nothing here reads Drive or a database: the reader (src/server/bank-finals.ts) lists, this decides what a name means and which files are new. A name that is not of this shape is never guessed: it is listed back as «not read».
 * The folders are read by the worker by itself (every few minutes) and by the owner's button; both only ADD. The name carries NO `V` number, so a row made here has none and no ad is joined to it until the naming gives it one (the bank flow's own rows are untouched).
 */

import { makerFor } from "./bank-link";
import { isMaker } from "./bank-page";
import { isDay } from "./date-range";

/** the letter in the name → who made it (the owner's own letters; a letter not here leaves the maker unknown, never a guess) */
export const FINAL_MAKER_LETTER: Readonly<Record<string, "muse" | "shabab">> = Object.freeze({ M: "muse", L: "shabab" });

/** folders of the owner's tree the reader never goes into (what is waiting, what was left out) */
export const FINAL_SKIP_FOLDERS: readonly string[] = ["01_inbox", "excluded"];
/** how deep under a typed folder the reader looks, and how many folders and files one press may list (technical bounds) */
export const FINAL_MAX_DEPTH = 3;
export const FINAL_MAX_FOLDERS = 80;
export const FINAL_MAX_FILES = 3000;

export interface FinalName {
  /** the name without extension, prefix words and the copy mark: `YUVA-261208-M13` */
  key: string;
  product: string;
  /** YYYY-MM-DD */
  day: string;
  /** the maker's letter and the maker, when the letter is one of the owner's */
  letter: string;
  maker: "muse" | "shabab" | null;
  /** the maker's own number, without leading zeros */
  serial: number;
}

const VIDEO = /\.(mp4|mov|webm|m4v)$/i;
const SHAPE = /(?:^|[\s_])([A-Za-z][A-Za-z0-9]{1,19})[-_](\d{6})[-_]([A-Za-z])(\d{1,4})(?=$|[\s._(])/;

/** `YUVA-261208-M13.mp4` → its parts; null for a name that is not a final video of this shape (a document, a picture, a name of another kind) */
export function parseFinalName(fileName: string): FinalName | null {
  if (!VIDEO.test(fileName)) return null;
  const base = fileName.replace(VIDEO, "");
  const m = SHAPE.exec(base);
  if (!m) return null;
  const [, product, yymmdd, letter, serial] = m as unknown as [string, string, string, string, string];
  const yy = Number(yymmdd.slice(0, 2));
  const day = `${2000 + yy}-${yymmdd.slice(2, 4)}-${yymmdd.slice(4, 6)}`;
  if (!isDay(day)) return null;
  const L = letter.toUpperCase();
  const P = product.toUpperCase();
  return { key: `${P}-${yymmdd}-${L}${Number(serial)}`, product: P, day, letter: L, maker: FINAL_MAKER_LETTER[L] ?? null, serial: Number(serial) };
}

export interface ListedFinal {
  id: string;
  name: string;
  /** the typed folder the walk found it under (D369: its maker comes from there when the name's letter says none) */
  root?: string;
}
export interface NewFinal {
  vName: string;
  productCode: string;
  maker: "muse" | "shabab" | "test" | null;
  dayTag: string;
  driveFileId: string;
  videoUrl: string;
}

const ID = /^[A-Za-z0-9_-]{5,128}$/;
const url = (id: string) => `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`;

/** What this listing adds: the final videos whose name is new (`known` = the names the bank already holds), each once (the same key twice in a listing is taken once — the first by file id), and what could not be read, in words. */
export function planFinals(files: readonly ListedFinal[], known: ReadonlySet<string>, fallbackMaker: "muse" | "shabab" | null = null, folderMakers: Readonly<Record<string, "muse" | "shabab" | "test">> = {}): { add: NewFinal[]; left: { name: string; reason: string }[]; alreadyIn: number } {
  const add: NewFinal[] = [];
  const left: { name: string; reason: string }[] = [];
  const seen = new Set<string>();
  let alreadyIn = 0;
  for (const f of [...files].sort((a, b) => a.id.localeCompare(b.id))) {
    if (!VIDEO.test(f.name)) continue;
    const p = ID.test(f.id) ? parseFinalName(f.name) : null;
    if (!p) {
      left.push({ name: f.name.slice(0, 80), reason: "الاسم مش بشكل «المنتج-التاريخ-حرف ورقم» (مثل YUVA-261208-M13)" });
      continue;
    }
    if (known.has(p.key) || seen.has(p.key)) {
      alreadyIn++;
      continue;
    }
    seen.add(p.key);
    add.push({ vName: p.key, productCode: p.product, maker: makerFor(p.maker, f.root ?? "", folderMakers) ?? fallbackMaker, dayTag: p.day, driveFileId: f.id, videoUrl: url(f.id) });
  }
  return { add, left, alreadyIn };
}

/** one product of the count «the Drive against the site» */
export interface DriveCountLine {
  product: string;
  /** the final videos the Drive holds for it (by the product word of their names) */
  drive: number;
  /** the bank's videos of that product */
  site: number;
  /** drive − site: positive = videos in the Drive the site does not have yet */
  diff: number;
}

/** The Drive's count per product against the bank's (D353). A product only one side knows is a line too (the other side's count is zero, never missing). Sorted by the biggest gap first, then by name. */
export function driveVsBank(byProduct: Readonly<Record<string, number>>, siteByProduct: Readonly<Record<string, number>>): DriveCountLine[] {
  const codes = new Set([...Object.keys(byProduct), ...Object.keys(siteByProduct)].map((c) => c.toUpperCase()));
  const pick = (m: Readonly<Record<string, number>>, c: string) => Object.entries(m).filter(([k]) => k.toUpperCase() === c).reduce((t, [, v]) => t + v, 0);
  return [...codes].map((product) => {
    const drive = pick(byProduct, product);
    const site = pick(siteByProduct, product);
    return { product, drive, site, diff: drive - site };
  }).sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff) || a.product.localeCompare(b.product));
}

/** a bank row's name (`vName`, without extension) read as a final video's key, or null when it is not one of the Drive's final videos (the package-intake rows `KAMAAEYE_V183_…` are not) */
export const finalBaseOf = (vName: string): FinalName | null => parseFinalName(`${vName}.mp4`);
