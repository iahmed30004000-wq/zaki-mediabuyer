import { notFound } from "next/navigation";
import { BuilderSample } from "@/components/dev/builder-sample";
import { can } from "@/core/roles";
import { currentCaller, requirePage } from "@/server/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "عيّنة البناء" };

/** The builder over an invented team (who the site would pick, who cannot reach): for looking at it on a phone. The owner only. */
export default async function BuilderSamplePage() {
  await requirePage("owner_only");
  const caller = await currentCaller();
  if (!caller || !can(caller.role, "owner_only")) notFound();
  return (
    <div className="space-y-4">
      <p className="rounded-xl border border-warn p-3 text-base font-semibold text-warn">عيّنة للشكل فقط — الفريق والوصلات هون مخترعين.</p>
      <BuilderSample />
    </div>
  );
}
