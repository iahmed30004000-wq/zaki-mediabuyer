import { PrismaClient } from "@prisma/client";
import { poolUrl } from "@/core/db-pool";
import { addDb } from "./timing";
import { cachedRead, noteWrite } from "./read-cache";

/**
 * One client per process (dev hot reload would otherwise open a new pool on every change). The pool's size and wait come from `poolUrl` (D194).
 * D205: every call's time is added to the clock of the request it runs in (src/server/timing.ts) — outside a request, and in the worker, that is a no-op.
 * The extension only watches: the same arguments go through and the same answer comes back, so the type stays `PrismaClient`.
 */
const g = globalThis as unknown as { prisma?: PrismaClient };
const url = process.env.DATABASE_URL;

function build(): PrismaClient {
  const base = new PrismaClient(url ? { datasourceUrl: poolUrl(url, process.env) } : undefined);
  if (process.env.SERVER_TIMING === "off") return base;
  const watch = async <T>(run: () => Promise<T>): Promise<T> => {
    const t0 = performance.now();
    try {
      return await run();
    } finally {
      addDb(performance.now() - t0);
    }
  };
  return base.$extends({
    query: {
      // D207: reads go through the read cache (a page request only); a finished write throws the cached answers away
      $allOperations: async ({ model, operation, args, query }) => {
        const result = await cachedRead(model, operation, args, () => watch(() => query(args)));
        noteWrite(operation, result, model);
        return result;
      },
      $queryRaw: ({ args, query }) => watch(() => query(args)),
      $executeRaw: async ({ args, query }) => {
        const result = await watch(() => query(args));
        noteWrite("executeRaw", result);
        return result;
      },
    },
  }) as unknown as PrismaClient;
}

export const db = g.prisma ?? build();
if (process.env.NODE_ENV !== "production") g.prisma = db;
