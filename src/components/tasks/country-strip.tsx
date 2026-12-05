import Link from "next/link";
import { COUNTRY_URL } from "@/lib/country-urls";
import { cn } from "@/lib/utils";

/**
 * THE ONE STRIP «بدها تحديد بلد» (T11 · D179, D212): how many tasks (or decisions, rules, campaigns, products) wait for a country, ONE line and the button «شوفها» to the list where the owner places them. Nothing when none wait.
 * The line is short; what it means («ما بتطلع تحت أي بلد لحد ما يتحدّد») is its tooltip and is said on the list it opens. Every screen that has such a strip draws this one; inside another card it is drawn `bare` (no frame of its own).
 */
export const STRIP_WHY = "ما بتطلع تحت أي بلد لحد ما يتحدّد";

/** What the strip says on the decisions screens: how many decisions and stopped runs wait on a task that has no country yet. */
export const waitingWords = (n: number): string => (n === 1 ? "قرار أو تشغيلة وحدة بمهمة بدها تحديد بلد" : `${n} قرار أو تشغيلة بمهام بدها تحديد بلد`);

/** What the strip on the videos says: how many products have no market the numbers know (so their videos have no country). */
export const noProductMarketWords = (n: number): string => (n === 1 ? "منتج وحدة" : `${n} منتج`) + " ما إله سوق معروف";

export function CountryStrip({ count, text, href = COUNTRY_URL.unplaced, bare = false }: { count: number; /** the words for a count (the default is about tasks) */ text?: (n: number) => string; /** where «شوفها» goes */ href?: string; /** no frame: drawn inside another card */ bare?: boolean }) {
  if (count <= 0) return null;
  return (
    <div data-tour="unplaced" title={STRIP_WHY} className={cn("flex min-h-11 items-center justify-between gap-3 text-base text-fg", bare ? "px-4 py-2" : "rounded-card border border-border bg-surface-1 px-4 py-2")}>
      <span className="min-w-0">{text ? text(count) : count === 1 ? "مهمة وحدة بدها تحديد بلد" : `${count} مهمة بدها تحديد بلد`}</span>
      <Link href={href} className="shrink-0 font-semibold text-info hover:underline">
        شوفها
      </Link>
    </div>
  );
}
