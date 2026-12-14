import { redirect } from "next/navigation";
import { pathWithMarket } from "@/core/markets";
import { selectedMarket } from "@/server/country";
import { requirePage } from "@/server/auth";

export const metadata = { title: "التأكيد والشحن" };
export const dynamic = "force-dynamic";

/**
 * الأرقام ← التأكيد والشحن (v6 · P6) — an address only, since step 10-D: every section it had has a new home, and the old links (the alerts stored with it, the old «التشغيل» addresses that arrive here, a bookmark) land on the summary:
 * the road of an order and the leak (10-D part 1) and the shipping with the couriers (part 2) are under «الخلاصة» and take its days; the confirmation team and the reasons for rejection are «الفريق» (10-A); the operations jobs are in «المهام»
 * and the standing orders in «القواعد». The chosen market is kept. Nothing here is drawn.
 */
export default async function NumbersOpsPage({ searchParams: searchParamsP }: { searchParams: Promise<{ market?: string; country?: string }> }) {
  await requirePage("ops.view");
  const market = await selectedMarket(await searchParamsP);
  redirect(pathWithMarket("/numbers", market));
}
