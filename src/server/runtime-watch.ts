import { monitorEventLoopDelay } from "node:perf_hooks";
import { runtimeLine, runtimeProblems, type RuntimeSample } from "@/core/runtime-watch";
import { db } from "./db";

const EVERY_MS = 30_000;
const g = globalThis as unknown as { __mbRuntime?: { last: RuntimeSample | null; started: boolean } };
const state = (g.__mbRuntime ??= { last: null, started: false });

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
  };
  const timer = setInterval(() => void tick().catch(() => undefined), EVERY_MS);
  timer.unref();
}
