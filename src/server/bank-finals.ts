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
  /** D371: the bank rows of ANY source that still have no maker, by their Drive file and by their name (one read) */
  openMakers?(): Promise<{ files: Set<string>; names: Set<string> }>;
  /** D371: gives them the folder's maker, found by the Drive file or by the name (only while they have none) */
  fillMakersBy?(maker: string, by: "file" | "name", values: string[]): Promise<void>;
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

/** only the unique-key collision (a maker that another row of the same product, number and day already has) is skipped: any other failure is the pass's failure */
const skipCollision = (e: unknown): undefined => {
  if ((e as { code?: string }).code === "P2002") return undefined;
  throw e;
};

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
    // a maker can collide with another row of the same product, number, day and maker (a unique key): that chunk is left for a person to see, the rest still go
    for (let i = 0; i < vNames.length; i += 500) await db.videoBankItem.updateMany({ where: { job: "bank", vName: { in: vNames.slice(i, i + 500) }, maker: null }, data: { maker } }).catch(skipCollision);
  },
  async openMakers() {
    const rows = await db.videoBankItem.findMany({ where: { maker: null }, select: { driveFileId: true, vName: true, job: true }, orderBy: { id: "asc" }, take: 10_000 });
    return { files: new Set(rows.flatMap((r) => (r.driveFileId ? [r.driveFileId] : []))), names: new Set(rows.filter((r) => r.job === "bank").map((r) => r.vName)) };
  },
  async fillMakersBy(maker, by, values) {
    // by the Drive file any row of the file; by the NAME only the bank's own rows (a same-named row of another source is not this video); a unique-key collision leaves that chunk, the rest still go
    for (let i = 0; i < values.length; i += 500) await db.videoBankItem.updateMany({ where: { ...(by === "file" ? { driveFileId: { in: values.slice(i, i + 500) } } : { job: "bank", vName: { in: values.slice(i, i + 500) } }), maker: null }, data: { maker } }).catch(skipCollision);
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
  // every file the walk saw, with the typed folder it sits under: a row of any source (an old push, a package) is tied to its folder by the Drive file or the name
  const seenFiles: { id: string; stem: string; root: string }[] = [];
  const seenIds = new Set<string>();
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
        if (seenFiles.length < FINAL_MAX_FILES && !seenIds.has(k.id)) (seenIds.add(k.id), seenFiles).push({ id: k.id, stem: k.name.replace(/\.[A-Za-z0-9]{2,5}$/, ""), root: cur.root });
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
  // the maker of the rows that came another way (no final-video name), by the Drive file or the name, from the folder the file sits in
  if (store.openMakers && store.fillMakersBy && seenFiles.length > 0 && Object.keys(folderMakers).length > 0) {
    const open = await store.openMakers();
    const byMaker = new Map<string, { files: string[]; names: string[] }>();
    for (const f of seenFiles) {
      const maker = folderMakers[f.root];
      if (!maker) continue;
      const to = byMaker.get(maker) ?? byMaker.set(maker, { files: [], names: [] }).get(maker)!;
      if (open.files.has(f.id)) to.files.push(f.id);
      else if (open.names.has(f.stem)) to.names.push(f.stem);
    }
    for (const [maker, v] of byMaker) {
      if (v.files.length) await store.fillMakersBy(maker, "file", v.files);
      if (v.names.length) await store.fillMakersBy(maker, "name", v.names);
    }
  }
  return { folders, files: seen, added, alreadyIn, left: plan.left.slice(0, 50), more, byProduct: Object.fromEntries([...driveKeys].map(([k, v]) => [k, v.size])) };
}
