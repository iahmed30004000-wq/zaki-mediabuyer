/**
 * The hub's doors for other systems (H4, D265): the switch and the bank-of-videos read. Reads only; the row is cut to the contract's field list in
 * `src/core/hub-read.ts` and the page is checked once more before it leaves (`assertSafe`).
 */
import { RATE_PER_MIN, hubReadOf, type VideoQuery, type VideoRowIn } from "@/core/hub-read";
import { makeLimiter } from "@/core/rate-limit";
import { ContractError } from "./api-token";
import { db } from "./db";
export { readVideoVerdicts } from "./bank-table";
import { getSetting } from "./settings";

/** ONE limiter for every door of the hub: a token that carries both doors still gets RATE_PER_MIN a minute in all (contract §1). */
export const hubLimit = makeLimiter(RATE_PER_MIN, 60_000);

export const hubReadOn = async (): Promise<boolean> => hubReadOf(await getSetting("hub.read")).on;

/**
 * One page of the bank, oldest change first (so a consumer that keeps the last `updatedAt` never misses a row), asking ONE extra row to know if a next page exists.
 * Only the columns of the contract (and the id, for the cursor) are read: the Drive ids, the Meta id and the notes never leave the database.
 */
export async function loadVideoRows(q: VideoQuery): Promise<VideoRowIn[]> {
  const and: Record<string, unknown>[] = [];
  if (q.statuses.length) and.push({ status: { in: q.statuses } });
  if (q.product) and.push({ productCode: q.product });
  if (q.since) and.push({ updatedAt: { gte: q.since } });
  if (q.cursor) and.push({ OR: [{ updatedAt: { gt: q.cursor.at } }, { updatedAt: q.cursor.at, id: { gt: q.cursor.id } }] });
  return db.videoBankItem.findMany({
    where: and.length ? { AND: and } : {},
    orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
    take: q.limit + 1,
    select: { id: true, job: true, vName: true, productCode: true, status: true, createdAt: true, updatedAt: true },
  });
}

/**
 * Contract §1: plain http is refused with NO redirect to https (a redirect would carry the key on the first call). The proxy in front says which it was in `x-forwarded-proto`;
 * where it says nothing (local development) the call is let through.
 */
export function refuseHttp(req: Request): void {
  if ((req.headers.get("x-forwarded-proto") ?? "").split(",")[0]!.trim().toLowerCase() === "http") throw new ContractError(400, "https_only", "الباب https بس");
}
