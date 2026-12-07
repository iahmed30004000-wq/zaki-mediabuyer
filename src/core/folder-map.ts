/**
 * مجلدات الدرايف وإلها منتج (D233) — pure. A Drive folder the site could not tie to a product (no code in its name, no alias) waits for the owner: he picks the product from a list and the choice is kept
 * here (`drive.folder_products`). The folder's own name is the key (compared the way names are compared everywhere: Arabic letters normalised, case and separators ignored), so a renamed folder asks again.
 */
import { normalizeArabic } from "./naming";

export interface FolderPick {
  /** the folder's name as the owner saw it */
  folder: string;
  code: string;
}
export type FolderMap = Record<string, FolderPick>;

export const folderKey = (name: string): string => normalizeArabic(name).trim();

/** The setting as saved, checked: only a named folder with a code. */
export function normalizeFolderMap(raw: unknown): FolderMap {
  const out: FolderMap = {};
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    for (const v of Object.values(raw as Record<string, unknown>)) {
      const p = v as Partial<FolderPick> | null;
      if (p && typeof p.folder === "string" && typeof p.code === "string" && p.folder.trim() && p.code.trim()) out[folderKey(p.folder)] = { folder: p.folder.trim(), code: p.code.trim() };
    }
  }
  return out;
}

/** The product the owner chose for this folder, or null. */
export const pickedProduct = (name: string, map: FolderMap): string | null => map[folderKey(name)]?.code ?? null;

/** Put (or, with a null code, take away) one folder's choice. */
export function withPick(map: FolderMap, folder: string, code: string | null): FolderMap {
  const next = { ...map };
  const k = folderKey(folder);
  if (!k) return next;
  if (code) next[k] = { folder: folder.trim(), code };
  else delete next[k];
  return next;
}

export interface FolderRow {
  folder: string;
  /** the product chosen for it, null while it waits */
  code: string | null;
}
/** What the settings list shows: the folders the last scan could not place (minus the ones chosen since), then the folders already chosen — each can be changed. */
export function folderRows(unmapped: readonly string[], map: FolderMap): FolderRow[] {
  const seen = new Set<string>();
  const waiting: FolderRow[] = [];
  for (const f of unmapped) {
    const k = folderKey(f);
    if (!k || seen.has(k) || map[k]) continue;
    seen.add(k);
    waiting.push({ folder: f, code: null });
  }
  const chosen = Object.values(map).map((p) => ({ folder: p.folder, code: p.code }));
  const by = (a: FolderRow, b: FolderRow) => a.folder.localeCompare(b.folder, "ar");
  return [...waiting.sort(by), ...chosen.sort(by)];
}
