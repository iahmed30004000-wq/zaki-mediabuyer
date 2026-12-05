/**
 * WORLD · Phase 0 — THE SNAPSHOT: the rooms (the owner's active systems), the desks (the office's, each with where it works and whether its door is shut, and how it looks) and the events (`loadWorldEvents`). Owned by Phase 0 only.
 */
import { isDemo } from "@/core/readiness";
import { STARTER_SYSTEMS } from "@/core/pieces";
import type { OfficeView } from "@/core/office";
import { worldSystems, type WorldDeskView, type WorldSnapshot } from "@/core/world";
import { db } from "./db";
import { loadOffice, type OfficeRows } from "./office";
import { loadWorldEvents, type SystemCutRow } from "./world";
import { migrateWorldFilesOnce } from "./world-upload";

const asBool = (v: unknown): boolean => v === true || v === "true" || v === 1;

/** The active systems, in the order the world lists them (the owner's order, then the name), from the office's own rows (D211: the same table was read again just for this). */
export const activeSystems = (rows: OfficeRows) =>
  rows.systems
    .filter((s) => s.active)
    .sort((a, b) => a.order - b.order || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .map((s) => ({ key: s.key, name: s.name, icon: s.icon, logoUrl: s.logoUrl }));

/** What the database's join gave: each active system once per actor that is cut off from it (or once with nobody). */
export const cutRows = (rows: OfficeRows): SystemCutRow[] =>
  rows.systems
    .filter((s) => s.active)
    .flatMap((s): SystemCutRow[] => {
      const cuts = rows.reach.filter((r) => r.system === s.key && r.state === "cut");
      return cuts.length ? cuts.map((r) => ({ key: s.key, name: s.name, actorKey: r.actorKey, actorName: rows.actors.find((a) => a.key === r.actorKey)?.name ?? null })) : [{ key: s.key, name: s.name, actorKey: null, actorName: null }];
    });

/** `rows`: the tables the office was built from — when the caller has them, the systems, the desks' looks and the cut links are not read again. */
export async function loadWorldSnapshot(now = new Date(), office?: OfficeView, rows?: OfficeRows | null): Promise<WorldSnapshot> {
  const demo = isDemo(process.env);
  if (!demo) migrateWorldFilesOnce();
  const view = office ?? (await loadOffice(now));
  const [systems, actors, events] = await Promise.all([
    demo ? Promise.resolve(STARTER_SYSTEMS.map((s) => ({ key: s.key, name: s.name, icon: s.icon, logoUrl: null as string | null }))) : rows ? Promise.resolve(activeSystems(rows)) : db.systemRow.findMany({ where: { active: true }, orderBy: [{ order: "asc" }, { name: "asc" }], select: { key: true, name: true, icon: true, logoUrl: true } }),
    demo ? Promise.resolve([]) : rows ? Promise.resolve(rows.actors) : db.actor.findMany({ select: { key: true, preset: true, avatarUrl: true, logoUrl: true, look: true } }),
    demo ? Promise.resolve({ outages: [], fixes: [], packets: [] }) : loadWorldEvents(now, rows ? cutRows(rows) : undefined),
  ]);
  const by = new Map(actors.map((a) => [a.key, a]));
  const desks: WorldDeskView[] = view.rooms.flatMap((r) =>
    r.desks.map((d) => {
      const a = by.get(d.key);
      const look = (a?.look ?? {}) as Record<string, unknown>;
      return {
        key: d.key,
        name: d.name,
        kind: d.kind,
        tone: d.tone,
        preset: a?.preset ?? null,
        avatarUrl: a?.avatarUrl ?? null,
        logoUrl: a?.logoUrl ?? null,
        fem: asBool(look.fem),
        off: d.inactive || d.state === "off",
        at: d.work?.system ?? null,
        blocked: !!d.work?.blocked,
        line: d.line,
        icon: d.work?.icon ?? null,
      };
    }),
  );
  return { at: now.toISOString(), systems: worldSystems(systems), desks, events };
}
