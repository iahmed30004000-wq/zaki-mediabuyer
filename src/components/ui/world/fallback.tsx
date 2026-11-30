import type { WorldSnapshot } from "@/core/world";

/**
 * LANE W6-perf-fallback — what a phone without WebGL sees instead of the 3D world: the 2D map of the mockup (`mapSVG`: the office and the rooms as an svg, with who is where) built from the same snapshot, or at least the list. Shown by the shell when WebGL is missing or the world fails.
 * STUB from Phase 0 (the list of rooms). Owned path: this file.
 */
export function WorldFallback({ world }: { world: WorldSnapshot }) {
  return (
    <ul aria-label="الأنظمة" className="m-0 flex list-none flex-wrap gap-2 p-0">
      {world.systems.map((s) => (
        <li key={s.key} className="rounded-full border border-border bg-surface-1 px-3 py-1 text-sm font-bold">
          {s.name}
        </li>
      ))}
    </ul>
  );
}
