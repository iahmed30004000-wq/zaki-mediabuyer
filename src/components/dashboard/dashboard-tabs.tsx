import Link from "next/link";
import { cn } from "@/lib/utils";

export type DashboardTab = "numbers" | "ads";

/**
 * The two inner tabs of «لوحة التحكم» — «الأرقام» · «الإعلانات» (`?tab=numbers|ads`, the numbers when there is none). The server says which one is open (the address may carry no `tab`),
 * so this is a plain nav of two links. A role that may open only one of them is not shown the bar.
 */
export function DashboardTabs({ active, items }: { active: DashboardTab; items: readonly { key: DashboardTab; label: string }[] }) {
  if (items.length < 2) return null;
  return (
    <nav aria-label="لوحة التحكم" data-tour="dash-tabs" className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
      <ul className="flex min-w-max gap-1 border-b border-border">
        {items.map((it) => {
          const on = it.key === active;
          return (
            <li key={it.key}>
              <Link
                href={it.key === "numbers" ? "/dashboard?tab=numbers" : "/dashboard?tab=ads"}
                aria-current={on ? "page" : undefined}
                className={cn("-mb-px inline-flex h-12 items-center border-b-[3px] px-4 text-base font-bold transition-colors", on ? "border-accent text-fg" : "border-transparent text-fg-muted hover:text-fg")}
              >
                {it.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
