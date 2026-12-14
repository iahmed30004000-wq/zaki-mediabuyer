import { Tabs } from "@/components/ui/tabs";
import { canOpenPath } from "@/core/roles";
import { NUMBERS_TABS } from "@/lib/nav";
import { currentCaller } from "@/server/auth";

/**
 * The deeper tabs of the numbers (الخلاصة · المنتجات · الفريق · المخزون): only the ones this role may open — the ads' numbers and the operations' are different capabilities, so a role that has one of
 * them is not shown a tab that answers «هالصفحة مش من صلاحياتك». «الخلاصة» is the dashboard's numbers tab.
 */
export default async function NumbersLayout({ children }: { children: React.ReactNode }) {
  const me = await currentCaller();
  const items = NUMBERS_TABS.filter((t) => !me || canOpenPath(me.role, t.href.split("?")[0]!)).map((t) => ({ href: t.href, label: t.label }));
  return (
    <>
      {items.length > 1 ? <Tabs items={items} label="الأرقام" className="mb-4" keep={["market", "p", "from", "to"]} /> : null}
      {children}
    </>
  );
}
