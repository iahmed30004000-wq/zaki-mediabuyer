"use client";

import * as React from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "./button";
import { Tap } from "./tap";
import { FAMILY_TONE, ON_TONE } from "./piece-tones";
import type { PieceFamily } from "./piece";

/**
 * «شو بعدها؟» — three suggestions under the last piece (the first three of the row of `suggestNext`), then «كل القطع». One tap adds the piece, complete, with its defaults.
 * Each suggestion is a small coloured key (48px high, a third of the width): the icon and the verb. Nothing here depends on hover.
 */
export interface Suggestion {
  key: string;
  family: PieceFamily;
  icon: LucideIcon;
  verb: string;
}

export function SuggestRow({ suggestions, onPick, onAll, title = "شو بعدها؟", allLabel = "كل القطع", className }: { suggestions: readonly Suggestion[]; onPick: (key: string) => void; onAll: () => void; title?: string; allLabel?: string; className?: string }) {
  return (
    <section aria-label={title} className={cn("flex flex-col gap-2", className)}>
      <h3 className="text-sm font-bold text-fg-muted">{title}</h3>
      <ul className="grid grid-cols-3 gap-2">
        {suggestions.slice(0, 3).map((s) => {
          const Icon = s.icon;
          return (
            <li key={s.key}>
              <Tap onClick={() => onPick(s.key)} className={cn("flex min-h-14 w-full flex-col items-center justify-center gap-0.5 rounded-xl px-1.5 py-2 text-sm font-bold shadow-key active:translate-y-0.5 active:shadow-key-down", FAMILY_TONE[s.family].bg, ON_TONE[s.family])}>
                <Icon className="size-5" aria-hidden />
                <span className="max-w-full truncate">{s.verb}</span>
              </Tap>
            </li>
          );
        })}
      </ul>
      <Button variant="secondary" size="sm" block onClick={onAll}>
        {allLabel}
      </Button>
    </section>
  );
}
