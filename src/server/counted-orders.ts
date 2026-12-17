/**
 * THE ONE «WHICH ORDERS COUNT» FILTER for every reader that counts the order system's orders (D360, after D359). A cancelled order whose reason the owner listed in `numbers.not_counted` (the starting list: a copy of another order) is not a new customer,
 * so it must not be one in the cost of an order the ads page shows, in the night round's and the scale run's decisions, in a group's plan or in a video's verdict — otherwise the same campaign has two different costs on two screens. The numbers page
 * reads the same list (src/lib/numbers-view.ts).
 *
 * The filter is a Prisma `where` fragment: `{ AND: [{ OR: [not cancelled · no reason · a reason not on the list] }] }` — written with the OR on purpose: `NOT (status = 'canceled' AND reason IN …)` would also drop a cancelled order with NO reason
 * (a null makes the whole test unknown), and that order is a real refusal that still counts. An empty list is no filter at all.
 * Spread it BEFORE any `AND:` key of the same where (a later `AND:` would replace it); none of the readers has one. A reader that runs in a loop reads the list once, before the loop.
 */
import type { Prisma } from "@prisma/client";
import { notCountedFrom } from "@/core/order-count";
import { getSetting } from "./settings";

export function countedWhere(codes: ReadonlySet<string> | readonly string[]): Prisma.AttributedOrderWhereInput {
  const list = [...codes];
  return list.length ? { AND: [{ OR: [{ status: { not: "canceled" } }, { rejectionReason: null }, { rejectionReason: { notIn: list } }] }] } : {};
}

/** the owner's list, read now (a setting that cannot be read is the starting list, never a failure of the reader) */
export async function countedFilter(): Promise<Prisma.AttributedOrderWhereInput> {
  return countedWhere(notCountedFrom(await getSetting("numbers.not_counted").catch(() => undefined)));
}
