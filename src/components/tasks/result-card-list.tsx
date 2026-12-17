import Link from "next/link";
import { ResultCardView } from "@/components/tasks/result-cards";
import { CardButtons } from "@/components/tasks/card-buttons";
import { Pill } from "@/components/ui/pill";
import { ResultCardWheel } from "@/components/tasks/result-card-wheel";
import type { ListedCard } from "@/server/result-list";

const when = (iso: string) => new Intl.DateTimeFormat("ar-SY-u-nu-latn", { timeZone: "Asia/Amman", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));

/** the parts of «المهمة · المصدر» that say something: a part that is only «—» is left out (the owner saw «— · — ·» above a card) */
export const labelParts = (label: string): string[] => label.split(" · ").map((p) => p.trim()).filter((p) => p && p !== "—");

/**
 * «النتائج» (D341): every result as ONE card with everything inside it — where it came from and when on top, its facts, then «اضغط هنا» (the page where the thing was found, in a new tab) and the decision buttons the owner set for its type.
 * A decided card says so. One column on a phone.
 */
export function ResultCardList({ cards, wheel = false }: { cards: readonly ListedCard[]; /** D361: the same cards on the owner's wheel instead of a grid */ wheel?: boolean }) {
  if (wheel) return <ResultCardWheel cards={cards.map((c) => ({ id: c.id, title: c.label || c.id, node: <OneCard c={c} />, href: c.taskKey ? `/tasks/${encodeURIComponent(c.taskKey)}` : null }))} />;
  return (
    <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 md:grid-cols-2 xl:grid-cols-3">
      {cards.map((c) => (
        <li key={c.id}>
          <OneCard c={c} />
        </li>
      ))}
    </ul>
  );
}

function OneCard({ c }: { c: ListedCard }) {
  const parts = labelParts(c.label);
  return (
    <>
            <ResultCardView
              card={c.card}
              className="h-full"
              meta={
                <p className="m-0 flex flex-wrap items-center gap-x-2 gap-y-1">
                  {c.taskKey && parts[0] ? (
                    <Link href={`/tasks/${encodeURIComponent(c.taskKey)}`} className="font-semibold text-info hover:underline">
                      {parts[0]}
                    </Link>
                  ) : parts[0] ? (
                    <span>{parts[0]}</span>
                  ) : null}
                  {parts.slice(1).map((p, i) => (
                    <span key={`${i}-${p}`}>· {p}</span>
                  ))}
                  <span>{parts.length ? "· " : ""}{when(c.at)}</span>
                  {c.typeName ? <span>· {c.typeName}</span> : null}
                  {c.filterState === "decided" ? <Pill tone="ok">اتقرّر</Pill> : null}
                </p>
              }
              footer={
                <>
                  {c.link ? (
                    <a href={c.link.href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-base font-semibold text-info hover:underline">
                      اضغط هنا · {c.link.host}
                    </a>
                  ) : null}
                  <CardButtons cardId={c.id} buttons={c.buttons} />
                </>
              }
            />
    </>
  );
}
