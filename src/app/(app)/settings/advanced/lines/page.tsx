import { BusinessLines } from "@/components/settings/business-lines";
import { can } from "@/core/roles";
import { currentCaller, requirePage } from "@/server/auth";

export const metadata = { title: "خطوط العمل" };
export const dynamic = "force-dynamic";

/** الإعدادات ← متقدّم ← خطوط العمل: المالك بيكتب خطوطو (تصنيع، تداول …) وبيرتّبها وبيخبّيها وبيدمجها (v7 · 9-C). */
export default async function BusinessLinesPage() {
  await requirePage("settings.view");
  const me = await currentCaller();
  if (!me || !can(me.role, "owner_only") || me.demo) return <p className="rounded-card border border-dashed border-border p-4 text-base text-fg-muted">خطوط العمل للمالك، وبعد ما يسجّل دخول.</p>;
  return <BusinessLines />;
}
