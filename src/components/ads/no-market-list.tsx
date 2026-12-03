import Link from "next/link";
import { EmptyState } from "@/components/ui/card";

/** What the strip on the ads says: how many campaigns have no market (their name says none and their account is for none). */
export const noMarketWords = (n: number): string => (n === 1 ? "حملة وحدة ما إلها سوق" : `${n} حملة ما إلها سوق`) + " (اسمها ما بيقول سوق وحسابها بلا سوق)، وما بتطلع تحت أي بلد لحد ما يتحدّد سوق حسابها";

/** `?unplaced=1` of the ads: the campaigns with no market, by name, and where to place them (the account's market, in «القواعد»). Read-only: the market is written on the account, not on the campaign. */
export function NoMarketList({ names, back }: { names: string[]; back: string }) {
  return (
    <section className="space-y-3" aria-label="حملات بلا سوق">
      <Link href={back} className="inline-flex min-h-11 items-center text-base font-semibold text-info hover:underline">
        رجوع للحملات
      </Link>
      {names.length ? (
        <>
          <p className="text-base text-fg-muted">هدول الحملات اسمها ما بيقول سوق وحسابها بلا سوق. حدّد سوق الحساب من «القواعد» ← «سوق الحساب» وبتطلع تحت بلدها.</p>
          <ul className="divide-y divide-border rounded-card border border-border bg-surface-1">
            {names.map((n) => (
              <li key={n} className="px-4 py-3 text-base text-fg">
                {n}
              </li>
            ))}
          </ul>
          <Link href="/rules#money" className="inline-flex min-h-11 items-center text-base font-semibold text-info hover:underline">
            افتح سوق الحساب
          </Link>
        </>
      ) : (
        <EmptyState title="كل الحملات إلها سوق" hint="ما في شي بدها تحديد." />
      )}
    </section>
  );
}
