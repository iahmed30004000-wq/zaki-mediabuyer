import { AdsScreen, type AdsSearch } from "@/components/ads/ads-screen";
import { requirePage } from "@/server/auth";
import { restoreLastFilters } from "@/server/restore-filters";

export const metadata = { title: "الاختبارات" };
export const dynamic = "force-dynamic";

/** الإعلانات ← الاختبارات: each test with its hypothesis, status and result. */
export default async function TestsPage({ searchParams: searchParamsP }: { searchParams: Promise<AdsSearch> }) {
  await requirePage("ads.view");
  const searchParams = await searchParamsP;
  await restoreLastFilters("tests", "/ads/tests", searchParams as Record<string, unknown>);
  return <AdsScreen tab="tests" searchParams={searchParams} />;
}
