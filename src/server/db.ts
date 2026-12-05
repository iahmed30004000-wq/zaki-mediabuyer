import { PrismaClient } from "@prisma/client";
import { poolUrl } from "@/core/db-pool";

/** One client per process (dev hot reload would otherwise open a new pool on every change). The pool's size and wait come from `poolUrl` (D194). */
const g = globalThis as unknown as { prisma?: PrismaClient };
const url = process.env.DATABASE_URL;
export const db = g.prisma ?? new PrismaClient(url ? { datasourceUrl: poolUrl(url, process.env) } : undefined);
if (process.env.NODE_ENV !== "production") g.prisma = db;
