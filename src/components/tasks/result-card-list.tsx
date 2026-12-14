import Link from "next/link";
import { ResultCardView } from "@/components/tasks/result-cards";
import { CardButtons } from "@/components/tasks/card-buttons";
import { Pill } from "@/components/ui/pill";
import type { ListedCard } from "@/server/result-list";

const when = (iso: string) => new Intl.DateTimeFormat("ar-SY-u-nu-latn", { timeZone: "Asia/Amman", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));

/**
 * «النتائج»: every result as a card with its facts, the label of where it came from («المهمة · المصدر», drawn by code from the keys) and when. A decided card says so. One column on a phone. Under it «اضغط هنا» (the page where the thing was found, in a new tab) and the decision buttons the owner set for its type.
 */
export function ResultCardList({ cards }: { cards: readonly ListedCard[] }) {
  return (
    <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 md:grid-cols-2 xl:grid-cols-3">
      {cards.map((c) => (
        <li key={c.id} className="space-y-1">
          <p className="m-0 flex flex-wrap items-center gap-x-2 gap-y-1 text-base text-fg-muted">
            {c.taskKey ? (
              <Link href={`/tasks/${encodeURIComponent(c.taskKey)}`} className="font-semibold text-info hover:underline">
                {c.label}
              </Link>
            ) : (
              <span>{c.label}</span>
            )}
            <span>· {when(c.at)}</span>
            {c.typeName ? <span>· {c.typeName}</span> : null}
            {c.filterState === "decided" ? <Pill tone="ok">اتقرّر</Pill> : null}
          </p>
          <ResultCardView card={c.card} className="h-full" />
          {c.link ? (
            <a href={c.link.href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-base font-semibold text-info hover:underline">
              اضغط هنا · {c.link.host}
            </a>
          ) : null}
          {c.buttons.length ? <CardButtons cardId={c.id} buttons={c.buttons} /> : null}
        </li>
      ))}
    </ul>
  );
}
