import type { WorldSystemView } from "@/core/world";

/** The world without WebGL: the rooms as a list of names (the desks below say who is where). */
export function WorldFlat({ systems }: { systems: readonly WorldSystemView[] }) {
  return (
    <ul aria-label="الأنظمة" className="m-0 flex list-none flex-wrap gap-2 p-0">
      {systems.map((s) => (
        <li key={s.key} className="rounded-full border border-border bg-surface-1 px-3 py-1 text-sm font-bold" style={{ borderColor: s.color }}>
          {s.name}
        </li>
      ))}
    </ul>
  );
}
