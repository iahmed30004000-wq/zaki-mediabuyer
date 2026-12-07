import { Panel } from "@/components/mb/section";
import { LandingEditor, PagesEditor, ProductsEditor } from "@/components/settings/editors";
import { FoldCard } from "@/components/settings/fold-card";
import { CampaignKinds } from "@/components/settings/campaign-kinds";
import { DriveFolders } from "@/components/settings/drive-folders";
import { kindOf, normalizeKinds } from "@/core/campaign-kind";
import { folderRows, normalizeFolderMap } from "@/core/folder-map";
import { db } from "@/server/db";
import { loadEditView } from "@/lib/settings-view";
import { requirePage } from "@/server/auth";
import { getSetting } from "@/server/settings";

export const metadata = { title: "المنتجات" };
export const dynamic = "force-dynamic";

/**
 * الإعدادات ← المنتجات: الأسعار والتكاليف ونقطة التعادل (بتنسحب من الـ OMS لما ينربط) · صفحات الفيسبوك ورموزها · صفحات الهبوط. Each is a folded card
 * with its own one-line summary; the editors are the ones that were on the long page, moved whole.
 */
export default async function ProductsSettingsPage() {
  await requirePage("settings.view");
  const edit = await loadEditView();
  if (!edit) {
    return <Panel className="text-base text-fg-muted">أسعار المنتجات وصفحاتها بتنعرض لما يشتغل الموقع على البيانات الحقيقية (مش التجريبية).</Panel>;
  }
  const stored = await getSetting("oms.product_conflicts");
  const conflicts = Array.isArray(stored) ? stored : [];
  // D231: the live campaigns with what decides «مبيعات أو لا» for each (the owner's mark, else Meta's objective)
  const marks = normalizeKinds(await getSetting("campaign.kind"));
  const live = await db.campaign.findMany({ where: { status: { notIn: ["ARCHIVED", "DELETED"] } }, select: { metaId: true, name: true, objective: true }, orderBy: { name: "asc" }, take: 300 });
  const kinds = live.map((c) => ({ id: c.metaId, name: c.name, objective: c.objective, mark: marks[c.metaId] ?? null, sales: kindOf({ metaId: c.metaId, objective: c.objective }, {}).sales }));
  // D233: the Drive folders the last scan could not place (and the ones the owner chose a product for), each with the product list to choose from
  const drive = await db.jobRun.findFirst({ where: { job: "drive.library", status: "ok" }, orderBy: { startedAt: "desc" }, select: { stats: true } });
  const unmapped = (drive?.stats as { unmappedFolders?: unknown } | null)?.unmappedFolders;
  const folders = folderRows(Array.isArray(unmapped) ? unmapped.filter((x): x is string => typeof x === "string") : [], normalizeFolderMap(await getSetting("drive.folder_products")));
  const waiting = folders.filter((f) => !f.code).length;
  const notSales = kinds.filter((k) => (k.mark ? k.mark === "other" : !k.sales)).length;
  return (
    <div className="space-y-3">
      {conflicts.length ? (
        <FoldCard id="conflicts" open title="رموز منتجات متضاربة" summary={`${conflicts.length} تنبيه من آخر سحب لنظام الطلبات`}>
          <ul className="space-y-2">
            {conflicts.map((c) => (
              <li key={`${c.code}:${c.kind}`} className="rounded-card border border-warn/45 bg-warn/[0.06] p-3 text-base text-fg">
                {c.text}
              </li>
            ))}
          </ul>
        </FoldCard>
      ) : null}
      <FoldCard id="products" open title="أسعار المنتجات وتكاليفها" summary={`${edit.products.length} منتج · نقطة التعادل بتنحسب منها`}>
        <ProductsEditor products={edit.products} />
      </FoldCard>
      <FoldCard id="pages" title="صفحات الفيسبوك" summary={`${edit.pages.length} صفحة ورمز كل واحدة`}>
        <PagesEditor pages={edit.pages} />
      </FoldCard>
      <FoldCard id="folders" open={waiting > 0} title="مجلدات الدرايف" summary={waiting ? `${waiting} مجلد بانتظار اختيارك لمنتجه` : `${folders.length} مجلد مربوط`}>
        <DriveFolders rows={folders} products={edit.products.map((p) => ({ code: p.code, name: p.name }))} demo={false} />
      </FoldCard>
      <FoldCard id="kinds" title="الحملات: مبيعات أو لا" summary={`${notSales} من ${kinds.length} حملة مش مبيعات`}>
        <CampaignKinds rows={kinds} demo={false} />
      </FoldCard>
      <FoldCard id="landing" title="صفحات الهبوط" summary={`${edit.landing.length} صفحة بروابطها`}>
        <LandingEditor landing={edit.landing} products={edit.products} />
      </FoldCard>
    </div>
  );
}
