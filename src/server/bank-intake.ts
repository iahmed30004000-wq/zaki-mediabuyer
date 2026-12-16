/**
 * B3b · reads the Drive folder «كل الفيديوهات» into the bank (OFF until the owner types the folder and presses «اقرا هلق»; never an automatic job). READ ONLY on Drive: it lists, downloads a package, never renames, moves or deletes.
 * The rules are in `src/core/bank-intake.ts` (names, pairing, which entries may be read, the clean script) and `src/core/zip-read.ts` (the safe unzip). What is kept is the text and the video's link: no picture, nothing that looks like a customer.
 * The Drive and the table are behind two small doors, so the tests run on fakes and the real ones are the Drive adapter and `db.videoBankItem`.
 */
import { googleFetch, listChildren, type DriveOptions } from "@/adapters/drive";
import { byteBudget, cleanScript, needsCard, nameKey, pairFiles, planEntries, type IntakeConfig, type ListedFile, type Package } from "@/core/bank-intake";
import { listZip, readZipItem } from "@/core/zip-read";
import { db } from "@/server/db";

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
}

export interface IntakeReport {
  /** how many packages this press took */
  tried: number;
  added: string[];
  left: { name: string; reason: string }[];
  /** videos of the Shabab with no card of a task yet (the owner sees them) */
  noCard: string[];
  /** more packages are waiting: press again */
  more: boolean;
}

const fileUrl = (id: string) => `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`;

/** the real Drive: only this folder's own files, a link built from the id, a download capped by the declared and the real size */
export function driveReader(o: DriveOptions): BankDrive {
  return {
    async list(folderId) {
      const items = await listChildren(o, folderId);
      return items
        .filter((i) => i.mimeType !== "application/vnd.google-apps.folder")
        .map((i) => ({ id: i.id, name: i.name, size: i.size !== undefined && /^\d+$/.test(i.size) ? Number(i.size) : null, url: fileUrl(i.id) }));
    },
    async fetchPack(id, maxBytes) {
      const res = await googleFetch(o, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`);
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
        chunks.push(Buffer.from(value));
      }
      return Buffer.concat(chunks);
    },
  };
}

/** the real table: one row per video, the unique name decides a second press */
export const dbStore: BankStore = {
  async known() {
    const rows = await db.videoBankItem.findMany({ where: { videoNumber: { not: null }, dayTag: { not: null }, maker: { not: null } }, select: { productCode: true, videoNumber: true, dayTag: true, maker: true } });
    return new Set(rows.map((r) => nameKey({ product: r.productCode, number: r.videoNumber!, dayTag: r.dayTag!, maker: r.maker as never })));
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
      return { ok: false, reason: `الملف ${name.slice(0, 60)} مش نص UTF-8` };
    }
  }
  const clean = cleanScript(parts, cfg);
  return clean.ok ? { ok: true, text: clean.text } : { ok: false, reason: clean.reason };
}

/** One press of «اقرا هلق»: list the folder, pair, read the packages that are new (at most `maxPerRun`), keep text + link. Never throws for one bad package: it goes to `left` with its reason. */
export async function runBankIntake(drive: BankDrive, store: BankStore, cfg: IntakeConfig, now: Date): Promise<IntakeReport> {
  const report: IntakeReport = { tried: 0, added: [], left: [], noCard: [], more: false };
  const files = await drive.list(cfg.folderId);
  const { ready, left } = pairFiles(files, await store.known(), cfg);
  report.left.push(...left);
  report.more = ready.length > cfg.maxPerRun;
  for (const p of ready.slice(0, cfg.maxPerRun)) {
    report.tried++;
    let r: Awaited<ReturnType<typeof readPackage>>;
    try {
      r = await readPackage(drive, p, cfg);
    } catch {
      r = { ok: false, reason: "صار خطأ وإحنا بنقرا هالملف" };
    }
    if (!r.ok) {
      report.left.push({ name: p.pack.name, reason: r.reason });
      continue;
    }
    const added = await store.add(
      { vName: p.parsed.base, productCode: p.parsed.product, maker: p.parsed.maker, videoNumber: p.parsed.number, dayTag: p.parsed.dayTag, scriptText: r.text, videoUrl: p.video.url ?? null, driveFileId: p.video.id, country: cfg.country || null },
      now,
    );
    if (!added) continue;
    report.added.push(p.parsed.base);
    if (needsCard(p.parsed.maker)) report.noCard.push(p.parsed.base);
  }
  return report;
}
