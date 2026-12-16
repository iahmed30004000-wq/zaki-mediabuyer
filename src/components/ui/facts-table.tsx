import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface Fact {
  label: string;
  /** null, undefined or "" = the fact is not known. */
  value: ReactNode | null | undefined;
  /** D343: why the value is «—» (said beside the dash: an empty number says why it is empty) */
  why?: string;
}

const isEmpty = (v: ReactNode | null | undefined) => v === null || v === undefined || v === "" || v === false;

/**
 * A label · value table («البرنامج · الموعد · من وين بيجي»). A fact with no value is NOT shown (no empty field, 04 §3), unless
 * `showEmpty` asks for «—» (a table where the gap itself is information).
 */
export function FactsTable({ facts, showEmpty = false, className }: { facts: readonly Fact[]; showEmpty?: boolean; className?: string }) {
  const rows = showEmpty ? facts : facts.filter((f) => !isEmpty(f.value));
  if (!rows.length) return null;
  return (
    <dl className={cn("divide-y divide-border rounded-card border border-border bg-surface-1", className)}>
      {rows.map((f) => (
        // D343: the label and its value sit side by side from the same edge (not a label at one end and a value at the far end of a wide card)
        <div key={f.label} className="grid grid-cols-[minmax(6.5rem,36%)_minmax(0,1fr)] items-baseline gap-x-4 px-4 py-2.5 text-start text-base">
          <dt className="text-fg-muted">{f.label}</dt>
          <dd className="min-w-0 text-start font-semibold text-fg">
            {isEmpty(f.value) ? (
              <>
                —<span className="block text-sm font-normal text-fg-muted">{f.why ?? "ما انحسب لسا"}</span>
              </>
            ) : (
              f.value
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
