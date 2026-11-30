/**
 * THE APPROVED TASK MAP AGAINST THE SITE'S (audit A10, D123) — pure. The owner approves a map of tasks; this says, before anything is touched, which of the
 * site's tasks would be deleted, which would be made, which stay as they are and which only get their Workspace card. Run twice with the same map it finds
 * nothing to delete: a task that already matches is left alone. The map itself is never in the code (it names people): it is pasted on the site.
 */
import { z } from "zod";
import { isValidCron } from "./cron";
import { JOB_DOMAINS } from "./jobs";

const key = z.string().regex(/^[a-z0-9-]{2,60}$/, "مفتاح المهمة: حروف صغيرة وأرقام وشرطات");

export const MapTask = z
  .object({
    key,
    name: z.string().trim().min(2).max(120),
    owner: z.enum(["claude", "muse"]),
    domain: z.enum(JOB_DOMAINS),
    schedule: z.string().trim().min(5).max(200),
    scheduleText: z.string().trim().min(2).max(80),
    description: z.string().trim().max(500).optional(),
    /** the id of its Workspace card; absent: a card is made for it */
    card: z.string().trim().regex(/^[A-Za-z0-9_-]{6,60}$/, "رقم الكرت حروف وأرقام").optional(),
    /** a task that runs many times a day: a missed slot does not ring */
    quiet: z.boolean().optional(),
  })
  .strict();
export type MapTaskT = z.infer<typeof MapTask>;

export const TaskMap = z
  .object({
    /** tasks that stay exactly as they are on the site (only their card is linked) */
    keep: z.array(key).max(50).default([]),
    tasks: z.array(MapTask).min(1).max(80),
  })
  .strict();
export type TaskMapT = z.infer<typeof TaskMap>;

export interface SiteJob {
  key: string;
  name: string;
  number: number | null;
  schedule: string | null;
  assigneeKey: string | null;
  wsCardId: string | null;
}

export interface MapPlan {
  remove: SiteJob[];
  create: MapTaskT[];
  /** listed and kept by key: untouched but for the card */
  kept: SiteJob[];
  /** already exactly as the map says */
  same: string[];
  /** tasks (new or kept) that have no card yet and will get a new one */
  newCards: string[];
  errors: string[];
}

const matches = (s: SiteJob, t: MapTaskT) => s.name === t.name && s.schedule === t.schedule && s.assigneeKey === t.owner;

export function planMap(site: readonly SiteJob[], map: TaskMapT): MapPlan {
  const errors: string[] = [];
  const dup = (values: string[]) => [...new Set(values.filter((v, i) => values.indexOf(v) !== i))];
  for (const k of dup(map.tasks.map((t) => t.key))) errors.push(`مفتاح مكرر: ${k}`);
  for (const n of dup(map.tasks.map((t) => t.name))) errors.push(`اسم مكرر: ${n}`);
  for (const c of dup(map.tasks.flatMap((t) => (t.card ? [t.card] : [])))) errors.push(`نفس الكرت لمهمتين: ${c}`);
  for (const t of map.tasks) if (!isValidCron(t.schedule)) errors.push(`«${t.name}»: الموعد مش مفهوم`);
  const bySite = new Map(site.map((s) => [s.key, s]));
  const keep = new Set(map.keep);
  for (const k of keep) {
    if (!bySite.has(k)) errors.push(`المهمة «${k}» مطلوب تبقى وهي مش موجودة بالموقع`);
    if (!map.tasks.some((t) => t.key === k)) errors.push(`المهمة «${k}» مطلوب تبقى بس مش بالخريطة`);
  }

  const same = map.tasks.filter((t) => !keep.has(t.key) && bySite.has(t.key) && matches(bySite.get(t.key)!, t)).map((t) => t.key);
  const stays = new Set([...keep, ...same]);
  const remove = site.filter((s) => !stays.has(s.key));
  const create = map.tasks.filter((t) => !stays.has(t.key));
  const kept = site.filter((s) => keep.has(s.key));
  const newCards = map.tasks.filter((t) => !t.card && !bySite.get(t.key)?.wsCardId).map((t) => t.key);
  return { remove, create, kept, same, newCards, errors };
}
