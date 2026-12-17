import { AdsTab } from "@/components/dashboard/ads-tab";
import type { AdGroupsSearch } from "@/components/ads/groups/ad-groups-screen";
import { requirePage } from "@/server/auth";
import { restoreLastFilters } from "@/server/restore-filters";

export const metadata = { title: "الإعلانات" };
export const dynamic = "force-dynamic";

/**
 * الإعلانات ← الحملات (v7 · step 7, D266): the campaigns table, straight — campaign ← ad set ← ad, with «＋ إطلاق», and above it the two links (the ad sets that may be raised, the data health). It was the dashboard's
 * «الإعلانات والحملات» fold; it is a page of its own now, and the place's tabs (`ADS_TABS`) are in this folder's layout.
 */
export default async function AdsPage({ searchParams: searchParamsP }: { searchParams: Promise<AdGroupsSearch> }) {
  await requirePage("ads.view");
  const searchParams = await searchParamsP;
  await restoreLastFilters("campaigns", "/ads", searchParams as Record<string, unknown>);
  return <AdsTab searchParams={searchParams} />;
}
