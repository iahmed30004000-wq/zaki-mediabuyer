import { StockPage } from "@/components/ops/ops-sections";
import { selectedMarket } from "@/server/country";
import { requirePage } from "@/server/auth";

export const metadata = { title: "المخزون" };
export const dynamic = "force-dynamic";

/** الأرقام ← المخزون: every product's pieces, daily sales and days it lasts, and the last alert that was sent. */
export default async function NumbersStockPage({ searchParams: searchParamsP }: { searchParams: Promise<{ market?: string; country?: string }> }) {
  await requirePage("ops.view");
  return <StockPage market={await selectedMarket(await searchParamsP)} />;
}
