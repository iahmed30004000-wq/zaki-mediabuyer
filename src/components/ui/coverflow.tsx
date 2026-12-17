"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { CoverflowCore, dotOf, type CoverflowItem } from "@/lib/coverflow-core";
import { cn } from "@/lib/utils";

export { dotOf };
export type { CoverflowItem };

/** THE WHEEL «العجل الدوّار» (D357) with the site's own arrows. The engine (the ring, the drag, the three dots) is `src/lib/coverflow-core.tsx`, shared with the tasks screen (the mockup's markup cannot import this kit). */
export function Coverflow({ items, label, onOpen, cardWidth, cardRatio }: { items: readonly CoverflowItem[]; label: string; onOpen: (index: number) => void; cardWidth?: string; cardRatio?: number }) {
  return (
    <CoverflowCore
      items={items}
      label={label}
      onOpen={onOpen}
      {...(cardWidth ? { cardWidth } : {})}
      {...(cardRatio ? { cardRatio } : {})}
      renderArrow={({ dir, label: l, className, onClick }) => (
        <IconButton aria-label={l} className={cn(className, "bg-surface-1/90")} onClick={onClick}>
          {dir === -1 ? <ChevronRight className="size-5" aria-hidden /> : <ChevronLeft className="size-5" aria-hidden />}
        </IconButton>
      )}
    />
  );
}
