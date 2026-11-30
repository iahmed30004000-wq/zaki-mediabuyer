/**
 * WORLD · Phase 0 — THE SNAPSHOT: the rooms (the owner's active systems), the desks (the office's, each with where it works and whether its door is shut, and how it looks) and the events (`loadWorldEvents`). Owned by Phase 0 only.
 */
import { isDemo } from "@/core/readiness";
import { STARTER_SYSTEMS } from "@/core/pieces";
import type { OfficeView } from "@/core/office";
import { worldSystems, type WorldDeskView, type WorldSnapshot } from "@/core/world";
import { db } from "./db";
import { loadOffice } from "./office";
import { loadWorldEvents } from "./world";
import { migrateWorldFilesOnce } from "./world-upload";

const asBool = (v: unknown): boolean => v === true || v === "true" || v === 1;

export async function loadWorldSnapshot(now = new Date(), office?: OfficeView): Promise<WorldSnapshot> {
  const demo = isDemo(process.env);
  if (!demo) migrateWorldFilesOnce();
  const view = office ?? (await loadOffice(now));
  const [systems, actors, events] = await Promise.all([
    demo ? Promise.resolve(STARTER_SYSTEMS.map((s) => ({ key: s.key, name: s.name, icon: s.icon, logoUrl: null as string | null }))) : db.systemRow.findMany({ where: { active: true }, orderBy: [{ order: "asc" }, { name: "asc" }], select: { key: true, name: true, icon: true, logoUrl: true } }),
    demo ? Promise.resolve([]) : db.actor.findMany({ select: { key: true, preset: true, avatarUrl: true, logoUrl: true, look: true } }),
    demo ? Promise.resolve({ outages: [], fixes: [], packets: [] }) : loadWorldEvents(now),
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
