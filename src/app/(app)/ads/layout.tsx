import { Tabs } from "@/components/ui/tabs";
import { ADS_TABS } from "@/lib/nav";

/** The deeper tabs of the ads (الحملات · الفيديوهات · الاختبارات); «الحملات» is the dashboard's ads tab. */
export default function AdsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Tabs items={ADS_TABS} label="الإعلانات" className="mb-4" />
      {children}
    </>
  );
}
