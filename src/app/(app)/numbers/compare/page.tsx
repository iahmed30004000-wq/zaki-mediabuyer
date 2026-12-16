import { ComparePage } from "@/components/numbers/compare-page";
import { isDay } from "@/core/date-range";
import { requirePage } from "@/server/auth";
import { selectedMarket } from "@/server/country";
import { loadReconcile } from "@/server/reconcile";

export const metadata = { title: "طابق الأرقام" };
export const dynamic = "force-dynamic";

interface Search {
  d?: string;
  from?: string;
  to?: string;
  country?: string;
  market?: string;
}

/**
 * الأرقام ← طابق الأرقام (D348): ميتا · الموقع · نظام الطلبات للفترة نفسها، والفرق وليش. For the ads' numbers only (`ads.view`); reads, never writes.
 */
export default async function CompareRoute({ searchParams: searchParamsP }: { searchParams: Promise<Search> }) {
  await requirePage("ads.view");
  const s = await searchParamsP;
  const market = await selectedMarket(s);
  // a ready period in the address (today · yesterday · 7d) wins; otherwise a custom range needs BOTH its days to be real days
  const preset = s.d === "today" || s.d === "yesterday" || s.d === "7d";
  const custom = !preset && isDay(s.from) && isDay(s.to);
  const q = custom ? { d: "custom", from: s.from as string, to: s.to as string, market } : { d: s.d ?? null, market };
  const data = await loadReconcile(q);
  const chosen = custom ? "custom" : s.d === "yesterday" || s.d === "7d" ? s.d : "today";
  return <ComparePage data={data} chosen={chosen} />;
}
