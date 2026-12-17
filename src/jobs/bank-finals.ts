/**
 * bank.finals — the bank fills ITSELF from the owner's final-videos folders in Drive (D353, his order 17/12 «أي فيديو بينزل بفولدرات البنك بيظهر بالموقع لحاله»). Read only on Drive; it only ADDS: a video that was stopped, whose ad was switched off or whose
 * file left the folder stays in the bank — nothing is ever removed from here. Every run keeps the per-product count the Drive holds (`bank.finals.last`), so the bank page can say the count against the site's.
 * The folders and the interval are the owner's (القواعد ← بنك الفيديوهات); with no folder typed nothing is read.
 */
import { driveFromEnv } from "@/adapters/drive";
import { parseIntakeConfig } from "@/core/bank-intake";
import { finalsDrive, finalsStore, runFinalsRead } from "@/server/bank-finals";
import { db } from "@/server/db";
import { getSetting } from "@/server/settings";
import type { Prisma } from "@prisma/client";

/** the slot of a run: the interval's own count since the epoch (so a changed interval takes effect at once, and two workers never both run one slot) */
export const finalsSlot = (now: Date, everyMin: number): string => `f${Math.floor(now.getTime() / 60_000 / everyMin)}`;

export async function syncBankFinals(now = new Date()) {
  const cfg = parseIntakeConfig(await getSetting("bank.intake"));
  if (cfg.finalsFolders.length === 0) return { skipped: "no folder typed" };
  const drive = driveFromEnv();
  if (!drive) return { skipped: "Google not linked" };
  // one country on the folders is only said when ONE folder is typed (several folders may be of several countries: then the country is left empty, never guessed)
  const r = await runFinalsRead(finalsDrive(drive), finalsStore, cfg.finalsFolders, cfg.finalsFolders.length === 1 ? cfg.country || null : null, now, undefined, cfg.finalsMakers);
  // the count the Drive holds per product, kept for the page (one row, no history: it moves with every run). A walk that stopped half-way is kept too, marked «more»: the page says the reading is partial.
  const value = { at: now.toISOString(), byProduct: r.byProduct, folders: r.folders, files: r.files, more: r.more } as unknown as Prisma.InputJsonValue;
  await db.setting.upsert({ where: { key: "bank.finals.last" }, create: { key: "bank.finals.last", value, version: 1, updatedBy: null }, update: { value } });
  return { folders: r.folders, files: r.files, added: r.added, alreadyIn: r.alreadyIn, notRead: r.left.length, more: r.more };
}
