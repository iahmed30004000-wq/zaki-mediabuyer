/**
 * DEV-ONLY (the parity harness, `/dev/parity/builder`). The mockup's task «جولة الليل للحملات» (data.js `seedTasks[2]`) as the builder page reads a task of the site: a drawing of the site's own pieces (the site's catalog
 * words and slots, src/core/pieces.ts — NOT the mockup's), who carries each piece out, and the data `mapTasks` makes of it. Where the site's pieces are worded differently from the mockup's, the screens differ in those
 * words and the diff says so (docs/lego/shots/PARITY/NOTES.md).
 */
import { draftGraph, pieceStep } from "@/core/job-draft";
import { STARTER_SYSTEMS, type Doer } from "@/core/pieces";
import { renderRule } from "@/core/sentence-rules";
import type { DirEntry } from "@/core/directory";
import type { WfGraph } from "@/core/workflow";
import type { TasksAdapterInput } from "../adapter-tasks";
import { FIXTURE_OFFICE, FIXTURE_WORLD } from "./office";
import { FIXTURE_RULES } from "./rules";
import { PARITY_NOW } from "./time";

const claude: Doer = { key: "claude", kind: "agent" };
const site: Doer = { key: "site", kind: "site" };

/** The seven pieces of t3, in the site's words. */
const STEPS = [
  pieceStep("read", { slots: { sys: "adsmanager", what: "صرف وطلبات آخر 3 أيام" }, doer: claude }),
  pieceStep("calc", { slots: { metric: "costPerOrder" }, doer: site }),
  pieceStep("actif", { slots: { cond: "تكلفة الطلب 3$ أو أقل", sys: "adsmanager", what: "كبّر الميزانية 20%" }, doer: claude }),
  pieceStep("actif", { slots: { cond: "تكلفة الطلب أكتر من 5$", sys: "adsmanager", what: "أوقف المجموعة" }, doer: claude }),
  pieceStep("actif", { slots: { cond: "تكلفة الطلب أكتر من 5$", sys: "adsmanager", what: "أنشئ مجموعة بديلة" }, doer: claude }),
  pieceStep("post", { slots: { sys: "workspace", what: "📊 الإعلانات", mention: "ahmad" }, doer: site }),
  pieceStep("card", { slots: { what: "حرّك الكرت لـ«تمت» وعلّق" }, doer: site }),
];

export const BUILDER_JOB = "t3";
export const BUILDER_NAME = "جولة الليل للحملات";

export const builderGraph = (): WfGraph => draftGraph(STEPS, { executor: "agent", triggerLabel: "كل يوم، 00:35" }) as WfGraph;

/** The input `mapTasks` reads for the one task (what the route's `loadTasksInput(now, key)` hands it). */
export function builderInput(): TasksAdapterInput {
  const desks = FIXTURE_OFFICE.rooms.flatMap((r) => r.desks);
  // the characters the office draws for the team (the same pictures the mockup gives claude, muse and grok): the directory carries them as `avatarUrl`
  const avatar = (key: string) => FIXTURE_WORLD.desks.find((w) => w.key === key)?.avatarUrl ?? null;
  const actors: DirEntry[] = desks.map((d) => ({ key: d.key, name: d.name, kind: d.kind === "agent" ? "agent" : "person", team: d.team, userId: null, hasTelegram: false, active: !d.inactive, avatarUrl: avatar(d.key) }) as DirEntry);
  const graph = builderGraph();
  return {
    jobs: [{ key: BUILDER_JOB, number: 3, name: BUILDER_NAME, domain: "ads", kind: "recurring", schedule: "35 0 * * *", scheduleText: "كل يوم، 00:35", runsAt: null, endsAt: null, enabled: true, graceMin: 30, assigneeKey: "claude", graph }],
    runs: [],
    now: null,
    names: Object.fromEntries(desks.map((d) => [d.key, d.name])),
    actors,
    reach: [],
    systems: STARTER_SYSTEMS.map((s) => ({ key: s.key, name: s.name, icon: s.icon, capabilities: [...s.capabilities] })),
    doerActors: desks.map((d) => ({ key: d.key, kind: d.kind === "agent" ? "agent" : "person", active: !d.inactive, thinks: d.key !== "site" && d.kind === "agent", deskOrder: null })) as NonNullable<TasksAdapterInput["doerActors"]>,
    at: new Date(PARITY_NOW),
  };
}

/** «16 قاعدة بتنطبق على هالمهمة»: the rules that are on and are for every task or for this one. */
export const builderRules = () => FIXTURE_RULES.filter((r) => r.enabled && (r.scope === "all" || r.scope === BUILDER_JOB)).map((r) => ({ id: r.id, text: renderRule(r.kind, r.segs), then: r.then }));

/** What the builder offers (`loadPieceCatalog`, src/server/lego.ts): the starter systems and the team. */
export function builderCatalog() {
  const desks = FIXTURE_OFFICE.rooms.flatMap((r) => r.desks);
  return {
    systems: STARTER_SYSTEMS.map((s) => ({ key: s.key, name: s.name, icon: s.icon, capabilities: [...s.capabilities], active: true })),
    objects: [],
    actors: desks.map((d) => ({ key: d.key, name: d.name, kind: d.kind === "agent" ? ("agent" as const) : ("person" as const), thinks: d.kind === "agent" && d.key !== "site", deskOrder: null })),
    slotValues: [],
    reach: [],
  };
}
