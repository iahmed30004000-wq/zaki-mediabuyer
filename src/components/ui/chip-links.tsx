"use client";

import { Suspense } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";

export interface ChipLinkItem {
  /** the value of the address's `param` this chip stands for (null = the param is left out: «all») */
  value: string | null;
  label: string;
  /** a second line under the label (an account's permission) */
  sub?: string;
  /** a number beside the label */
  count?: number;
  /** a colour dot before the label (a token class: «bg-cat-1») */
  dot?: string;
}

/**
 * A row of choices that live in the address (an account of the ads manager): real links, the chosen one marked, every other filter of the page kept as it is,
 * so Back, a refresh and a shared link keep the choice. It scrolls sideways inside its own row on a phone; every chip is at least 44px tall.
 */
/** `unit`: what the number on a chip counts, said to a screen reader (default: campaigns). */
export function ChipLinks(props: { items: readonly ChipLinkItem[]; param: string; label: string; className?: string; unit?: string; /** on a desktop the chips share the whole row equally instead of sitting at its start (D366) */ spread?: boolean }) {
  // useSearchParams needs a Suspense boundary (the static pass of the build); the fallback is an empty row of the same height
  return (
    <Suspense fallback={<div aria-hidden className="min-h-11" />}>
      <Row {...props} />
    </Suspense>
  );
}

function Row({ items, param, label, className, unit = "حملة", spread = false }: { items: readonly ChipLinkItem[]; param: string; label: string; className?: string; unit?: string; spread?: boolean }) {
  const pathname = usePathname();
  const query = useSearchParams();
  const asked = query.get(param);
  // an address that names something the row does not list (a stale link) shows «all» as the chosen one
  const current = items.some((i) => i.value === asked) ? asked : null;
  const hrefOf = (value: string | null) => {
    const q = new URLSearchParams(query.toString());
    q.delete("open");
    q.delete("limit"); // a new choice starts from the first page of cards
    if (value) q.set(param, value);
    else q.delete(param);
    return `${pathname}${q.size ? `?${q}` : ""}`;
  };
  return (
    <nav aria-label={label} className={cn("-mx-1 flex gap-2 overflow-x-auto px-1 pb-1", spread && "md:mx-0 md:grid md:grid-flow-col md:auto-cols-fr md:overflow-visible md:px-0", className)}>
      {items.map((i) => {
        const active = (current ?? null) === i.value;
        return (
          <Link
            key={i.value ?? "all"}
            href={hrefOf(i.value)}
            scroll={false}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative flex min-h-11 shrink-0 flex-col justify-center rounded-xl border px-3 py-1 text-start transition-colors focus-visible:ring-[3px] focus-visible:ring-info", spread && "md:items-center md:text-center",
              active ? "border-accent bg-accent/10 text-fg" : "border-border bg-surface-1 text-fg-muted hover:text-fg",
            )}
          >
            <span className="flex items-center gap-1.5 text-base font-semibold">
              {i.dot ? <span aria-hidden className={cn("size-3 shrink-0 rounded-full", i.dot)} /> : null}
              {i.label}
              {i.count !== undefined ? <span className="tabular-nums text-sm text-fg-muted">{i.count}<span className="sr-only"> {unit}</span></span> : null}
            </span>
            {i.sub ? <span className="text-sm text-fg-muted">{i.sub}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}
