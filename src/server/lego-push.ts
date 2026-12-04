/**
 * LEGO · L4 — WHAT THE PLANNER LOADS (docs/lego/SPEC.md; the shapes are src/core/lego-push.ts). Six doors: systems (and what is inside them), the directory (actors, presets, who reaches what), sentence rules,
 * goals, counters, and `report_reach` (an agent says what it can and cannot reach). Each one: validates; refuses a customer's data anywhere in the push (the whole push, never cleaned); with `dry_run` says
 * what would happen and writes nothing; and is idempotent by key (the same push twice answers «unchanged»). Nothing here is the owner's data in code: it arrives through these doors and lives in the database.
 */
import { ammanKey } from "@/core/dates";
import {
  isCountable,
  refusalForData,
  ruleSegsRefusal,
  type PushCountersInputT,
  type PushDirectoryInputT,
  type PushGoalsInputT,
  type PushSentenceRulesInputT,
  type PushSystemsInputT,
  type ReportReachInputT,
} from "@/core/lego-push";
import { ACTOR_PRESETS } from "@/core/pieces";
import { findConflicts } from "@/core/sentence-rules";
import { audit, type Actor } from "./audit";
import { db } from "./db";
import { counterClashFor } from "./goals";

export class LegoRefused extends Error {}

export type Action = "created" | "updated" | "unchanged";
export interface Item {
  key: string;
  ok: boolean;
  action?: Action;
  error?: string;
  /** a note about the parts of the item (the objects of a system) */
  detail?: Record<string, unknown>;
}
export interface Report {
  dry_run: boolean;
  items: Item[];
  /** how many of each action (what WOULD happen, on a dry run) */
  summary: Record<Action | "refused", number>;
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const sameSet = (a: readonly string[], b: readonly string[]) => same([...a].sort(), [...b].sort());

function report(items: Item[], dryRun: boolean): Report {
  const summary: Report["summary"] = { created: 0, updated: 0, unchanged: 0, refused: 0 };
  for (const i of items) {
    if (!i.ok) summary.refused++;
    else if (i.action) summary[i.action]++;
  }
  return { dry_run: dryRun, items, summary };
}

/** The whole push is refused when a customer's data is anywhere in it. */
function clean(input: unknown): void {
  const refusal = refusalForData(input);
  if (refusal) throw new LegoRefused(refusal);
}

async function logged(actor: Actor, what: string, r: Report): Promise<Report> {
  if (!r.dry_run && (r.summary.created || r.summary.updated)) await audit(actor, `lego.${what}`, { type: "lego", id: what }, { after: r.summary });
  return r;
}

// ───────────────────────────── systems ─────────────────────────────

export async function pushSystems(input: PushSystemsInputT, actor: Actor): Promise<Report> {
  clean(input);
  const dryRun = !!input.dry_run;
  const items: Item[] = [];
  for (const s of input.systems) {
    const before = await db.systemRow.findUnique({ where: { key: s.key } });
    const want = { name: s.name, icon: s.icon ?? before?.icon ?? "Plug", capabilities: s.capabilities, active: s.active ?? before?.active ?? true, order: s.order ?? before?.order ?? 0 };
    const moved = !before || before.name !== want.name || before.icon !== want.icon || !sameSet(before.capabilities, want.capabilities) || before.active !== want.active || before.order !== want.order;
    const action: Action = !before ? "created" : moved ? "updated" : "unchanged";
    if (moved && !dryRun) {
      if (before) await db.systemRow.update({ where: { key: s.key }, data: want });
      else await db.systemRow.create({ data: { key: s.key, ...want } });
    }
    // the objects: each one is for a capability the system has
    const objects = { created: 0, updated: 0, unchanged: 0, switched_off: 0, refused: [] as string[] };
    const named = new Set<string>();
    for (const o of s.objects ?? []) {
      if (!want.capabilities.includes(o.capability)) {
        objects.refused.push(`«${o.label}»: النظام ما بيعمل «${o.capability}»`);
        continue;
      }
      named.add(`${o.capability}|${o.label}`);
      const there = await db.systemObject.findFirst({ where: { system: s.key, capability: o.capability, label: o.label } });
      const w = { permission: o.permission ?? there?.permission ?? "green", active: o.active ?? there?.active ?? true, ref: o.ref ?? there?.ref ?? null };
      if (!there) {
        objects.created++;
        if (!dryRun) await db.systemObject.create({ data: { system: s.key, capability: o.capability, label: o.label, ...w } });
      } else if (there.permission !== w.permission || there.active !== w.active || (there.ref ?? null) !== w.ref) {
        objects.updated++;
        if (!dryRun) await db.systemObject.update({ where: { id: there.id }, data: w });
      } else objects.unchanged++;
    }
    if (input.replace_objects) {
      for (const o of await db.systemObject.findMany({ where: { system: s.key, active: true } })) {
        if (named.has(`${o.capability}|${o.label}`)) continue;
        objects.switched_off++;
        if (!dryRun) await db.systemObject.update({ where: { id: o.id }, data: { active: false } });
      }
    }
    const changedObjects = objects.created + objects.updated + objects.switched_off > 0;
    items.push({ key: s.key, ok: true, action: action === "unchanged" && changedObjects ? "updated" : action, detail: { objects } });
  }
  return logged(actor, "push_systems", report(items, dryRun));
}

// ───────────────────────────── the directory ─────────────────────────────

export async function pushDirectory(input: PushDirectoryInputT, actor: Actor, opts: { by?: string } = {}): Promise<Report> {
  clean(input);
  const dryRun = !!input.dry_run;
  const items: Item[] = [];
  const pushedActors = new Set<string>();
  for (const a of input.actors ?? []) {
    const before = await db.actor.findUnique({ where: { key: a.key } });
    if (before && before.kind !== a.kind) {
      items.push({ key: a.key, ok: false, error: `«${a.key}» موجود كـ ${before.kind === "agent" ? "وكيل" : "شخص"} — النوع ما بيتغيّر` });
      continue;
    }
    const preset = ACTOR_PRESETS.find((p) => p.key === a.preset);
    const want = {
      name: a.name,
      kind: a.kind,
      team: a.team === undefined ? (before?.team ?? null) : a.team,
      preset: a.preset === undefined ? (before?.preset ?? null) : a.preset,
      thinks: a.thinks ?? (a.preset ? (preset?.thinks ?? false) : (before?.thinks ?? false)),
      active: a.active ?? before?.active ?? true,
      look: a.look === undefined ? (before?.look ?? null) : a.look,
    };
    pushedActors.add(a.key);
    const moved = !before || before.name !== want.name || (before.team ?? null) !== want.team || (before.preset ?? null) !== want.preset || before.thinks !== want.thinks || before.active !== want.active || !same(before.look ?? null, want.look);
    if (moved && !dryRun) {
      if (before) await db.actor.update({ where: { key: a.key }, data: { name: want.name, team: want.team, preset: want.preset, thinks: want.thinks, active: want.active, look: want.look ?? undefined } });
      else await db.actor.create({ data: { key: a.key, name: want.name, kind: want.kind, team: want.team, preset: want.preset, thinks: want.thinks, active: want.active, look: want.look ?? undefined } });
    }
    items.push({ key: a.key, ok: true, action: !before ? "created" : moved ? "updated" : "unchanged" });
  }
  for (const r of input.reach ?? []) {
    const id = `reach:${r.actor}:${r.system}`;
    const actorThere = pushedActors.has(r.actor) || !!(await db.actor.findUnique({ where: { key: r.actor } }));
    if (!actorThere) {
      items.push({ key: id, ok: false, error: `«${r.actor}» مش بالدليل` });
      continue;
    }
    if (!(await db.systemRow.findUnique({ where: { key: r.system } }))) {
      items.push({ key: id, ok: false, error: `النظام «${r.system}» مش موجود — ابعته بـ push_systems` });
      continue;
    }
    items.push({ key: id, ...(await upsertReach(r, opts.by ?? "planner", dryRun)) });
  }
  return logged(actor, "push_directory", report(items, dryRun));
}

async function upsertReach(r: { actor: string; system: string; state: string; way?: string; note?: string }, by: string, dryRun: boolean): Promise<{ ok: true; action: Action }> {
  const before = await db.actorReach.findFirst({ where: { actorKey: r.actor, system: r.system } });
  const want = { state: r.state, way: r.way ?? before?.way ?? null, note: r.note ?? before?.note ?? null };
  const moved = !before || before.state !== want.state || (before.way ?? null) !== want.way || (before.note ?? null) !== want.note;
  if (!dryRun) {
    // «checked» moves even when nothing else did: the table is true as of now
    if (before) await db.actorReach.update({ where: { id: before.id }, data: { ...want, checkedAt: new Date(), updatedBy: by } });
    else await db.actorReach.create({ data: { actorKey: r.actor, system: r.system, ...want, checkedAt: new Date(), updatedBy: by } });
  }
  return { ok: true, action: !before ? "created" : moved ? "updated" : "unchanged" };
}

/** An agent says what it can and cannot reach (its own row, never another's): `report_reach`. */
export async function reportReach(input: ReportReachInputT, actor: Actor, actorKey: string | null | undefined): Promise<Report> {
  clean(input);
  if (!actorKey) throw new LegoRefused("التوكن مش مربوط بوكيل من الدليل — ما بعرف مين بيحكي. اربطه من الإعدادات ← الفريق.");
  const dryRun = !!input.dry_run;
  const items: Item[] = [];
  for (const r of input.reach) {
    if (!(await db.systemRow.findUnique({ where: { key: r.system } }))) {
      items.push({ key: r.system, ok: false, error: `النظام «${r.system}» مش موجود عند الموقع` });
      continue;
    }
    items.push({ key: r.system, ...(await upsertReach({ ...r, actor: actorKey }, actorKey, dryRun)) });
  }
  return logged(actor, "report_reach", report(items, dryRun));
}

// ───────────────────────────── sentence rules ─────────────────────────────

export async function pushSentenceRules(input: PushSentenceRulesInputT, actor: Actor): Promise<Report> {
  clean(input);
  const dryRun = !!input.dry_run;
  const items: Item[] = [];
  for (const r of input.rules) {
    const bad = ruleSegsRefusal(r.kind, r.segs);
    if (bad) {
      items.push({ key: r.key, ok: false, error: bad });
      continue;
    }
    const before = await db.sentenceRule.findUnique({ where: { key: r.key } });
    // a rule that contradicts (or repeats) one that is on is refused, and the one it contradicts is named
    const enabledNow = r.enabled ?? before?.enabled ?? true;
    if (enabledNow) {
      const others = (await db.sentenceRule.findMany({ where: { enabled: true } })).filter((o) => o.key !== r.key);
      const clash = findConflicts({ key: r.key, kind: r.kind, segs: r.segs, scope: r.scope ?? before?.scope ?? "all", enabled: true }, others.map((o) => ({ id: o.id, key: o.key, kind: o.kind, segs: (o.segs as { slot: string; value: string }[]) ?? [], scope: o.scope, enabled: o.enabled })));
      if (clash.length) {
        items.push({ key: r.key, ok: false, error: clash[0]!.reason });
        continue;
      }
    }
    const want = { kind: r.kind, segs: r.segs, then: r.then === undefined ? (before?.then ?? null) : r.then, scope: r.scope ?? before?.scope ?? "all", enabled: r.enabled ?? before?.enabled ?? true, order: r.order ?? before?.order ?? 0 };
    const moved = !before || before.kind !== want.kind || !same(before.segs, want.segs) || (before.then ?? null) !== want.then || before.scope !== want.scope || before.enabled !== want.enabled || before.order !== want.order;
    if (moved && !dryRun) {
      if (before) await db.sentenceRule.update({ where: { key: r.key }, data: want });
      else await db.sentenceRule.create({ data: { key: r.key, ...want, source: "mcp" } });
    }
    items.push({ key: r.key, ok: true, action: !before ? "created" : moved ? "updated" : "unchanged" });
  }
  return logged(actor, "push_sentence_rules", report(items, dryRun));
}

// ───────────────────────────── goals and counters ─────────────────────────────

export async function pushGoals(input: PushGoalsInputT, actor: Actor): Promise<Report> {
  clean(input);
  const dryRun = !!input.dry_run;
  const items: Item[] = [];
  for (const g of input.goals) {
    if (!isCountable(g.counts)) {
      items.push({ key: g.key, ok: false, error: `«${g.counts}» مش رقم من أرقام الموقع ولا مفتاح عدّاد صحيح` });
      continue;
    }
    const ifBehind = g.if_behind ?? "notify";
    if (ifBehind === "task") {
      const task = g.if_behind_task ? await db.workflow.findUnique({ where: { key: g.if_behind_task } }) : null;
      if (!task) {
        items.push({ key: g.key, ok: false, error: "«وإذا تأخرنا: شغّل مهمة» لازم معها if_behind_task بمفتاح مهمة موجودة" });
        continue;
      }
    }
    const before = await db.goal.findUnique({ where: { key: g.key } });
    // T11 · D181: a counter is one number for one country — another country's (or «عام») goal already counting this key refuses this one, with the sentence
    const clash = await counterClashFor({ counts: g.counts, scope: g.scope ?? before?.scope ?? "all" }, g.key);
    if (clash) {
      items.push({ key: g.key, ok: false, error: clash });
      continue;
    }
    const want = {
      name: g.name,
      counts: g.counts,
      unit: g.unit ?? before?.unit ?? null,
      target: g.target,
      period: g.period,
      scope: g.scope ?? before?.scope ?? "all",
      ifBehind,
      ifBehindTask: ifBehind === "task" ? (g.if_behind_task ?? null) : null,
      enabled: g.enabled ?? before?.enabled ?? true,
      order: g.order ?? before?.order ?? 0,
    };
    const moved = !before || before.name !== want.name || before.counts !== want.counts || (before.unit ?? null) !== want.unit || Number(before.target) !== want.target || before.period !== want.period || before.scope !== want.scope || before.ifBehind !== want.ifBehind || (before.ifBehindTask ?? null) !== want.ifBehindTask || before.enabled !== want.enabled || before.order !== want.order;
    if (moved && !dryRun) {
      if (before) await db.goal.update({ where: { key: g.key }, data: { ...want, archivedAt: null } });
      else await db.goal.create({ data: { key: g.key, ...want, source: "mcp" } });
    }
    items.push({ key: g.key, ok: true, action: !before ? "created" : moved ? "updated" : "unchanged" });
  }
  return logged(actor, "push_goals", report(items, dryRun));
}

export async function pushCounters(input: PushCountersInputT, actor: Actor, opts: { source?: string; now?: Date } = {}): Promise<Report> {
  clean(input);
  const dryRun = !!input.dry_run;
  const today = ammanKey(opts.now ?? new Date());
  const items: Item[] = [];
  for (const c of input.counters) {
    const id = `${c.key}@${c.day}`;
    const at = new Date(`${c.day}T00:00:00Z`);
    if (Number.isNaN(at.getTime()) || at.toISOString().slice(0, 10) !== c.day) {
      items.push({ key: id, ok: false, error: "التاريخ مش صحيح" });
      continue;
    }
    // the day is the day of Amman: a day that has not come yet is not a number we have
    if (c.day > today) {
      items.push({ key: id, ok: false, error: "هاد اليوم لسا ما إجا" });
      continue;
    }
    const before = await db.counterDay.findFirst({ where: { key: c.key, day: at } });
    const want = { value: c.value, source: c.source ?? opts.source ?? "manual" };
    const moved = !before || Number(before.value) !== want.value || before.source !== want.source;
    if (moved && !dryRun) {
      if (before) await db.counterDay.update({ where: { id: before.id }, data: want });
      else await db.counterDay.create({ data: { key: c.key, day: at, ...want } });
    }
    items.push({ key: id, ok: true, action: !before ? "created" : moved ? "updated" : "unchanged" });
  }
  return logged(actor, "push_counters", report(items, dryRun));
}

/** The answer a tool gives: one line in words and the items. */
export function reportText(what: string, r: Report): string {
  const s = r.summary;
  const parts = [s.created ? `${s.created} جديد` : "", s.updated ? `${s.updated} اتحدّث` : "", s.unchanged ? `${s.unchanged} ما تغيّر` : "", s.refused ? `${s.refused} انرفض` : ""].filter(Boolean);
  const bad = r.items.filter((i) => !i.ok).slice(0, 5).map((i) => `${i.key}: ${i.error}`);
  return `${what}${r.dry_run ? " (تجربة — ما انكتب شي)" : ""}: ${parts.join(" · ") || "ما في شي"}${bad.length ? ` — ${bad.join(" | ")}` : ""}`;
}
