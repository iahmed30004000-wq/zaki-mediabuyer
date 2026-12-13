import { ResultsRegistry } from "@/components/settings/results-registry";
import { can } from "@/core/roles";
import { currentCaller, requirePage } from "@/server/auth";

export const metadata = { title: "أنواع النتائج ومصادرها" };
export const dynamic = "force-dynamic";

/** الإعدادات ← متقدّم ← أنواع النتائج ومصادرها: المالك بيسمّي ويخبّي ويدمج ويرتّب (v7 · 9-A3). */
export default async function ResultsRegistryPage() {
  await requirePage("settings.view");
  const me = await currentCaller();
  if (!me || !can(me.role, "owner_only") || me.demo) return <p className="rounded-card border border-dashed border-border p-4 text-base text-fg-muted">أنواع النتائج ومصادرها للمالك، وبعد ما يسجّل دخول.</p>;
  return <ResultsRegistry />;
}
