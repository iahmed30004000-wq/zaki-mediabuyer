import { NextResponse } from "next/server";
import { AdminCall } from "@/core/result-admin";
import { isDemo } from "@/core/readiness";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { applyAdmin } from "@/server/result-admin";
import { loadButtons } from "@/server/result-buttons";
import { loadSourceTally } from "@/server/result-cards";
import { db } from "@/server/db";
import { getSetting } from "@/server/settings";
import { loadBook } from "@/server/topics";
import { topicRows } from "@/core/telegram-topics";

export const dynamic = "force-dynamic";

/** GET /api/results/registry — the owner reads the types and the sources (every one, hidden and merged too), the tally of the last 30 days per source, and the two topic settings. */
export async function GET(req: Request) {
  try {
    await requireCapability("owner_only");
    // `?tally=skip`: the page asks for the numbers once, not after every edit (they do not change with a rename)
    const skip = new URL(req.url).searchParams.get("tally") === "skip";
    const [types, sources, buttons, tally, ownerTopic, customerTopics, book] = await Promise.all([
      db.resultType.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], take: 200 }),
      db.resultSource.findMany({ orderBy: [{ createdAt: "asc" }], take: 300 }),
      loadButtons(),
      skip ? Promise.resolve(null) : loadSourceTally(null, "OWNER"),
      getSetting("results.ownerTopic"),
      getSetting("results.customerTopics"),
      loadBook(),
    ]);
    return NextResponse.json({ types, sources, buttons, tally, ownerTopic, customerTopics, topics: topicRows(book).map((t) => ({ key: t.key, name: t.name })) });
  } catch (e) {
    return errorResponse(e);
  }
}

/** POST /api/results/registry — one edit: rename · hide · merge · un-merge · accept · the capability a type needs · «numbers only», or the order of the types. Owner only, audited, a sentence when it is refused. */
export async function POST(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    const call = AdminCall.safeParse(await req.json().catch(() => null));
    if (!call.success) throw new HttpError(400, "الطلب مش مفهوم");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true });
    const r = await applyAdmin(call.data, { type: "user", id: caller.id });
    if (!r.ok) throw new HttpError(400, r.sentence);
    return NextResponse.json({ ok: true, changed: r.changed });
  } catch (e) {
    return errorResponse(e);
  }
}
