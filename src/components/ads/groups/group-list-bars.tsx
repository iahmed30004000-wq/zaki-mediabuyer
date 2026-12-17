"use client";

import Link from "next/link";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { GroupView } from "@/core/ad-groups";
import { useQueryNav } from "@/lib/use-query-nav";

/**
 * The two lines every card used to repeat (D366, «معجوقة»), said ONCE above the list: the accounts on «قراءة» (their buttons are off) and the groups stopped from outside the site (the site cannot start those). The card keeps only a small icon.
 */
export function NoticeBars({ groups, readOnlyNames = [] }: { groups: readonly GroupView[]; /** the read-only accounts of the whole list (the page may show only some) */ readOnlyNames?: readonly string[] }) {
  const readOnly = [...new Set([...readOnlyNames, ...groups.flatMap((g) => (g.readOnly ? [g.readOnly] : []))])];
  const outside = groups.some((g) => !g.running && !g.canResume);
  if (!readOnly.length && !outside) return null;
  return (
    <div className="space-y-2" role="status">
      {readOnly.length ? (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-card border border-warn/45 bg-warn/[0.06] p-3 text-base text-fg">
          <Lock className="size-4 shrink-0 text-warn" aria-hidden />
          <span>الأزرار مطفية على {readOnly.map((n) => `«${n}»`).join("، ")}: {readOnly.length > 1 ? "صلاحيتها" : "صلاحيتو"} «قراءة» بس.</span>
          <Link href="/settings/connections#account-permissions" className="inline-flex min-h-11 items-center font-semibold text-info hover:underline">افتحها من الإعدادات</Link>
        </p>
      ) : null}
      {outside ? <p className="rounded-card border border-border bg-surface-2 p-3 text-base text-fg-muted">في مجموعات موقوفة من برّا الموقع: بتشغّلها من ميتا (الأيقونة على كل وحدة بتفتحها).</p> : null}
    </div>
  );
}

/** «السابق · صفحة 2 من 5 · التالي» under the list (the address keeps the page: `?pg=`); nothing when there is one page */
export function Pager({ page, pages, total }: { page: number; pages: number; total: number }) {
  const nav = useQueryNav();
  if (pages <= 1) return null;
  // the new page starts at its top (the pager is at the bottom of the old one)
  const go = (p: number) => {
    nav.set({ pg: p <= 1 ? null : String(p) });
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  };
  return (
    <nav aria-label="صفحات المجموعات" className="flex flex-wrap items-center justify-between gap-2">
      <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => go(page - 1)}>السابق</Button>
      <span className="text-base font-semibold text-fg-muted" aria-live="polite">صفحة <span className="tabular-nums text-fg">{page}</span> من <span className="tabular-nums">{pages}</span> · {total} مجموعة</span>
      <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => go(page + 1)}>التالي</Button>
    </nav>
  );
}

/** «اعرض الموقوفة (n)»: the stopped groups and the ones that spent nothing are behind it; pressed, it says «خبّي الموقوفة» */
export function StoppedToggle({ kept, showAll }: { kept: number; showAll: boolean }) {
  const nav = useQueryNav();
  if (!showAll && kept === 0) return null;
  return (
    <Button variant="ghost" size="sm" onClick={() => nav.set({ sh: showAll ? null : "all", pg: null })}>
      {showAll ? "خبّي الموقوفة" : `اعرض الموقوفة (${kept})`}
    </Button>
  );
}
