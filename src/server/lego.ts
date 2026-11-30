/**
 * LEGO · what the piece builder needs from the database (L2): the owner's systems and what is inside them, the team (people and agents), and the words he typed before.
 * Everything is DATA — the repo carries only the generic starter list; in the demo and on an empty table that list stands in. Nothing here carries a customer's data.
 */
import { isDemo } from "@/core/readiness";
import { STARTER_SYSTEMS, pieceContext, typedValues, type PieceContext } from "@/core/pieces";
import type { WfGraph } from "@/core/workflow";
import { db } from "./db";
import { loadDirectory } from "./directory";

export interface SystemOption {
  key: string;
  name: string;
  icon: string;
  capabilities: string[];
  active: boolean;
}
export interface ObjectOption {
  system: string;
  capability: string;
  label: string;
  permission: string;
}
export interface ActorOption {
  key: string;
  name: string;
  kind: "person" | "agent";
  thinks: boolean;
  /** the owner's order of desks (null = by key) */
  deskOrder: number | null;
}
export interface ReachOption {
  actorKey: string;
  system: string;
  state: string;
}
export interface SlotValueOption {
  piece: string;
  slot: string;
  value: string;
}
export interface PieceCatalog {
  systems: SystemOption[];
  objects: ObjectOption[];
  actors: ActorOption[];
  slotValues: SlotValueOption[];
  /** what each agent reported about each system (L6: the red ring, and who the site picks) */
  reach: ReachOption[];
}

/** What the builder offers: the systems in their order, their objects, the active team, and the words typed before (the most used first). */
export async function loadPieceCatalog(): Promise<PieceCatalog> {
  const starter: SystemOption[] = STARTER_SYSTEMS.map((s) => ({ key: s.key, name: s.name, icon: s.icon, capabilities: [...s.capabilities], active: true }));
  const directory = await loadDirectory();
  if (isDemo(process.env)) {
    return { systems: starter, objects: [], actors: directory.map((e) => ({ key: e.key, name: e.name, kind: e.kind, thinks: e.kind === "agent" && e.key !== "site", deskOrder: null })), slotValues: [], reach: [] };
  }
  const [systems, objects, actors, values, reach] = await Promise.all([
    db.systemRow.findMany({ orderBy: [{ order: "asc" }, { name: "asc" }] }),
    db.systemObject.findMany({ where: { active: true }, orderBy: { label: "asc" } }),
    db.actor.findMany({ where: { active: true }, select: { key: true, thinks: true, deskOrder: true } }),
    db.slotValue.findMany({ orderBy: [{ uses: "desc" }, { lastUsedAt: "desc" }], take: 400 }),
    db.actorReach.findMany({ select: { actorKey: true, system: true, state: true } }),
  ]);
  const thinks = new Map(actors.map((a) => [a.key, a.thinks]));
  const order = new Map(actors.map((a) => [a.key, a.deskOrder]));
  return {
    systems: systems.length ? systems.map((s) => ({ key: s.key, name: s.name, icon: s.icon, capabilities: s.capabilities, active: s.active })) : starter,
    objects: objects.map((o) => ({ system: o.system, capability: o.capability, label: o.label, permission: o.permission })),
    actors: directory.map((e) => ({ key: e.key, name: e.name, kind: e.kind, thinks: thinks.get(e.key) ?? (e.kind === "agent" && e.key !== "site"), deskOrder: order.get(e.key) ?? null })),
    slotValues: values.map((v) => ({ piece: v.piece, slot: v.slot, value: v.value })),
    reach: reach,
  };
}

/** The pure context the catalog functions take (`validatePiece`, `renderSentence`): the names of systems and actors, and what each system can do. */
export const contextOf = (c: PieceCatalog): PieceContext => pieceContext(c);

/** The words the owner typed into a drawing are offered again next time. A failure here never fails a save. */
export async function rememberSlotValues(graph: WfGraph): Promise<void> {
  try {
    for (const t of typedValues(graph.nodes)) {
      const there = await db.slotValue.findFirst({ where: { piece: t.piece, slot: t.slot, value: t.value } });
      if (there) await db.slotValue.update({ where: { id: there.id }, data: { uses: { increment: 1 }, lastUsedAt: new Date() } });
      else await db.slotValue.create({ data: { piece: t.piece, slot: t.slot, value: t.value } });
    }
  } catch {
    /* the words are a convenience: a save does not depend on them */
  }
}
