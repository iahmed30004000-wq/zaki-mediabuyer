import { PlaceTabs } from "@/components/shell/place-tabs";

/** «الأهداف والتشغيل» is the second tab of «النتائج» (step 7, D266): the place's tabs are over it, like over the results themselves. */
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PlaceTabs place="results" />
      {children}
    </>
  );
}
