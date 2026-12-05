/**
 * THE DATABASE POOL (D194). Prisma opens `cpus × 2 + 1` connections by default (3 on a one-core box) and gives up after 10 seconds of waiting for one: a page runs a dozen queries in its layout and
 * the page itself, the bell and the approvals poll beside it, so on a small machine requests queue behind each other (slow pages, then «Timed out fetching a new connection»). The size and the wait are written
 * into the connection address here, unless the address already says its own. Pure.
 */
export const DEFAULT_POOL = 15;
export const DEFAULT_POOL_WAIT_S = 20;

const num = (v: string | undefined, min: number, max: number, fallback: number): number => {
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
};

export function poolUrl(url: string, env: Readonly<Record<string, string | undefined>>): string {
  if (!/^postgres(ql)?:\/\//i.test(url)) return url;
  const u = new URL(url);
  if (!u.searchParams.has("connection_limit")) u.searchParams.set("connection_limit", String(num(env["DB_POOL_SIZE"], 3, 50, DEFAULT_POOL)));
  if (!u.searchParams.has("pool_timeout")) u.searchParams.set("pool_timeout", String(num(env["DB_POOL_WAIT_S"], 5, 120, DEFAULT_POOL_WAIT_S)));
  return u.toString();
}
