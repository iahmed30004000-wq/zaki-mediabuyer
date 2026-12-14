import { DataTable, type Column } from "@/components/ui/data-table";
import { SectionTitle } from "@/components/ui/section-title";
import { courierLines, regionLines, type CourierLine, type RegionLine } from "@/core/couriers";
import { isDemo } from "@/core/readiness";
import { db } from "@/server/db";
import { memo } from "@/server/memo";

const DAYS = 30;
const pct = (v: number | null) => (v === null ? "—" : `${v}%`);

const COURIERS: Column<CourierLine>[] = [
  { key: "name", header: "الشركة", cell: (r) => r.name },
  { key: "sent", header: "انبعت", numeric: true, cell: (r) => r.sent },
  { key: "shipped", header: "انشحن", numeric: true, cell: (r) => r.shipped },
  { key: "delivered", header: "توصّل", numeric: true, cell: (r) => r.delivered },
  { key: "returned", header: "رجع", numeric: true, cell: (r) => r.returned },
  { key: "stuck", header: "واقف 48 ساعة+", numeric: true, cell: (r) => r.stuck },
  { key: "source", header: "المصدر", cell: (r) => (r.hasApi ? "نظام الطلبات، ومعه فحص الشركة" : "من حالات نظام الطلبات") },
];

const REGIONS: Column<RegionLine>[] = [
  { key: "region", header: "المحافظة", cell: (r) => r.region },
  { key: "shipped", header: "انشحن", numeric: true, cell: (r) => r.shipped },
  { key: "delivered", header: "توصّل", numeric: true, cell: (r) => r.delivered },
  { key: "returned", header: "رجع", numeric: true, cell: (r) => r.returned },
  { key: "dp", header: "نسبة التوصيل", numeric: true, cell: (r) => pct(r.deliveredPct) },
  { key: "rp", header: "نسبة الرجوع", numeric: true, cell: (r) => pct(r.returnedPct) },
];

/** «حسب شركة الشحن» و«حسب المحافظة» (audit fix A8): the last 30 days of the OMS's orders. Percentages are of the parcels that ended. */
export async function CouriersSection({ market = null }: { market?: string | null } = {}) {
  if (isDemo(process.env)) return null;
  const now = new Date();
  // on the summary now (step 10-D): read once a minute per market (the figures are 30 days wide and ignore the control), and a failed read leaves the section out instead of breaking the page
  const read = await memo(`numbers:couriers:${market ?? "all"}`, 60_000, async () => {
    const [orders, couriers, villages] = await Promise.all([
      db.attributedOrder.findMany({
        where: { isFake: false, createdAtOms: { gte: new Date(now.getTime() - DAYS * 86_400_000) }, ...(market ? { market } : {}) },
        select: { courierCode: true, courierName: true, status: true, shippedAt: true, city: true, region: true },
      }),
      db.courier.findMany({ select: { code: true, name: true, hasApi: true } }),
      db.village.findMany({ select: { id: true, cityId: true, cityName: true, regionId: true, regionName: true, name: true, arabicName: true } }),
    ]);
    return { orders, couriers, villages };
  }).catch(() => null);
  if (!read) return null;
  const { orders, couriers, villages } = read;
  const lines = courierLines(orders, couriers, now);
  const regions = regionLines(orders, villages);
  return (
    <>
      <section className="space-y-3" aria-label="حسب شركة الشحن">
        <SectionTitle hint={`آخر ${DAYS} يوم`}>حسب شركة الشحن</SectionTitle>
        <DataTable label="الطرود حسب شركة الشحن" columns={COURIERS} rows={lines} rowKey={(r) => r.code} empty={<p className="text-base text-fg-muted">— ما وصلنا من نظام الطلبات أي طرد بشركة شحن لسا.</p>} />
      </section>
      <section className="space-y-3" aria-label="حسب المحافظة">
        <SectionTitle hint={`آخر ${DAYS} يوم، والنسب من الطرود اللي خلصت`}>حسب المحافظة</SectionTitle>
        <DataTable label="التوصيل والرجوع حسب المحافظة" columns={REGIONS} rows={regions} rowKey={(r) => r.region} empty={<p className="text-base text-fg-muted">— ما في شحنات لسا.</p>} />
      </section>
    </>
  );
}
