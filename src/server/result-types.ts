/**
 * v7 · 9-A (D269) · result types and sources, the server half (the fence is src/core/result-types.ts). Reading them, and the one road a name nobody has met becomes a row:
 * `ensureType` / `ensureSource` run the fence, take the next free place, and create the row the same way whoever asks. A row that arrives from an agent's own task starts «new» (the owner's eyes only).
 * The owner's own edits (rename · merge · hide · order) are the settings page's (9-A3); this file never rewrites a card.
 */
import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { refuseIfPrivate } from "@/core/refuse-private";
import { NAME_MAX, displayName, normalizeName, SOURCE_KINDS, fenceName, newTypeKey, sourceRefusal, startStatus, type Origin, type SourceKind } from "@/core/result-types";
import { nameKey, topicRows } from "@/core/telegram-topics";
import { db } from "./db";
import { getSetting } from "./settings";
import { loadBook } from "./topics";

export const listResultTypes = () => db.resultType.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] });
export const listResultSources = () => db.resultSource.findMany({ orderBy: [{ createdAt: "asc" }] });

export type Ensured = { ok: true; key: string; created: boolean; status: string } | { ok: false; sentence: string };

const isUnique = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

/** The type of that name: the one that exists, or a new row (fenced). Appearing by itself never reuses a hidden or merged name. */
export async function ensureType(raw: string, origin: Origin, opts: { needs?: string; numbersOnly?: boolean } = {}): Promise<Ensured> {
  // the text an agent sends is cut down before any filter runs on it (the filters cost more on a long string)
  if (raw.length > NAME_MAX * 4) return { ok: false, sentence: `اسم نوع النتيجة أطول من ${NAME_MAX} حرف` };
  // a name an agent can write goes through the same filter as any text it sends (a phone number, an e-mail, a key): a name is not a place to carry one
  const private_ = refuseIfPrivate(raw, displayName(raw), normalizeName(raw));
  if (private_) return { ok: false, sentence: private_ };
  for (let attempt = 0; attempt < 2; attempt++) {
    const rows = await db.resultType.findMany({ select: { key: true, nameNorm: true, hidden: true, mergedInto: true, status: true, sortOrder: true } });
    const fenced = fenceName(raw, rows, "type", origin);
    if (!fenced.ok) return { ok: false, sentence: fenced.sentence };
    if (fenced.existing) return { ok: true, key: fenced.existing.key, created: false, status: rows.find((r) => r.key === fenced.existing!.key)?.status ?? "accepted" };
    const last = rows.reduce((m, r) => Math.max(m, r.sortOrder), 0);
    const status = startStatus(origin);
    try {
      const row = await db.resultType.create({ data: { key: newTypeKey(randomBytes(4)), nameAr: fenced.name, nameNorm: fenced.norm, sortOrder: last + 1, status, origin, needs: opts.needs ?? "", numbersOnly: opts.numbersOnly ?? false } });
      return { ok: true, key: row.key, created: true, status };
    } catch (e) {
      if (!isUnique(e)) throw e; // two runs landed the same new name at once: the second reads the first's row
    }
  }
  return { ok: false, sentence: "ما قدرنا نكتب نوع النتيجة، جرّب مرة تانية" };
}

/** The source of that name (fenced like a type; a topic marked «فيه بيانات زباين» is refused on its key). */
export async function ensureSource(raw: string, origin: Origin, opts: { kind?: SourceKind; topicKey?: string | null } = {}): Promise<Ensured> {
  const kind = opts.kind ?? "site";
  const topicKey = opts.topicKey ?? null;
  // the topic is the register's own key (a name or another spelling is taken to it; one the register does not know is refused), and the mark is checked on that key
  let topic = topicKey;
  if (kind === "topic" && topicKey) {
    const row = topicRows(await loadBook()).find((t) => t.key === topicKey || nameKey(t.name) === nameKey(topicKey));
    if (!row) return { ok: false, sentence: "هاد التوبيك مش معروف بالسجل (الإعدادات ← تيليجرام)" };
    topic = row.key;
  }
  const refused = sourceRefusal(kind, topic, await getSetting("results.customerTopics"));
  if (refused) return { ok: false, sentence: refused };
  // the text an agent sends is cut down before any filter runs on it (the filters cost more on a long string)
  if (raw.length > NAME_MAX * 4) return { ok: false, sentence: `اسم المصدر أطول من ${NAME_MAX} حرف` };
  const private_ = refuseIfPrivate(raw, displayName(raw), normalizeName(raw));
  if (private_) return { ok: false, sentence: private_ };
  for (let attempt = 0; attempt < 2; attempt++) {
    const rows = await db.resultSource.findMany({ select: { key: true, nameNorm: true, hidden: true, mergedInto: true, status: true } });
    const fenced = fenceName(raw, rows, "source", origin);
    if (!fenced.ok) return { ok: false, sentence: fenced.sentence };
    if (fenced.existing) return { ok: true, key: fenced.existing.key, created: false, status: rows.find((r) => r.key === fenced.existing!.key)?.status ?? "accepted" };
    const status = startStatus(origin);
    try {
      const row = await db.resultSource.create({ data: { key: `s-${randomBytes(4).toString("hex")}`, nameAr: fenced.name, nameNorm: fenced.norm, kind, topicKey: topic, status, origin } });
      return { ok: true, key: row.key, created: true, status };
    } catch (e) {
      if (!isUnique(e)) throw e;
    }
  }
  return { ok: false, sentence: "ما قدرنا نكتب المصدر، جرّب مرة تانية" };
}

export { SOURCE_KINDS };
