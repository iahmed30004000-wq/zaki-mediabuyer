/**
 * WORLD · PARITY P1 — THE PURE HALF OF «THE OFFICE NEVER HANGS» (no three.js, no DOM: tested without WebGL). Three small things:
 *  · `loadAll`     — runs every task AT ONCE (never in series) under one overall timeout; what finished is kept, what failed or is late is reported per task, never the whole.
 *  · `modelNeeds`  — which model files the desks of a snapshot need (one entry per distinct file), so the page can start fetching them before the world is even built.
 *  · `roomsKey`    — what the world is rebuilt on: the SET of system keys only (a new name, logo or icon repaints the sign in place).
 */
import type { WorldDeskView } from "@/core/world";
import { modelUrl, pickModel } from "./characters/gltf/look";

/** The most the world waits for its models and pictures before it carries on with what it has (ms). */
export const LOAD_TIMEOUT_MS = 15_000;

/** How long the page waits for a world that the first HTML started (T3a) before it builds its own (ms): the world's own guard is `LOAD_TIMEOUT_MS`, plus the time to fetch the engine. */
export const LOAD_LATE_MS = 20_000;

/** The longest a world that the first HTML started stays at its first frame waiting for the page to wake up (ms); a touch on the map ends it at once. After it the world runs by itself. */
export const HOLD_MAX_MS = 12_000;

export type Settled<T> = { ok: true; value: T } | { ok: false; reason: "failed" | "timeout"; error?: unknown };

/**
 * Starts every task now and waits for all of them, but never longer than `timeoutMs` overall. The answer has one entry per task, in the same order:
 * its value, or why it has none (`failed`: it threw or was rejected; `timeout`: it had not finished in time). A task that finishes after the timeout is not waited for.
 * `onSettle` is told the moment each one finishes (so a caller can use it at once, one by one, instead of waiting for the slowest).
 */
export function loadAll<T>(tasks: ReadonlyArray<() => Promise<T>>, timeoutMs: number, onSettle?: (i: number, r: Settled<T>) => void): Promise<Settled<T>[]> {
  const out: Settled<T>[] = tasks.map(() => ({ ok: false, reason: "timeout" }));
  if (tasks.length === 0) return Promise.resolve(out);
  return new Promise((resolve) => {
    let left = tasks.length;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(out);
    };
    const timer = setTimeout(finish, Math.max(0, timeoutMs));
    tasks.forEach((task, i) => {
      let p: Promise<T>;
      try {
        p = Promise.resolve(task());
      } catch (error) {
        p = Promise.reject(error);
      }
      p.then(
        (value) => {
          if (done) return;
          out[i] = { ok: true, value };
          onSettle?.(i, out[i]!);
        },
        (error: unknown) => {
          if (done) return;
          out[i] = { ok: false, reason: "failed", error };
          onSettle?.(i, out[i]!);
        },
      ).finally(() => {
        if (--left === 0) finish();
      });
    });
  });
}

/** The model files the desks need: one entry per distinct file (name and address). A desk with a picture of its own is a billboard and needs none. */
export function modelNeeds(desks: ReadonlyArray<Pick<WorldDeskView, "key" | "kind" | "fem" | "avatarUrl">>, models: Readonly<Record<string, string>> = {}): { name: string; url: string }[] {
  const seen = new Map<string, string>();
  for (const d of desks) {
    if (d.avatarUrl) continue;
    const name = pickModel(d);
    if (!seen.has(name)) seen.set(name, modelUrl(models, name));
  }
  return [...seen].map(([name, url]) => ({ name, url }));
}

/**
 * THE ORDER THE PEOPLE ARRIVE IN (T2b). After the first 3D frame the real characters come one or two at a time, not all at once: the owner's desk first (his is the first face a visitor looks for), then the ones working in a system right now (their bubbles are the news),
 * then the rest, the nearest to the camera first (`dist`: how far the stand-in is from the middle of the default view). A desk that is switched off comes last. A tie goes by the key, so the order never wobbles between two snapshots.
 */
export function buildOrder<T extends Pick<WorldDeskView, "key" | "kind" | "at" | "off">>(desks: readonly T[], dist: (d: T) => number = () => 0): T[] {
  const rank = (d: T): number => (d.kind === "owner" ? 0 : d.off ? 3 : d.at !== null ? 1 : 2);
  return [...desks].sort((a, b) => rank(a) - rank(b) || dist(a) - dist(b) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

/** How many real characters are built at the same time after the first frame: one is on the line while the other is being put together. */
export const BUILD_PARALLEL = 2;

/** The key the world is built on: the sorted system keys. A rename, a logo or an icon is NOT part of it (the sign repaints in place), only a room added or removed is. */
export function roomsKey(systems: ReadonlyArray<{ key: string }>): string {
  return systems
    .map((s) => s.key)
    .sort()
    .join("|");
}
