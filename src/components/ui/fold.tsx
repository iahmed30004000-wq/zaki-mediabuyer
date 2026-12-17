"use client";

import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Tap } from "@/components/ui/tap";
import { useSaved } from "@/lib/use-saved";
import { cn } from "@/lib/utils";

/**
 * A part of a page the person can fold away and bring back with one button (the owner's order 17/12: the cards and the filters stood on top of the cards «معجوجين» and he wanted to hide them to see the page). The choice is remembered on his device, per part (`id`);
 * it starts open. What is folded is only hidden from view (`hidden`), still on the page, so nothing typed or chosen in it is lost.
 */
export function Fold({ id, title, children, extra, className, tour, defaultClosed = false }: { /** starts folded (a part the owner reaches for sometimes: the bank's tools); his own choice wins afterwards */ defaultClosed?: boolean; id: string; title: string; children: ReactNode; /** the guide's target: it sits on the whole part, so the tour still finds it while the inside is folded */ tour?: string; /** a small line beside the title, always seen (the count of what is on) */ extra?: ReactNode; className?: string }) {
  const [saved, set] = useSaved(`fold.${id}`);
  const open = saved === "closed" ? false : saved === "open" ? true : !defaultClosed;
  return (
    <section aria-label={title} data-tour={tour} className={cn("space-y-2", className)}>
      <div className="flex items-center justify-between gap-2">
        <p className="flex min-w-0 items-center gap-2 text-base font-extrabold text-fg">
          {title}
          {extra ? <span className="text-sm font-normal text-fg-muted">{extra}</span> : null}
        </p>
        <Tap type="button" aria-expanded={open} aria-label={`${open ? "خبّي" : "أظهر"} ${title}`} onClick={() => set(open ? "closed" : defaultClosed ? "open" : null)} className="inline-flex min-h-11 items-center gap-1 rounded-lg px-3 text-base font-semibold text-fg-muted hover:bg-surface-2 hover:text-fg">
          {open ? "خبّي" : "أظهر"}
          <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} aria-hidden />
        </Tap>
      </div>
      <div hidden={!open} className="space-y-2">
        {children}
      </div>
    </section>
  );
}
