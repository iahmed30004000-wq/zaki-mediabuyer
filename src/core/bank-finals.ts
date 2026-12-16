/**
 * THE FINAL VIDEOS OF THE DRIVE as bank rows (D347, the owner's folders 16/12) — pure. The owner's finals folder holds one folder per product and, in each, the finished videos named
 * `PRODUCT-YYMMDD-M13.mp4` (the letter says who made it: M = ميوز · L = الشباب; the number is that maker's own), sometimes with a prefix word and a copy mark: `تم ✅ CLIARDEN-261118-M01 (1).mp4`.
 * Nothing here reads Drive or a database: the reader (src/server/bank-finals.ts) lists, this decides what a name means and which files are new. A name that is not of this shape is never guessed: it is listed back as «not read».
 * The name carries NO `V` number, so a row made here has none and no ad is joined to it until the naming gives it one (the bank flow's own rows are untouched).
 */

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
}
export interface NewFinal {
  vName: string;
  productCode: string;
  maker: "muse" | "shabab" | null;
  dayTag: string;
  driveFileId: string;
  videoUrl: string;
}

const ID = /^[A-Za-z0-9_-]{5,128}$/;
const url = (id: string) => `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`;

/** What this listing adds: the final videos whose name is new (`known` = the names the bank already holds), each once (the same key twice in a listing is taken once — the first by file id), and what could not be read, in words. */
export function planFinals(files: readonly ListedFinal[], known: ReadonlySet<string>, fallbackMaker: "muse" | "shabab" | null = null): { add: NewFinal[]; left: { name: string; reason: string }[]; alreadyIn: number } {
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
    add.push({ vName: p.key, productCode: p.product, maker: p.maker ?? fallbackMaker, dayTag: p.day, driveFileId: f.id, videoUrl: url(f.id) });
  }
  return { add, left, alreadyIn };
}
