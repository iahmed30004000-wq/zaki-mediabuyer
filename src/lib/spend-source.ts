/**
 * The facts `spendSourceNote` needs (T4 · D140): is a Meta key saved, and how many spend rows of the screen's window came from Meta's own pull and how many from Claude's pushes. Read-only: two small queries. The demo
 * site says nothing (a screen is real or it is demo).
 */
import { keyMs, type Range } from "@/core/dates";
import { isDemo } from "@/core/readiness";
import { spendSourceNote, type SpendSourceNote } from "@/core/spend-source";
import { metaToken } from "@/jobs/meta-sync";
import { db } from "@/server/db";

export async function loadSpendSource(range: Range): Promise<SpendSourceNote | null> {
  if (isDemo(process.env)) return null;
  const [linked, groups] = await Promise.all([
    metaToken().then((t) => t !== null, () => false),
    db.insightDaily.groupBy({ by: ["source"], where: { level: { in: ["campaign", "adset", "ad"] }, date: { gte: new Date(keyMs(range.from)), lte: new Date(keyMs(range.to)) } }, _count: { _all: true } }),
  ]);
  const n = (...sources: string[]) => groups.filter((g) => sources.includes(g.source)).reduce((a, g) => a + (g._count as { _all: number })._all, 0);
  const note = spendSourceNote({ metaLinked: linked, fromMeta: n("api"), pushed: n("mcp", "manual"), imported: n("import") });
  return note.quiet ? null : note;
}
