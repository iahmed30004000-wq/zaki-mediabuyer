import { tableCsv } from "@/core/run-table";
import { loadRunTable } from "@/lib/run-table";
import { errorResponse, requireCapability } from "@/server/auth";

export const dynamic = "force-dynamic";

/** GET /api/jobs/run-table?tr=&tfrom=&tto=&tj=&tw=&ts= — «جدول المهام» as a CSV file (A15): the same rows and filters as the screen, newest first. Read only. */
export async function GET(req: Request) {
  try {
    const caller = await requireCapability("work.view");
    const q = new URL(req.url).searchParams;
    const view = await loadRunTable({ tr: q.get("tr"), tfrom: q.get("tfrom"), tto: q.get("tto"), tj: q.get("tj"), tw: q.get("tw"), ts: q.get("ts") }, caller.role);
    const rows = [...view.rows.filter((r) => r.state !== "off").reverse(), ...view.rows.filter((r) => r.state === "off")];
    return new Response(tableCsv(rows), {
      headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="tasks-${view.window.from}_${view.window.to}.csv"`, "cache-control": "no-store" },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
