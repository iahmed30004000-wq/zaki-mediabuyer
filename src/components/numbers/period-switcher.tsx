"use client";

import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { DAY_PERIODS, DAY_PERIOD_AR } from "@/core/compare";

const OPTIONS: readonly { value: string; label: string }[] = DAY_PERIODS.map((p) => ({ value: p, label: DAY_PERIOD_AR[p] }));
// the words of the address that belong to the period (the rest of the address is kept when the screen asks for it)
const PERIOD_PARAMS = ["p", "from", "to", "day", "cursor"];

/**
 * The period of the numbers screens: «اليوم لهلق» · «أمس مقابل اللي قبله» · «آخر 7 أيام» · «آخر 30 يوم» · مخصص (docs/rebuild-v6/04-numbers.md §2). The choice lives in the address (`?p=…&from=…&to=…`), so Back, a
 * refresh and a shared link all land on the same days. A window ends yesterday at the latest, except «اليوم لهلق» (step 10-B), which is compared with nothing — the page says so in the line under the switcher.
 */
export function PeriodSwitcher({
  period,
  from,
  to,
  yesterday,
  options = OPTIONS,
  keep = "market",
  covers,
  fallback = "7",
}: {
  period: string;
  from: string;
  to: string;
  /** the last day a range may reach (an Amman date): yesterday on the numbers, today on «النتائج» */
  yesterday: string;
  /** the choices: the numbers' four by default; «النتائج» passes its own (today · yesterday · 7 · custom) */
  options?: readonly { value: string; label: string }[];
  /** what of the address stays when the period changes: only the market (the numbers) or everything but the period's own words («النتائج», where the filters stay) */
  keep?: "market" | "all";
  /** the dates the choice covers, printed beside it (so a seven that ends today and one that ends yesterday cannot be mistaken) */
  covers?: string;
  /** the choice that is the page's own default (it leaves no mark in the address): the numbers' seven days, the home card's today */
  fallback?: string;
}) {
  const router = useRouter();
  const path = usePathname() ?? "/numbers";
  const [custom, setCustom] = useState(period === "custom");
  // «اليوم لهلق» is not a range the picker may hold (its end is yesterday at the latest): the picked days start from yesterday
  const [a, setA] = useState(period === "0" ? yesterday : from);
  const [b, setB] = useState(period === "0" ? yesterday : to);

  const params = useSearchParams();
  // the market chosen stays while the period changes
  const market = params?.get("market");
  const rest = keep === "all" ? Object.fromEntries([...(params?.entries() ?? [])].filter(([k]) => !PERIOD_PARAMS.includes(k))) : market ? { market } : {};
  const go = (q: Record<string, string>) => {
    const qs = new URLSearchParams({ ...rest, ...q }).toString();
    router.replace(qs ? `${path}?${qs}` : path, { scroll: false });
  };
  const choose = (p: string) => {
    if (p === "custom") return setCustom(true);
    setCustom(false);
    go(p === fallback ? {} : { p });
  };

  return (
    <div className="space-y-2" data-tour="range">
      <Segmented<string> label="الفترة" value={custom ? "custom" : period} onChange={choose} options={options} className="max-w-full flex-wrap" />
      {covers ? <p className="m-0 text-base text-fg-muted">{covers}</p> : null}
      {custom ? (
        <div className="flex flex-wrap items-center gap-2 text-base text-fg-muted">
          من
          <Input type="date" dir="ltr" value={a} max={b} onChange={(e) => setA(e.target.value)} className="w-44" aria-label="من" />
          لـ
          <Input type="date" dir="ltr" value={b} min={a} max={yesterday} onChange={(e) => setB(e.target.value)} className="w-44" aria-label="لـ" />
          <Button size="sm" disabled={!a || !b} onClick={() => go({ p: "custom", from: a, to: b })}>
            اعرض
          </Button>
        </div>
      ) : null}
    </div>
  );
}
