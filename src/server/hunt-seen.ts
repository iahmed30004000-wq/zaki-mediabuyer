/** D305/D322 · the «شفناه» log of the two hunts: ask, and (when asked to) mark. Only hashes are kept (src/core/hunt-seen.ts). Nothing is ever updated or deleted. */
import { MAX_LINKS_PER_CALL, MAX_ROWS_PER_HUNT, SOURCE, hashOfLink, type Hunt } from "@/core/hunt-seen";
import { db } from "./db";

export class HuntSeenRefused extends Error {}

export interface HuntSeenAnswer {
  /** per link, in the order given: true = seen before (or earlier in this same call) · false = new · null = not a link that can be kept */
  results: (boolean | null)[];
  /** how many hashes were added to the log by this call */
  added: number;
}

export async function huntSeen(hunt: Hunt, links: readonly string[], opts: { mark: boolean; source?: string | null }): Promise<HuntSeenAnswer> {
  if (links.length === 0 || links.length > MAX_LINKS_PER_CALL) throw new HuntSeenRefused(`من 1 لـ${MAX_LINKS_PER_CALL} رابط بالمرة`);
  if (opts.source != null && !SOURCE.test(opts.source)) throw new HuntSeenRefused("اسم المصدر حروف إنجليزي وأرقام (ومنصة بس، مش اسم حدا)");
  const hashes = links.map((l) => hashOfLink(l));
  const wanted = [...new Set(hashes.filter((h): h is string => h !== null))];
  const known = new Set(wanted.length ? (await db.huntSeen.findMany({ where: { hunt, hash: { in: wanted } }, select: { hash: true } })).map((r) => r.hash) : []);
  const fresh = wanted.filter((h) => !known.has(h));
  let added = 0;
  if (opts.mark && fresh.length) {
    if ((await db.huntSeen.count({ where: { hunt } })) + fresh.length > MAX_ROWS_PER_HUNT) throw new HuntSeenRefused("سجل «شفناه» لهالصيد وصل الحد");
    added = (await db.huntSeen.createMany({ data: fresh.map((hash) => ({ hunt, hash, source: opts.source ?? null })), skipDuplicates: true })).count;
  }
  // a link given twice in one call: the second is «seen» (the first is the one that counts as new)
  const first = new Set<string>();
  const results = hashes.map((h) => {
    if (h === null) return null;
    const seen = known.has(h) || first.has(h);
    first.add(h);
    return seen;
  });
  return { results, added };
}
