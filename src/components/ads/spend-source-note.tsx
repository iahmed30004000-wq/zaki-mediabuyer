"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { SourceBadge } from "@/components/mb/num";
import { Button } from "@/components/ui/button";
import { Tap } from "@/components/ui/tap";
import type { SpendSourceNote } from "@/core/spend-source";

/**
 * The one line above the ads table when the spend is missing or is not Meta's own (T4 · D140): the reason in words («ناقص مفتاح ميتا»), the source badge when the spend came from Claude, its «ليش؟»,
 * and the button that fixes it. Where a number is not known the cell still says «—»; this line says why.
 */
export function SpendSourceLine({ note }: { note: SpendSourceNote }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div role="status" className="rounded-card border border-border bg-surface-1 px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {note.badge ? <SourceBadge source={note.badge} /> : null}
        <span className="text-base font-semibold text-fg">{note.text}</span>
        <Tap type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)} className="rounded-md px-1 text-sm text-fg-muted underline decoration-dotted underline-offset-4 max-md:min-h-[44px]">
          ليش؟
        </Tap>
        {note.action ? (
          <Link href={note.action.href} className="ms-auto">
            <Button size="sm" variant="secondary" type="button">
              {note.action.label}
            </Button>
          </Link>
        ) : null}
      </div>
      {open ? (
        <p id={id} className="mt-2 text-sm leading-6 text-fg-muted">
          {note.why}
        </p>
      ) : null}
    </div>
  );
}
