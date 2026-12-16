import Link from "next/link";
import { ChipLinks } from "@/components/ui/chip-links";
import { JobNumber } from "@/components/ui/job-number";
import { Pill, type PillTone } from "@/components/ui/pill";
import { FAMILIES, SLOT_STATE_AR, familyOf, hrefOfSlot, type SlotState, type SlotView } from "@/core/task-slots";
import { cn } from "@/lib/utils";

/** The family colours, written out in full so Tailwind sees every class. */
const EDGE: Record<1 | 2 | 3 | 4 | 5, string> = { 1: "border-s-cat-1", 2: "border-s-cat-2", 3: "border-s-cat-3", 4: "border-s-cat-4", 5: "border-s-cat-5" };
const DOT: Record<1 | 2 | 3 | 4 | 5, string> = { 1: "bg-cat-1", 2: "bg-cat-2", 3: "bg-cat-3", 4: "bg-cat-4", 5: "bg-cat-5" };
const TONE: Record<SlotState, PillTone> = { empty: "neutral", off: "warn", on: "ok" };

/** One slot: its number, its name, its state in a word, and the family colour on its edge. The whole card opens its page. */
export function SlotCard({ view }: { view: SlotView }) {
  const family = familyOf(view.slot.family);
  return (
    <Link
      href={hrefOfSlot(view)}
      className={cn("flex min-h-13 items-center gap-3 rounded-card border border-border border-s-4 bg-surface-1 px-3 py-2 shadow-card hover:bg-surface-2", family ? EDGE[family.tone] : "border-s-border")}
    >
      <JobNumber n={view.slot.number} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-base font-bold text-fg">{view.slot.name}</span>
        {family ? <span className="block truncate text-sm text-fg-muted">{family.name}</span> : null}
      </span>
      <Pill tone={TONE[view.state]}>{SLOT_STATE_AR[view.state]}</Pill>
    </Link>
  );
}

/** The strip of «المهام»: the five families as colour chips (they filter the slots below by the address) and a card per slot. A slot with no task is «فاضية» and opens its own page: nothing is made or switched on from here. */
export function SlotsStrip({ views, family }: { views: readonly SlotView[]; family: string | null }) {
  const chips = [{ value: null, label: "كل العيل", count: views.length }, ...FAMILIES.map((f) => ({ value: f.key as string | null, label: f.name, count: views.filter((v) => v.slot.family === f.key).length }))];
  const shown = views.filter((v) => family === null || v.slot.family === family);
  return (
    <section data-tour="slots" aria-label="خانات المهام" className="space-y-3">
      <ChipLinks items={chips} param="family" label="عيلات المهام" />
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-fg-muted">
        {FAMILIES.map((f) => (
          <span key={f.key} className="inline-flex items-center gap-1.5">
            <span aria-hidden className={cn("size-3 rounded-full", DOT[f.tone])} />
            {f.name}
          </span>
        ))}
      </p>
      <ul className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
        {shown.map((v) => (
          <li key={v.slot.id}>
            <SlotCard view={v} />
          </li>
        ))}
      </ul>
    </section>
  );
}
