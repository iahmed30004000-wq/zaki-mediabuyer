import { monitorEventLoopDelay } from "node:perf_hooks";
import { calmState, runtimeLine, runtimeProblems, watchSustained, type RuntimeSample } from "@/core/runtime-watch";
import { db } from "./db";

const EVERY_MS = 30_000;
const g = globalThis as unknown as { __mbRuntime?: { last: RuntimeSample | null; started: boolean; sustained: ReturnType<typeof calmState> } };
const state = (g.__mbRuntime ??= { last: null, started: false, sustained: calmState() });
state.sustained ??= calmState();

/** The last sample taken (the owner's /api/health shows it); null before the first one. */
export const lastRuntimeSample = (): RuntimeSample | null => state.last;

/** Starts the watch once per process: every 30 s it measures the loop, the memory and the database, and says a line in the log only when something is off. It never throws and never keeps the process alive. */
export function startRuntimeWatch(): void {
  if (state.started) return;
  state.started = true;
  const loop = monitorEventLoopDelay({ resolution: 20 });
  loop.enable();
  const tick = async () => {
    const t0 = Date.now();
    let dbPingMs: number | null = null;
    try {
      await db.$queryRaw`SELECT 1`;
      dbPingMs = Date.now() - t0;
    } catch {
      dbPingMs = null;
    }
    const mem = process.memoryUsage();
    const sample: RuntimeSample = { at: new Date().toISOString(), loopP99Ms: loop.percentile(99) / 1e6, loopMaxMs: loop.max / 1e6, rssMb: Math.round(mem.rss / 1048576), heapMb: Math.round(mem.heapUsed / 1048576), dbPingMs };
    loop.reset();
    state.last = sample;
    if (runtimeProblems(sample).length) console.warn(runtimeLine(sample));
    // D201: ten minutes of strain in a row → ONE alert for the owner (not again until the site has been calm, nor within six hours of the last one, a restart included)
    const watched = watchSustained(state.sustained, sample);
    state.sustained = watched.state;
    if (watched.tell) await tellOwner(watched.tell).catch(() => undefined);
  };
  const timer = setInterval(() => void tick().catch(() => undefined), EVERY_MS);
  timer.unref();
}

const ALERT_KIND = "runtime.busy";
const SIX_HOURS = 6 * 3_600_000;

/** The alert row the worker's dispatcher sends to the owner. Not twice within six hours (a restart forgets the memory above, the row does not). */
async function tellOwner(text: string): Promise<void> {
  const recent = await db.alert.findFirst({ where: { kind: ALERT_KIND, createdAt: { gt: new Date(Date.now() - SIX_HOURS) } }, select: { id: true } });
  if (!recent) await db.alert.create({ data: { kind: ALERT_KIND, tone: "warn", text, href: "/settings" } });
}
