"use client";

import { useState, type ReactNode } from "react";
import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * ONE line of filters (D341): the search on one side, a «فلتر» button on the other that opens everything else under it. The button says how many filters are on. The panel is in the page already (closed with `hidden`): opening it asks nothing from the server.
 */
export function FilterToggle({ leading, active, openAtFirst = false, children }: { leading: ReactNode; active: number; openAtFirst?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(openAtFirst);
  return (
    <div className="space-y-3" data-tour="results-filters">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">{leading}</div>
        <Button variant="secondary" aria-expanded={open} aria-controls="results-filter-panel" onClick={() => setOpen((o) => !o)}>
          <SlidersHorizontal className="size-4" aria-hidden />
          فلتر{active > 0 ? ` (${active})` : ""}
        </Button>
      </div>
      <div id="results-filter-panel" hidden={!open} className="space-y-3 rounded-card border border-border bg-surface-1 p-3">
        {children}
      </div>
    </div>
  );
}
