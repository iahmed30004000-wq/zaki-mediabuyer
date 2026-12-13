import { NumbersTab, type NumbersSearch } from "@/components/dashboard/numbers-tab";
import { requirePage } from "@/server/auth";

export const metadata = { title: "الأرقام" };
export const dynamic = "force-dynamic";

/**
 * الأرقام ← الخلاصة (v7 · step 7, D266): the period switcher, the line that says how fresh it is, the big chart, «كل منتج: كنا وصرنا» and «رحلة الطلب». It was the dashboard's «الأرقام بالتفصيل والمنتجات» fold; it
 * is a page of its own now, and the place's tabs (`NUMBERS_TABS`) are in this folder's layout. A role that only has the operations' numbers is shown only their side (`NumbersTab` cuts it by role).
 */
export default async function NumbersPage({ searchParams: searchParamsP }: { searchParams: Promise<NumbersSearch> }) {
  await requirePage(["ads.view", "ops.view"]);
  return <NumbersTab search={await searchParamsP} />;
}
