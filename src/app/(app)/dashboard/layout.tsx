import { PlaceTabs } from "@/components/shell/place-tabs";
import { canOpenPath } from "@/core/roles";
import { PLACES } from "@/lib/nav";
import { currentCaller } from "@/server/auth";

/** «الأهداف والتشغيل» is the second tab of «النتائج» (step 7, D266): the place's tabs are over it, like over the results themselves — only the ones this role may open. */
export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const me = await currentCaller();
  const tabs = PLACES.find((p) => p.key === "results")!.tabs.filter((t) => !me || canOpenPath(me.role, t.href)).map((t) => t.href);
  return (
    <>
      <PlaceTabs place="results" only={tabs} />
      {children}
    </>
  );
}
