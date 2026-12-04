import { ChevronDown } from "lucide-react";
import { Pill } from "@/components/ui/pill";

export interface GeneralRuleLine {
  id: string;
  sentence: string;
  then: string | null;
  enabled: boolean;
}

/**
 * Under a country's rules (T11 · D186): the «عام» rules apply there too, so they are listed below, folded, and read-only (they are edited under «عام»). Nothing when there are none.
 * The count is the number of rules, on or off; a switched-off one says so.
 */
export function GeneralRulesFold({ rules }: { rules: GeneralRuleLine[] }) {
  if (!rules.length) return null;
  return (
    <details data-tour="general-rules" className="group rounded-card border border-border bg-surface-1">
      <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3">
        <span className="min-w-0 flex-1">
          <span className="block text-base font-extrabold text-fg">قواعد عامة بتنطبق كمان ({rules.length})</span>
          <span className="block text-sm text-fg-muted">قواعد «عام» شغّالة على كل البلدان، وبتتعدّل من «عام»</span>
        </span>
        <ChevronDown className="size-5 shrink-0 text-fg-muted transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <ul className="divide-y divide-border border-t border-border">
        {rules.map((r) => (
          <li key={r.id} className="flex items-start gap-3 px-4 py-3">
            <span className="min-w-0 flex-1">
              <span className="block text-base text-fg">{r.sentence}</span>
              {r.then ? <span className="block text-sm text-fg-muted">وإذا انكسرت: {r.then}</span> : null}
            </span>
            <Pill tone={r.enabled ? "ok" : "neutral"}>{r.enabled ? "شغّالة" : "مطفية"}</Pill>
          </li>
        ))}
      </ul>
    </details>
  );
}
