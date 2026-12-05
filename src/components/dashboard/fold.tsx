import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { SectionSkeleton } from "@/components/home/home-sections";
import { cn } from "@/lib/utils";

/**
 * A FOLDED SECTION of «لوحة التحكم» (D199). The bar is a plain link to the same page with `?open=` changed, so it works with no script and the back button keeps what was open. While it is shut its content is never
 * rendered — nothing of it is read from the database or sent to the phone; opened, it streams in behind a skeleton. `children` is created by the page but only rendered here, when `open` is true.
 */
export function Fold({ id, title, hint, open, href, children }: { id: string; title: string; hint?: string; open: boolean; href: string; children: ReactNode }) {
  return (
    <section id={id} className="min-w-0 scroll-mt-20" data-fold={id} aria-label={title}>
      <Link
        href={href}
        scroll={false}
        replace
        aria-expanded={open}
        className={cn("flex min-h-12 min-w-0 items-center justify-between gap-3 rounded-card border border-border bg-surface-1 px-4 py-2 hover:bg-surface-2", open && "rounded-b-none border-b-0")}
      >
        <span className="min-w-0">
          <span className="block font-display text-lg font-bold text-fg">{title}</span>
          {hint ? <span className="block text-sm text-fg-muted">{hint}</span> : null}
        </span>
        <ChevronDown className={cn("size-5 shrink-0 text-fg-muted transition-transform", open && "rotate-180")} aria-hidden />
      </Link>
      {open ? (
        <div className="min-w-0 space-y-4 rounded-b-card border border-t-0 border-border p-3 md:p-4">
          <Suspense fallback={<SectionSkeleton rows={2} />}>{children}</Suspense>
        </div>
      ) : null}
    </section>
  );
}
