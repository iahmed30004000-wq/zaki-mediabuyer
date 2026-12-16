import { Card, CardBody } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { FactsTable } from "@/components/ui/facts-table";
import { Pill, type PillTone } from "@/components/ui/pill";
import {
  KIND_AR,
  STATE_AR,
  type CardState,
  type ResultCard,
} from "@/core/result-cards";
import { cn } from "@/lib/utils";

/** Colour follows the site's rule (08 §2): gold-ish «بانتظار قرارك» is the warn tone, red only for «خطر», the rest is quiet. */
const TONE: Record<CardState, PillTone> = {
  new: "info",
  changed: "info",
  seen_before: "neutral",
  needs_decision: "warn",
  danger: "danger",
  fyi: "neutral",
};

/** One result card (docs/almashhad-study/08-result-cards.md §2): kind and state · title · three facts at most, each with where it came from, «—» when missing · one warning · one link. No picture is loaded from an address as it stands. */
export function ResultCardView({
  card,
  className,
  meta,
  footer,
}: {
  card: ResultCard;
  className?: string;
  /** D341: the line that says where it came from and when — INSIDE the card, on top */
  meta?: React.ReactNode;
  /** D341: what goes under it (the page where it was found, the decision buttons) — INSIDE the card, at the bottom */
  footer?: React.ReactNode;
}) {
  return (
    <Card className={cn(card.state === "danger" && "border-danger", className)}>
      <CardBody className="space-y-3">
        {meta ? <div className="text-base text-fg-muted">{meta}</div> : null}
        <div className="flex flex-wrap items-center gap-2">
          <Chip>{KIND_AR[card.kind]}</Chip>
          <Pill tone={TONE[card.state]}>{STATE_AR[card.state]}</Pill>
        </div>
        <h3 className="m-0 text-base font-bold leading-7 text-fg">
          {card.title}
        </h3>
        {card.facts.length ? (
          <FactsTable
            showEmpty
            facts={card.facts.map((f) => ({
              label: f.label,
              why: f.source ? `ما وصل من ${f.source}` : "ما وصل من المصدر",
              value: f.value ? (
                <>
                  {f.value}
                  {f.source ? (
                    <span className="block text-sm font-normal text-fg-muted">
                      {f.source}
                    </span>
                  ) : null}
                </>
              ) : null,
            }))}
          />
        ) : null}
        {card.changed ? (
          <p className="m-0 text-base text-fg">{card.changed}</p>
        ) : null}
        {card.warn ? (
          <p className="m-0 text-base font-semibold text-fg">{card.warn}</p>
        ) : null}
        {card.details ? (
          <a
            href={card.details}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex min-h-11 items-center text-base font-semibold text-info hover:underline"
          >
            التفاصيل
          </a>
        ) : null}
        {footer}
      </CardBody>
    </Card>
  );
}

/** A run's cards, newest-urgent first is the agent's own order (it knows what it found first); one column on a phone, three on a wide screen. */
export function ResultCards({ cards }: { cards: readonly ResultCard[] }) {
  if (!cards.length) return null;
  return (
    <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 md:grid-cols-2 xl:grid-cols-3">
      {cards.map((c, i) => (
        <li key={`${c.key ?? c.title}-${i}`}>
          <ResultCardView card={c} className="h-full" />
        </li>
      ))}
    </ul>
  );
}
