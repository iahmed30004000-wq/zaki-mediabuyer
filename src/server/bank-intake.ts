/**
 * B3b · reads the Drive folder «كل الفيديوهات» into the bank (OFF until the owner types the folder and presses «اقرا هلق»; never an automatic job). READ ONLY on Drive: it lists, downloads a package, never renames, moves or deletes.
 * The rules are in `src/core/bank-intake.ts` (names, pairing, which entries may be read, the clean script) and `src/core/zip-read.ts` (the safe unzip). What is kept is the text and the video's link: no picture, nothing that looks like a customer.
 * The Drive and the table are behind two small doors, so the tests run on fakes and the real ones are the Drive adapter and `db.videoBankItem`.
 */
import { googleFetch, listChildren, type DriveOptions } from "@/adapters/drive";
import { byteBudget, cleanScript, needsCard, nameKey, pairFiles, planEntries, type IntakeConfig, type ListedFile, type Maker, type Package } from "@/core/bank-intake";
import { listZip, readZipItem } from "@/core/zip-read";
import { db } from "@/server/db";
import { getSetting, setSetting } from "@/server/settings";

export interface BankDrive {
  list(folderId: string): Promise<ListedFile[]>;
  /** the package's bytes, or null when it is bigger than `maxBytes` or cannot be had */
  fetchPack(id: string, maxBytes: number): Promise<Buffer | null>;
}

export interface NewBankRow {
  vName: string;
  productCode: string;
  maker: string;
  videoNumber: string;
  dayTag: string;
  scriptText: string;
  videoUrl: string | null;
  driveFileId: string;
  country: string | null;
}

export interface BankStore {
  /** the keys (`nameKey`) of the videos the bank already has */
  known(): Promise<Set<string>>;
  /** `false` when the name is already there (a second press at the same time) */
  add(row: NewBankRow, now: Date): Promise<boolean>;
  /** packages refused before (package id → its size then) */
  refused(): Promise<Record<string, number>>;
  refuse(id: string, size: number): Promise<void>;
}

/** longest a press may run (the route allows 60 seconds), the longest one list or one download may take, and the most names of «not read» files sent back */
export const PRESS_BUDGET_MS = 45_000;
const STEP_MS = 20_000;
export const MAX_LEFT = 200;

/** the folder or the table could not be read at all (not one bad package) */
export class IntakeUnavailable extends Error {}

export interface IntakeReport {
  /** how many packages this press took */
  tried: number;
  added: string[];
  left: { name: string; reason: string }[];
  /** how many more names were left out of `left` (it keeps the first MAX_LEFT) */
  leftMore: number;
  /** videos of the Shabab with no card of a task yet (the owner sees them) */
  noCard: string[];
  /** more packages are waiting: press again */
  more: boolean;
}

const ID = /^[A-Za-z0-9_-]{5,128}$/;
const fileUrl = (id: string) => `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`;

/** the real Drive: only this folder's own files, a link built from the id, a download capped by the declared and the real size */
export function driveReader(o: DriveOptions): BankDrive {
  return {
    async list(folderId) {
      const items = await listChildren(o, folderId);
      return items
        .filter((i) => i.mimeType !== "application/vnd.google-apps.folder" && ID.test(i.id))
        .map((i) => ({ id: i.id, name: i.name, size: i.size !== undefined && /^\d+$/.test(i.size) ? Number(i.size) : null, url: fileUrl(i.id) }));
    },
    async fetchPack(id, maxBytes) {
      if (!ID.test(id)) return null;
      const res = await googleFetch(o, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`, { signal: AbortSignal.timeout(STEP_MS) });
      if (!res.ok || !res.body) return null;
      const declared = Number(res.headers.get("content-length") ?? "");
      if (Number.isFinite(declared) && declared > maxBytes) {
        await res.body.cancel().catch(() => undefined);
        return null;
      }
      // read in pieces and stop at the limit: the declared length is not trusted
      const chunks: Buffer[] = [];
      let total = 0;
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.length;
        if (total > maxBytes) {
          await reader.cancel().catch(() => undefined);
          return null;
        }
        chunks.push(Buffer.from(value.buffer, value.byteOffset, value.length));
      }
      return Buffer.concat(chunks);
    },
  };
}

/** the real table: one row per video, the unique name decides a second press */
export const dbStore: BankStore = {
  async known() {
    const rows = await db.videoBankItem.findMany({ where: { videoNumber: { not: null }, dayTag: { not: null }, maker: { not: null } }, select: { productCode: true, videoNumber: true, dayTag: true, maker: true } });
    return new Set(rows.map((r) => nameKey({ product: r.productCode, number: r.videoNumber!, dayTag: r.dayTag!, maker: r.maker as Maker })));
  },
  async refused() {
    const v = await getSetting("bank.refused");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  },
  async refuse(id, size) {
    const now = { ...(await this.refused()), [id]: size };
    // the newest 300 only
    await setSetting("bank.refused", Object.fromEntries(Object.entries(now).slice(-300)), null);
  },
  async add(row, now) {
    try {
      await db.videoBankItem.create({ data: { job: "bank", ...row, status: "bank", source: "drive", flowStatus: "new", flowStatusAt: now } });
      return true;
    } catch (e) {
      if ((e as { code?: string }).code === "P2002") return false;
      throw e;
    }
  },
};

const utf8 = new TextDecoder("utf-8", { fatal: true });

async function readPackage(drive: BankDrive, p: Package, cfg: IntakeConfig): Promise<{ ok: true; text: string } | { ok: false; reason: string }> {
  const bytes = await drive.fetchPack(p.pack.id, cfg.maxPackBytes);
  if (!bytes) return { ok: false, reason: "ما قدرنا ننزّل الملف المضغوط أو أكبر من الحد" };
  const listed = listZip(bytes, cfg.maxEntries);
  if (!listed.ok) return { ok: false, reason: listed.reason };
  const plan = planEntries(listed.items, cfg);
  if (plan.refused) return { ok: false, reason: plan.refused };
  const budget = byteBudget(cfg);
  const parts: { name: string; text: string }[] = [];
  for (const name of plan.read) {
    const item = listed.items.find((i) => i.name === name)!;
    const got = readZipItem(bytes, item, cfg.maxTextBytes);
    if (!got.ok) return { ok: false, reason: got.reason };
    if (!budget.take(got.data.length)) return { ok: false, reason: "حجم النصوص أكبر من الحد" };
    if (!budget.end(item.size)) return { ok: false, reason: "حجم الملف مش متل المكتوب" };
    try {
      parts.push({ name, text: utf8.decode(got.data) });
    } catch {
      return { ok: false, reason: `الملف ${name.slice(0, 60)} مش نص عادي (ترميزو مش سليم)` };
    }
  }
  const clean = cleanScript(parts, cfg);
  return clean.ok ? { ok: true, text: clean.text } : { ok: false, reason: clean.reason };
}

const within = async <T>(p: Promise<T>, ms: number): Promise<T> => {
  let t: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([p, new Promise<never>((_, no) => (t = setTimeout(() => no(new Error("timeout")), ms)))]);
  } finally {
    clearTimeout(t);
  }
};

/**
 * One press of «اقرا هلق»: list the folder, pair, read the packages that are new (at most `maxPerRun`, and only while the time budget lasts), keep text + link. A bad package goes to `left` with its reason and is remembered (so the next press does not download it again);
 * it never stops the others. A folder or a table that cannot be read at all is `IntakeUnavailable`.
 */
export async function runBankIntake(drive: BankDrive, store: BankStore, cfg: IntakeConfig, now: Date, budgetMs = PRESS_BUDGET_MS): Promise<IntakeReport> {
  const started = Date.now();
  const report: IntakeReport = { tried: 0, added: [], left: [], leftMore: 0, noCard: [], more: false };
  const leave = (name: string, reason: string) => (report.left.length < MAX_LEFT ? report.left.push({ name, reason }) : report.leftMore++);
  let files: ListedFile[];
  let known: Set<string>;
  let refused: Record<string, number>;
  try {
    files = await within(drive.list(cfg.folderId), STEP_MS);
    [known, refused] = await Promise.all([store.known(), store.refused()]);
  } catch {
    throw new IntakeUnavailable();
  }
  const { ready, left } = pairFiles(files, known, cfg);
  for (const l of left) leave(l.name, l.reason);
  const todo: Package[] = [];
  for (const p of ready) {
    if (Object.hasOwn(refused, p.pack.id) && refused[p.pack.id] === (p.pack.size ?? -1)) leave(p.pack.name, "انرفض قبل (غيّر الملف بالدرايف وبيرجع بينقرا)");
    else todo.push(p);
  }
  for (const p of todo) {
    if (report.tried >= cfg.maxPerRun || Date.now() - started > budgetMs) {
      report.more = true;
      break;
    }
    report.tried++;
    let r: Awaited<ReturnType<typeof readPackage>>;
    try {
      r = await readPackage(drive, p, cfg);
    } catch {
      r = { ok: false, reason: "صار خطأ وإحنا بنقرا هالملف" };
    }
    if (!r.ok) {
      leave(p.pack.name, r.reason);
      if (typeof p.pack.size === "number") await store.refuse(p.pack.id, p.pack.size).catch(() => undefined);
      continue;
    }
    let added: boolean;
    try {
      added = await store.add(
        { vName: p.parsed.base, productCode: p.parsed.product, maker: p.parsed.maker, videoNumber: p.parsed.number, dayTag: p.parsed.dayTag, scriptText: r.text, videoUrl: p.video.url ?? null, driveFileId: p.video.id, country: cfg.country || null },
        now,
      );
    } catch {
      leave(p.pack.name, "ما انحفظ (صار خطأ بالموقع)، جرّب مرة تانية");
      continue;
    }
    if (!added) {
      leave(p.pack.name, "موجود من قبل بنفس الاسم");
      continue;
    }
    report.added.push(p.parsed.base);
    if (needsCard(p.parsed.maker)) report.noCard.push(p.parsed.base);
  }
  return report;
}
