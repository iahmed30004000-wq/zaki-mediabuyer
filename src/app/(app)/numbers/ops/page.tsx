import { Suspense } from "react";
import { SectionSkeleton } from "@/components/home/home-sections";
import { OpsJobs, OpsOrders, ShippingPage } from "@/components/ops/ops-sections";
import { selectedMarket } from "@/server/country";
import { CouriersSection } from "@/components/ops/couriers-section";
import { pathWithMarket } from "@/core/markets";
import Link from "next/link";
import { requirePage } from "@/server/auth";

export const metadata = { title: "التأكيد والشحن" };
export const dynamic = "force-dynamic";

/**
 * الأرقام ← التأكيد والشحن (v6 · P6): what the old «التشغيل» had on three screens, on one page with sections — the road of an order, the leak, the confirmation team and the reasons for rejection, the
 * shipping (what did not land, what is stuck and returned), the operations jobs and the standing orders that touch them. The confirmation team and the reasons for rejection moved to «الفريق» (`/numbers/team`, step 10-A), the road of an order and the leak to «الخلاصة» (step 10-D); this page is no tab any more, only an address under «الفريق» until the owner says where each of its sections lives. Read only: no button changes an order or a shipment. A section whose numbers
 * Claude never sent says so, in words, or is not drawn — nothing is made up.
 */
export default async function NumbersOpsPage({ searchParams: searchParamsP }: { searchParams: Promise<{ market?: string; country?: string }> }) {
  await requirePage("ops.view");
  const market = await selectedMarket(await searchParamsP);
  return (
    <div className="space-y-8">
      <p className="text-base text-fg-muted">
        فريق التأكيد وأسباب الرفض صارت بـ
        <Link href="/numbers/team" className="inline-flex min-h-11 items-center px-1 font-semibold text-fg hover:underline">
          الفريق
        </Link>
        ، ورحلة الطلب والتسريب صارت بـ
        <Link href={pathWithMarket("/numbers", market)} className="inline-flex min-h-11 items-center px-1 font-semibold text-fg hover:underline">
          الخلاصة
        </Link>{" "}
        (بتتبع الأيام اللي بتختارها).
      </p>
      <Suspense fallback={<SectionSkeleton rows={2} />}>
        <ShippingPage market={market} />
      </Suspense>
      <Suspense fallback={<SectionSkeleton rows={2} />}>
        <CouriersSection market={market} />
      </Suspense>
      <Suspense fallback={<SectionSkeleton rows={2} />}>
        <OpsJobs />
      </Suspense>
      <Suspense fallback={<SectionSkeleton rows={1} />}>
        <OpsOrders />
      </Suspense>
    </div>
  );
}
