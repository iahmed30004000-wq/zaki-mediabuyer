"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { pressCard } from "@/lib/card-press";
import type { OfferedButton } from "@/core/result-actions";

/**
 * The decision buttons of one result card. A press goes through `/api/results/press` (the card is claimed first: a second press, here or elsewhere, is told it was decided). While one press runs every button of the card waits;
 * a disabled button says why in words under the row. After a press the card says what was done, in the effect's own words, and the page is read again.
 */
export function CardButtons({ cardId, buttons }: { cardId: string; buttons: readonly OfferedButton[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<{ did: string; href: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  if (!buttons.length && !done) return null;
  if (done) {
    return (
      <p className="m-0 text-base font-semibold text-fg" role="status">
        {done.did}
        {done.href ? (
          <>
            {" "}
            <Link href={done.href} className="text-info hover:underline">
              افتحها
            </Link>
          </>
        ) : null}
      </p>
    );
  }

  async function press(key: string) {
    if (busy) return;
    setBusy(key);
    setError(null);
    const r = await pressCard(cardId, key);
    setBusy(null);
    if (!r.ok) {
      setError(r.error);
      // no network: a new read of the page would only fail again
      if (!r.offline) startTransition(() => router.refresh());
      return;
    }
    setDone({ did: r.did, href: r.href });
    startTransition(() => router.refresh());
  }

  const reasons = [...new Set(buttons.filter((b) => b.why).map((b) => `«${b.words}»: ${b.why}`))];
  return (
    <div className="space-y-1" data-tour="card-buttons">
      <div className="flex flex-wrap gap-2">
        {buttons.map((b) => (
          <Button key={b.key} size="sm" variant="secondary" disabled={!!b.why || !!busy} loading={busy === b.key} onClick={() => press(b.key)}>
            {b.words}
          </Button>
        ))}
      </div>
      {reasons.map((w) => (
        <p key={w} className="m-0 text-base text-fg-muted">
          {w}
        </p>
      ))}
      {error ? (
        <p className="m-0 text-base font-semibold text-fg" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
