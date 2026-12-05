import { Skeleton } from "./skeleton";

/**
 * D201: what a place shows from the first instant of a tap, while the server works out the page — the SHAPE of that place (a status line, then cards / a list / a table), so the tap is felt at once and the page does not jump
 * when the real one arrives. Each place's `loading.tsx` picks one. Server component: no hooks, no provider.
 */
export type SkeletonShape = "cards" | "list" | "table";

export function PageSkeleton({ shape, label = "عم يحمّل" }: { shape: SkeletonShape; label?: string }) {
  return (
    <div className="space-y-4" aria-busy="true" aria-label={label} role="status">
      <Skeleton className="h-12 w-full rounded-card" />
      {shape === "cards" ? (
        <>
          <div className="grid grid-cols-2 gap-3">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-24 rounded-card" />
            ))}
          </div>
          <Skeleton className="h-40 w-full rounded-card" />
          <Skeleton className="h-24 w-full rounded-card" />
        </>
      ) : shape === "list" ? (
        <div className="space-y-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-16 w-full rounded-card" />
          ))}
        </div>
      ) : (
        <>
          <Skeleton className="h-10 w-2/3 rounded-card" />
          <div className="space-y-2">
            {[0, 1, 2, 3, 4, 5, 6].map((i) => (
              <Skeleton key={i} className="h-12 w-full rounded-card" />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
