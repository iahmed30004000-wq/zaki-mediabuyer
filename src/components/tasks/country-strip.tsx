import Link from "next/link";
import { COUNTRY_URL } from "@/lib/country-urls";

/** The strip on every screen that is filtered by country (T11 · D179): how many tasks wait for a country, and a link to the list where the owner places them. Nothing when none wait. */
/** What the strip says on the decisions screens: how many decisions and stopped runs wait on a task that has no country yet. */
export const waitingWords = (n: number): string => (n === 1 ? "قرار أو تشغيلة وحدة مربوطة بمهمة بدها تحديد بلد" : `${n} قرار أو تشغيلة مربوطة بمهام بدها تحديد بلد`) + "، وما بتطلع تحت أي بلد لحد ما تتحدّد";

/** What the strip on the videos says: how many products have no market the numbers know (so their videos have no country). */
export const noProductMarketWords = (n: number): string => (n === 1 ? "منتج وحدة" : `${n} منتج`) + " ما إله سوق معروف، فيديوهاته ما بتطلع تحت أي بلد لحد ما يتحدّد سوقه";

export function CountryStrip({ count, text, href = COUNTRY_URL.unplaced }: { count: number; /** the words for a count (the default is about tasks) */ text?: (n: number) => string; /** where «شوفها» goes */ href?: string }) {
  if (count <= 0) return null;
  return (
    <div data-tour="unplaced" className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-border bg-surface-1 px-4 py-3 text-base text-fg">
      <span>{text ? text(count) : count === 1 ? "مهمة وحدة بدها تحديد بلد، وما بتطلع تحت أي بلد لحد ما تتحدّد" : `${count} مهمة بدها تحديد بلد، وما بتطلع تحت أي بلد لحد ما تتحدّد`}</span>
      <Link href={href} className="font-semibold text-info hover:underline">
        شوفها
      </Link>
    </div>
  );
}
