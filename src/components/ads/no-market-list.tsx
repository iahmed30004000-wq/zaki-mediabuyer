import Link from "next/link";
import { MarketSuggestList, type SuggestItem } from "@/components/ads/market-suggest-list";
import type { CountryOption } from "@/core/country-scope";

/** What the strip on the ads says: how many campaigns have no market (their name says none and their account is for none). */
export const noMarketWords = (n: number): string => (n === 1 ? "حملة وحدة ما إلها سوق" : `${n} حملة ما إلها سوق`) + " (اسمها ما بيقول سوق وحسابها بلا سوق)، وما بتطلع تحت أي بلد لحد ما يتحدّد سوقها";

/** `?unplaced=1` of the ads: the campaigns with no market, each with what the site suggests (a token in its name, else its account's market) and a confirm button; nothing is written until it is pressed (T11 · D188). */
export function NoMarketList({ items, options, canConfirm, back }: { items: SuggestItem[]; options: CountryOption[]; canConfirm: boolean; back: string }) {
  return (
    <section className="space-y-3" aria-label="حملات بلا سوق">
      <Link href={back} className="inline-flex min-h-11 items-center text-base font-semibold text-info hover:underline">
        رجوع للحملات
      </Link>
      <MarketSuggestList items={items} options={options} canConfirm={canConfirm} />
    </section>
  );
}
