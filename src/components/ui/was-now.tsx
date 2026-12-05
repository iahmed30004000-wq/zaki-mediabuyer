import { Num } from "@/components/mb/num";
import type { Source, TermKey } from "@/lib/glossary";
import { fmt, fmtExact } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Delta, type DeltaTone } from "./delta";
import { Sparkline } from "./sparkline";

/**
 * «كنا ← صرنا» (docs/rebuild-v6/03-look.md §7): the label, the number NOW in the big size (with its source badge and its «ليش؟» through `Num`), «كنا …» under it,
 * the difference in words (`Delta`) and the little line. It replaces `Stat` on the home and the numbers screens. Every number arrives computed: this tile draws.
 * A missing number is «—» with the REASON in a sentence (`missing`) and no picture — never a zero, never a silence.
 */
export function WasNow({
  label,
  now,
  was,
  unit = "",
  term,
  source,
  delta,
  series,
  missing,
  wasMissing,
  provisional = false,
  digits,
  tone,
  compact = false,
  note,
  className,
}: {
  label: string;
  now: number | null | undefined;
  was: number | null | undefined;
  unit?: "$" | "%" | "x" | "";
  term?: TermKey;
  source?: Source;
  /** from the code: the words and whether the direction is good for this number */
  delta?: { words: string; tone: DeltaTone } | null;
  series?: readonly (number | null | undefined)[];
  /** why the number is missing, in a sentence («ميتا مش مربوطة») */
  missing?: string | null;
  /** D202: «كنا» is incomplete (Meta's spend of those days is not all in): the sentence stands where «كنا» would be, and there is no difference */
  wasMissing?: string | null;
  /** the last day has orders that can still be confirmed: the number can still move («مبدئي») */
  provisional?: boolean;
  /** decimals of a `$` figure (default 2) */
  digits?: number;
  /** the colour of the figure itself against the owner's target and break-even (the cost of a real order): green · amber · red. The `Delta` has its own. */
  tone?: "ok" | "warn" | "danger";
  /** D199: the small tile of the first screen: tighter, and no little line (the line is in the number's own details) */
  compact?: boolean;
  /** D218: one small line under the tile (why the refused ones were refused) — drawn only when the tile has a number */
  note?: string | null;
  className?: string;
}) {
  const absent = now === null || now === undefined || Number.isNaN(now);
  return (
    <div className={cn("flex min-w-0 flex-col gap-1 rounded-xl border border-border bg-surface-1", compact ? "p-3" : "p-4", className)}>
      <span className="flex flex-wrap items-center gap-x-2 text-sm font-semibold text-fg-muted">
        {label}
        {provisional && !absent ? <span className="rounded-full bg-surface-2 px-2 text-sm font-semibold text-fg-muted">مبدئي</span> : null}
      </span>
      <Num value={now} unit={unit} term={term} source={source} label={label} big={!compact} mid={compact} digits={digits} tone={tone} />
      {absent ? (
        missing ? <span className="text-sm text-fg-muted">{missing}</span> : null
      ) : (
        <>
          {wasMissing ? (
            <span className="text-sm text-fg-muted">كنا — ({wasMissing})</span>
          ) : (
            <span className="text-sm text-fg-muted">
              كنا <span dir="ltr" className="font-display tabular-nums">{digits === undefined ? fmt(was, unit) : fmtExact(was, unit, digits)}</span>
            </span>
          )}
          {delta && !wasMissing ? <Delta words={delta.words} tone={delta.tone} /> : null}
          {series && !compact ? <Sparkline values={series} className="mt-1" /> : null}
          {note ? <span className="text-sm text-fg-muted">{note}</span> : null}
        </>
      )}
    </div>
  );
}
