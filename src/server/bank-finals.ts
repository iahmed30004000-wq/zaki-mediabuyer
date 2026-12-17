/**
 * Reads the owner's FINAL-VIDEOS folders into the bank (D347). READ ONLY on Drive: it lists folders (down a few levels, never into the inbox or the excluded one) and keeps for each new video its name, its product, its day, its maker and its link.
 * Nothing is downloaded, renamed, moved or deleted; no picture and no text of the video is read. Runs by itself (worker job `bank.finals`) once the owner has typed a folder, and on his button; both only ADD.
 * The Drive and the table are behind small doors so the tests run on fakes.
 */
import { listChildren, type DriveOptions } from "@/adapters/drive";
import { FINAL_MAX_DEPTH, FINAL_MAX_FILES, FINAL_MAX_FOLDERS, FINAL_SKIP_FOLDERS, parseFinalName, planFinals, type ListedFinal, type NewFinal } from "@/core/bank-finals";
import { makerFor } from "@/core/bank-link";
import { db } from "./db";

export interface FinalsDrive {
  /** the children of a folder: folders and files */
  list(folderId: string): Promise<{ id: string; name: string; folder: boolean }[]>;
}
export interface FinalsStore {
  /** the names (keys) the bank already holds */
  known(): Promise<Set<string>>;
  /** false when the name is already there (a second press at the same time) */
  add(row: NewFinal, country: string | null, now: Date): Promise<boolean>;
  /** D369: the names of the bank's final videos whose maker is still unknown (one read) */
  noMaker?(): Promise<Set<string>>;
  /** D369: gives these videos their maker only while they have none (a maker already there is never changed); one call per maker */
  fillMakers?(maker: string, vNames: string[]): Promise<void>;
}

export interface FinalsReport {
  folders: number;
  files: number;
  added: number;
  alreadyIn: number;
  left: { name: string; reason: string }[];
  /** the walk stopped at a bound (folders, files or time): press again */
  more: boolean;
  /** the videos the Drive holds per product (every final video seen in this walk, new or known), by the product word of its name — for the count against the bank */
  byProduct: Record<string, number>;
}

export const finalsDrive = (o: DriveOptions): FinalsDrive => ({
  async list(folderId) {
    const items = await listChildren(o, folderId);
    return items.map((i) => ({ id: i.id, name: i.name, folder: i.mimeType === "application/vnd.google-apps.folder" }));
  },
});

export const finalsStore: FinalsStore = {
  async known() {
    const rows = await db.videoBankItem.findMany({ where: { job: "bank" }, select: { vName: true }, take: 50_000 });
    return new Set(rows.map((r) => r.vName));
  },
  async noMaker() {
    const rows = await db.videoBankItem.findMany({ where: { job: "bank", maker: null }, select: { vName: true }, take: 50_000 });
    return new Set(rows.map((r) => r.vName));
  },
  async fillMakers(maker, vNames) {
    for (let i = 0; i < vNames.length; i += 500) await db.videoBankItem.updateMany({ where: { job: "bank", vName: { in: vNames.slice(i, i + 500) }, maker: null }, data: { maker } });
  },
  async add(r, country, now) {
    try {
      await db.videoBankItem.create({ data: { job: "bank", vName: r.vName, productCode: r.productCode, maker: r.maker, dayTag: r.dayTag, driveFileId: r.driveFileId, videoUrl: r.videoUrl, country, status: "bank", source: "drive", flowStatus: "new", flowStatusAt: now } });
      return true;
    } catch (e) {
      if ((e as { code?: string }).code === "P2002") return false;
      throw e;
    }
  },
};

/** One press: walk the typed folders, plan, add. `budgetMs` ends the walk early (the rest is read by the next press, names already in are skipped). */
export async function runFinalsRead(drive: FinalsDrive, store: FinalsStore, folderIds: readonly string[], country: string | null, now: Date, budgetMs = 45_000, folderMakers: Readonly<Record<string, "muse" | "shabab" | "test">> = {}): Promise<FinalsReport> {
  const started = Date.now();
  // the names the bank holds are read first, so the cap below counts NEW videos only (a big bank does not hide the new ones behind the old)
  const known = await store.known();
  const files: ListedFinal[] = [];
  let seen = 0;
  let already = 0;
  const driveKeys = new Map<string, Set<string>>();
  let folders = 0;
  let more = false;
  const queue: { id: string; depth: number; root: string }[] = folderIds.map((id) => ({ id, depth: 0, root: id }));
  // D369: the root folder each file was found under, for the videos the bank already holds (their maker is filled when it was never known)
  const knownRoot = new Map<string, string>();
  const seenFolders = new Set<string>(folderIds);
  while (queue.length > 0) {
    if (Date.now() - started > budgetMs || folders >= FINAL_MAX_FOLDERS || files.length >= FINAL_MAX_FILES) {
      more = true;
      break;
    }
    const cur = queue.shift()!;
    folders++;
    // a hung Drive call must not hold the worker's slot: each list races the time that is left
    const kids = await Promise.race([drive.list(cur.id), new Promise<never>((_, no) => setTimeout(() => no(new Error("drive list timeout")), Math.max(1_000, budgetMs - (Date.now() - started))).unref?.())]);
    for (const k of kids) {
      if (k.folder) {
        if (cur.depth + 1 <= FINAL_MAX_DEPTH && !FINAL_SKIP_FOLDERS.includes(k.name.trim().toLowerCase()) && !seenFolders.has(k.id)) {
          seenFolders.add(k.id);
          queue.push({ id: k.id, depth: cur.depth + 1, root: cur.root });
        }
      } else {
        seen++;
        const p = parseFinalName(k.name);
        if (p) (driveKeys.get(p.product) ?? driveKeys.set(p.product, new Set()).get(p.product)!).add(p.key);
        if (p && known.has(p.key)) {
          already++;
          knownRoot.set(p.key, cur.root);
        } else files.push({ id: k.id, name: k.name, root: cur.root });
      }
    }
  }
  // a folder cut in the middle by the cap still said «more» above; a listing that went over the cap says it too
  if (files.length > FINAL_MAX_FILES) more = true;
  const plan = planFinals(files.slice(0, FINAL_MAX_FILES), known, null, folderMakers);
  let added = 0;
  let alreadyIn = plan.alreadyIn + already;
  for (const r of plan.add) {
    if (await store.add(r, country, now)) added++;
    else alreadyIn++;
  }
  // the maker of a video the bank already holds with none: from its name's letter or its folder (never over a maker that is there)
  if (store.noMaker && store.fillMakers && knownRoot.size > 0) {
    const empty = await store.noMaker();
    const byMaker = new Map<string, string[]>();
    for (const [key, root] of knownRoot) {
      if (!empty.has(key)) continue;
      const p = parseFinalName(`${key}.mp4`);
      const maker = p ? makerFor(p.maker, root, folderMakers) : null;
      if (maker) (byMaker.get(maker) ?? byMaker.set(maker, []).get(maker)!).push(key);
    }
    for (const [maker, names] of byMaker) await store.fillMakers(maker, names);
  }
  return { folders, files: seen, added, alreadyIn, left: plan.left.slice(0, 50), more, byProduct: Object.fromEntries([...driveKeys].map(([k, v]) => [k, v.size])) };
}
