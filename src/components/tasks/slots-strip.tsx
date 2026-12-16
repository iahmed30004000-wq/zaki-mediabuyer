import Link from "next/link";
import { ChipLinks } from "@/components/ui/chip-links";
import { JobNumber } from "@/components/ui/job-number";
import { Pill, type PillTone } from "@/components/ui/pill";
import { FAMILIES, SLOT_STATE_AR, SUB_AR, familyOf, hrefOfSlot, type SlotState, type SlotView } from "@/core/task-slots";
import { canOpenPath, type RoleKey } from "@/core/roles";
import { cn } from "@/lib/utils";

/** The family colours, written out in full so Tailwind sees every class. */
const EDGE: Record<1 | 2 | 3 | 4 | 5, string> = { 1: "border-s-cat-1", 2: "border-s-cat-2", 3: "border-s-cat-3", 4: "border-s-cat-4", 5: "border-s-cat-5" };
const DOT: Record<1 | 2 | 3 | 4 | 5, string> = { 1: "bg-cat-1", 2: "bg-cat-2", 3: "bg-cat-3", 4: "bg-cat-4", 5: "bg-cat-5" };
const TONE: Record<SlotState, PillTone> = { empty: "neutral", off: "warn", on: "ok", unknown: "neutral" };

/** One slot: its number, its name, its state in a word, and the family colour on its edge. The whole card opens its page. */
export function SlotCard({ view, role, link = true }: { view: SlotView; role?: RoleKey | null; link?: boolean }) {
  const family = familyOf(view.slot.family);
  const href = hrefOfSlot(view);
  // a card never leads to a door that is closed to the role looking: it is then only a card
  const open = link && (!role || canOpenPath(role, href));
  const cls = cn("flex min-h-13 items-center gap-3 rounded-card border border-border border-s-4 bg-surface-1 px-3 py-2 shadow-card", open && "hover:bg-surface-2", family ? EDGE[family.tone] : "border-s-border");
  const inner = (
    <>
      <JobNumber n={view.slot.number} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-base font-bold text-fg">{view.slot.name}</span>
        <span className="block truncate text-sm text-fg-muted">{view.task ? (view.task.when ?? "—") : view.state === "empty" ? "ما إلها مهمة لسا" : (family?.name ?? "")}</span>
      </span>
      <Pill tone={TONE[view.state]}>{SLOT_STATE_AR[view.state]}</Pill>
    </>
  );
  return open ? (
    <Link href={href} className={cls}>
      {inner}
    </Link>
  ) : (
    <div className={cls}>{inner}</div>
  );
}

/** the chip dots of the families (full class names so Tailwind sees them) */
const CHIP_DOT: Record<1 | 2 | 3 | 4 | 5, string> = { 1: "bg-cat-1", 2: "bg-cat-2", 3: "bg-cat-3", 4: "bg-cat-4", 5: "bg-cat-5" };
const HEAD: Record<1 | 2 | 3 | 4 | 5, string> = { 1: "text-cat-1", 2: "text-cat-2", 3: "text-cat-3", 4: "text-cat-4", 5: "text-cat-5" };

/**
 * The tasks of the owner as ONE drawing (D340): the chips on top with their counts (الكل · الصيد · الصفحات · البنات · التشغيل · الفحص), and under them every family as a coloured section with all its cards — the name, when it runs and its state. «الصيد» has two columns (رقمية · تصنيعية).
 * Nothing is hidden behind a fold: a slot with no task is «فاضية» and opens its own page; nothing is made or switched on from here.
 */
export function SlotsStrip({ views, family, role }: { views: readonly SlotView[]; family: string | null; role?: RoleKey | null }) {
  const chips = [{ value: null, label: "الكل", count: views.length }, ...FAMILIES.map((f) => ({ value: f.key as string | null, label: f.name, count: views.filter((v) => v.slot.family === f.key).length, dot: CHIP_DOT[f.tone] }))];
  const shown = FAMILIES.filter((f) => family === null || f.key === family);
  const card = (v: SlotView) => (
    <li key={v.slot.id}>
      <SlotCard view={v} role={role} />
    </li>
  );
  return (
    <section data-tour="slots" aria-label="المهام" className="space-y-4">
      <ChipLinks items={chips} param="family" label="عيلات المهام" unit="مهمة" />
      {shown.every((f) => !views.some((v) => v.slot.family === f.key)) ? <p className="text-base text-fg-muted">ما في مهام بهالعيلة.</p> : null}
      {shown.map((f) => {
        const mine = views.filter((v) => v.slot.family === f.key);
        if (mine.length === 0) return null;
        const subs = f.key === "hunt" ? (["digital", "manufacturing"] as const) : null;
        return (
          <div key={f.key} className="space-y-2">
            <h2 className={cn("flex items-center gap-2 text-base font-extrabold", HEAD[f.tone])}>
              <span aria-hidden className={cn("size-3 rounded-full", DOT[f.tone])} />
              {f.name}
              <span className="text-sm font-normal text-fg-muted">{mine.length}</span>
            </h2>
            {subs ? (
              <div className="grid gap-3 md:grid-cols-2">
                {subs.map((s) => (
                  <div key={s} className="space-y-2">
                    <p className="text-sm font-bold text-fg-muted">{SUB_AR[s]}</p>
                    <ul className="space-y-2">{mine.filter((v) => v.slot.sub === s).map(card)}</ul>
                  </div>
                ))}
                {/* a slot the owner moved into the hunt has no kind: it is not lost */}
                {mine.some((v) => !v.slot.sub) ? (
                  <div className="space-y-2">
                    <p className="text-sm font-bold text-fg-muted">تانية</p>
                    <ul className="space-y-2">{mine.filter((v) => !v.slot.sub).map(card)}</ul>
                  </div>
                ) : null}
              </div>
            ) : (
              <ul className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">{mine.map(card)}</ul>
            )}
          </div>
        );
      })}
    </section>
  );
}
