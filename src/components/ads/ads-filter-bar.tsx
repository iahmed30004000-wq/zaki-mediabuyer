"use client";

import { FilterBar, type BarRow } from "@/components/ui/filter-bar";
import { RememberFilters } from "@/components/ads/remember-filters";
import { useQueryNav } from "@/lib/use-query-nav";

/**
 * The same bar the other two ads tabs have (D370) for the older table and the tests: the ad account as a DROPDOWN (it was a row of buttons that scrolled sideways), and — on the tests tab — «الحالة» of the tests as buttons with their counts.
 * Only what the page can really cut is here; the rest of the bar's rows are the campaigns' and the bank's.
 */
export function AdsFilterBar({ accounts, account, shown, noun, tests }: { accounts: { value: string; label: string }[]; account: string | null; shown: number; noun: string; tests?: { value: string; counts: Record<"running" | "done" | "stopped" | "planned", number> } }) {
  const nav = useQueryNav();
  const rows: BarRow[] = tests
    ? [{ key: "tests", label: "الحالة", value: tests.value, onPick: (v) => nav.set({ es: v }), choices: [{ value: "running", label: "شغّال", count: tests.counts.running }, { value: "done", label: "خلص", count: tests.counts.done }, { value: "stopped", label: "موقوف", count: tests.counts.stopped }, { value: "planned", label: "مخطّط", count: tests.counts.planned }] }]
    : [];
  return (
    <>
    {/* only the tests tab keeps its last filter (the older table shares this bar but has no tab of its own) */}
    {tests ? <RememberFilters page="tests" /> : null}
    <FilterBar
      selects={accounts.length > 0 ? [{ key: "account", label: "الحساب الإعلاني", value: account ?? "all", options: [{ value: "all", label: "كل الحسابات" }, ...accounts], onChange: (v) => nav.set({ account: v === "all" ? null : v }) }] : []}
      rows={rows}
      shown={shown}
      noun={noun}
      active={(account ? 1 : 0) + (tests && tests.value !== "all" ? 1 : 0)}
      onClear={() => nav.set({ account: null, es: null, cl: "1" })}
    />
    </>
  );
}
