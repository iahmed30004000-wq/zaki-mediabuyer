/**
 * WHAT A TASK NEEDS · WHAT A DOER HAS (v7 · step 4-A, D247) — pure, and DATA the site compares (never a sentence it reads).
 *
 * A task says what it needs: the laptop's browser · Muse's browser · the server · nothing (`Workflow.needs`, empty = it never said: nothing is checked, as today). A doer says what it has: a few built-in defaults
 * (the site, n8n and Hermes are the server; Muse has her browser; the routine Claude has tools only) over which the owner writes his own (`agents.has`) — notably which agent is «the laptop's doer»,
 * because the site cannot know it (STATE: his key is not known yet; until it is written nobody has the laptop's browser).
 *
 *   the save check     a to-the-minute schedule (a task that must start on time) for a doer who cannot reach the tool is refused, and the three ways out are named: site code · a daytime window · another doer
 *   the laptop wait    a task that needs the laptop's browser is never sent to the routine: its slot reads «مستنية اللابتوب» (not «فشلت») until the laptop's doer pulls it
 *   the none warning   a task whose registered doer starts none of its steps (the case of task 77)
 */
import { assigneeOfExecutor } from "./assignee";

export const NEEDS = ["laptop_browser", "muse_browser", "server", "nothing"] as const;
export type Need = (typeof NEEDS)[number];
export const isNeed = (v: unknown): v is Need => typeof v === "string" && (NEEDS as readonly string[]).includes(v);

export const NEED_WORD: Record<Need, string> = { laptop_browser: "متصفح اللابتوب", muse_browser: "متصفح ميوز", server: "الموقع نفسه", nothing: "ولا شي" };

/** What each doer has: an Actor.key → the needs it can meet. */
export type HasMap = Record<string, Need[]>;

/** What the site knows about its own doers without being told. The routine Claude has tools only (no browser): the laptop's doer is the owner's to name. */
export const DEFAULT_HAS: HasMap = { site: ["server"], n8n: ["server"], hermes: ["server"], muse: ["muse_browser"], claude: [] };

/** The saved setting (`agents.has`): an agent key → the needs the owner says it has. A bad row is dropped. */
export function hasSettingOf(raw: unknown): HasMap {
  const out: HasMap = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (k === "__proto__" || !Array.isArray(v)) continue;
    out[k] = [...new Set(v.filter(isNeed))].filter((n) => n !== "nothing");
  }
  return out;
}

/** The owner's row for a doer replaces the built-in one; a doer neither has has nothing. */
export const doerHas = (doer: string | null | undefined, saved: HasMap): readonly Need[] => (doer ? (Object.hasOwn(saved, doer) ? saved[doer]! : Object.hasOwn(DEFAULT_HAS, doer) ? DEFAULT_HAS[doer]! : []) : []);

/** Can this doer meet this need? A task that never said what it needs, or needs nothing, is met by anyone. */
export const reaches = (need: Need | null | undefined, doer: string | null | undefined, saved: HasMap): boolean => !need || need === "nothing" || doerHas(doer, saved).includes(need);

/** The doers (of the keys given) that have this need — «the laptop's doer» is whoever has `laptop_browser`. */
export const doersWith = (need: Need, keys: readonly string[], saved: HasMap): string[] => keys.filter((k) => doerHas(k, saved).includes(need));

// ───────────────────────────── the save check ─────────────────────────────

export type Way = "site" | "window" | "doer";
export const WAY_WORD: Record<Way, string> = {
  site: "الموقع بينفّذها لحاله",
  window: "تصير نافذة نهار (بتستنى منفّذها طول اليوم، مش عالدقيقة)",
  doer: "منفّذ تاني بيوصل لأداتها",
};

export interface ScheduleFacts {
  needs: Need | null;
  assigneeKey: string | null;
  /** true: it bends (waits for its doer the same day, a daytime window) · false: it must start on time */
  flexible: boolean;
  /** it has a time the site holds it to (a schedule, or a one-off at a time) */
  timed: boolean;
}

export type ScheduleVerdict = { ok: true } | { ok: false; need: Need; doer: string | null; ways: Way[]; others: string[]; message: string };

/**
 * May this task be saved with a to-the-minute schedule? Only if its doer can reach what it needs. `others` = the doers that could (offered as the third way). A task that bends (a daytime window) or has
 * no time is saved: it waits for its doer, it is not late. The message names the three ways out.
 */
export function scheduleVerdict(f: ScheduleFacts, saved: HasMap, doerKeys: readonly string[]): ScheduleVerdict {
  if (!f.needs || f.needs === "nothing" || !f.timed || f.flexible) return { ok: true };
  if (reaches(f.needs, f.assigneeKey, saved)) return { ok: true };
  const others = doersWith(f.needs, doerKeys, saved).filter((k) => k !== f.assigneeKey);
  const ways: Way[] = ["site", "window", "doer"];
  return {
    ok: false,
    need: f.needs,
    doer: f.assigneeKey,
    ways,
    others,
    message: `المهمة بدها ${NEED_WORD[f.needs]} والمنفّذ اللي عليها ما بيوصل إلو، فما بنثبّت إلها موعد عالدقيقة. اختار واحد: ${ways.map((w, i) => `${i + 1}) ${WAY_WORD[w]}`).join(" · ")}.`,
  };
}

// ───────────────────────────── the laptop wait ─────────────────────────────

/** A task that needs the laptop's browser while its own doer is not the laptop's: the routine is never woken for it, and its slots wait «مستنية اللابتوب» until the laptop's doer pulls them. */
export const waitsForLaptop = (f: { needs: Need | null; assigneeKey: string | null }, saved: HasMap): boolean => f.needs === "laptop_browser" && !reaches("laptop_browser", f.assigneeKey, saved);

// ───────────────────────────── the doer starts none of its steps ─────────────────────────────

export interface StepLike {
  id: string;
  type?: string;
  disabled?: boolean;
  executor?: string;
  assignee?: string | null;
}

/**
 * The steps of a task that its registered doer would start, out of those that exist. `executor` of a step names who does it (`agent` + `assignee`, or an old executor that maps to a doer); a step that names nobody
 * is the task's own doer's. A task with steps where none is its doer's is a warning: the doer on the task starts nothing (task 77).
 */
export function doerStartsNone(job: { assigneeKey: string | null; nodes: readonly StepLike[] }): { none: boolean; steps: number } {
  const steps = job.nodes.filter((n) => n.type !== "trigger" && !n.disabled);
  if (!job.assigneeKey || !steps.length) return { none: false, steps: steps.length };
  // the Claude agents are one family (claude, claude_desktop…); a step that names nobody is the task's own doer's
  const family = (k: string | null): string | null => (k && k.startsWith("claude") ? "claude" : k);
  const doerOf = (n: StepLike): string | null => (n.executor === "agent" ? (n.assignee ?? job.assigneeKey) : n.executor ? (assigneeOfExecutor(n.executor) ?? job.assigneeKey) : job.assigneeKey);
  return { none: steps.every((n) => family(doerOf(n)) !== family(job.assigneeKey)), steps: steps.length };
}
