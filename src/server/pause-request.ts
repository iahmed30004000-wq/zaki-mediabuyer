/**
 * The server half of step 13 (the rules are src/core/pause-gate.ts):
 *   - the per-account choice «تلقائي / يدوي» (setting `pause.modes`, written only by the owner's door, logged);
 *   - a manual account's alarm: one red alert and one row of the run log, nothing sent to Meta;
 *   - a request «وقّف؟» for a stop that would take down the last ad, a whole ad set, a whole campaign or a product: ONE per target, rule and Amman day;
 *   - the owner's answer: «approve» pauses it AT ONCE as his own stop and marks the request carried out, so no agent is offered it as decided-but-not-done.
 */
import type { Approval } from "@prisma/client";
import { addDays, ammanInstant, ammanKey } from "@/core/dates";
import { MANUAL_ALARM_KIND, PAUSE_AR, manualRoundText, PAUSE_REQUEST_KIND, manualAlarmText, parsePauseModes, parseRequestRef, requestRef, requestWords, roundNotice, waitCost, type PauseMode } from "@/core/pause-gate";
import type { NightDecision } from "@/core/rulebook";
import { audit } from "./audit";
import { db } from "./db";
import { getSetting, mutateSetting } from "./settings";

export async function loadPauseModes(): Promise<Record<string, PauseMode>> {
  try {
    return parsePauseModes(await getSetting("pause.modes"));
  } catch {
    // an unreadable choice is «تلقائي» = today's rule, which only ever lowers spend (never a silent «يدوي»)
    return {};
  }
}

/** One account's choice. Only «يدوي» is stored. The log row is written in the same transaction, with before and after. */
export async function setPauseMode(accountMetaId: string, mode: PauseMode, by: string): Promise<{ before: PauseMode; after: PauseMode }> {
  const out = await mutateSetting(
    "pause.modes",
    async (current, tx) => {
      const all = parsePauseModes(current);
      const before: PauseMode = all[accountMetaId] ?? "auto";
      const next = { ...all };
      if (mode === "manual") next[accountMetaId] = "manual";
      else delete next[accountMetaId];
      await tx.auditLog.create({ data: { actorType: "user", actorId: by, action: "account.pause_mode", targetType: "account", targetId: accountMetaId, before: { mode: before }, after: { mode } } });
      return { value: next as Record<string, string>, result: { before, after: mode } };
    },
    by,
  );
  return out!.result;
}

/** A manual account: a line in the run log for the row (its red line in the ads manager). The site touches nothing. */
export async function raiseManualAlarm(d: NightDecision): Promise<void> {
  const sentence = manualAlarmText(d.sentence);
  await db.ruleRun.create({ data: { rule: d.rule, level: d.level, targetId: d.targetId, action: "alarm", alertOnly: true, sentence } });
}

/** ONE red alert for a manual account's round, however many ads (never one each). */
export async function raiseManualAlert(accountMetaId: string | null, accountName: string, count: number): Promise<void> {
  if (!count) return;
  await db.alert.create({ data: { kind: MANUAL_ALARM_KIND, tone: "danger", text: manualRoundText(count, accountName), href: "/ads" } });
}

/** The owner's request for a stop that is too big for the site to do alone. Returns whether a NEW request was opened. */
export async function openPauseRequest(d: NightDecision, cap: number | null, now: Date): Promise<{ created: boolean }> {
  if (d.scope === "ad") return { created: false };
  const day = ammanKey(now);
  const end = ammanInstant(addDays(day, 1), "00:00");
  const minutes = end ? Math.max(1, Math.ceil((end.getTime() - now.getTime()) / 60_000)) : 24 * 60;
  const cost = waitCost(cap);
  const words = requestWords({ scope: d.scope ?? "campaign", name: d.name ?? d.targetId, sentence: d.sentence }, cost);
  const { requestApproval } = await import("./approvals");
  const r = await requestApproval(
    {
      ref: requestRef(d.level, d.targetId, d.rule, day),
      title: words.title,
      why: words.why,
      urgency: cost.danger ? "red" : "orange",
      kind: PAUSE_REQUEST_KIND,
      numbers: [{ label: "شو انكسر", value: d.sentence.replace(/^اقتراح توقيف /, "").slice(0, 58) }, { label: "اللي بينوقّف", value: words.title.slice(0, 58) }],
      options: [{ key: "approve", label: "وقّف" }, { key: "reject", label: "خلّيه" }],
      analysis: { decision: "إذا وافقت بينوقّف فوراً من الموقع.", if_no: "بيضل شغّال وبيضل يصرف، وما برجع أسألك عنو اليوم." },
      expires_in_min: minutes,
    },
    { type: "system" },
    now,
    { announce: false },
  );
  return { created: r.created };
}

/** One notice for a round's requests of one account, never one each. */
export async function noticeRound(accountMetaId: string | null, accountName: string, count: number, now: Date): Promise<void> {
  if (!count) return;
  try {
    const { createNotification, dispatchNotification } = await import("./notify");
    const words = roundNotice(count, accountName);
    const n = await createNotification({ urgency: "orange", audience: "owner", kind: "approval.new", title: words.title, body: words.body, href: "/inbox", source: "approval", key: `pause-round:${accountMetaId ?? "product"}:${ammanKey(now)}` });
    if (n.created) await dispatchNotification(n.id, now);
  } catch (e) {
    console.error("pause round notice failed:", e instanceof Error ? e.message : e);
  }
}

/** After the owner answered a `pause_request`: «approve» pauses the target as his own stop and marks the request carried out. Anything else changes nothing. */
export async function applyPauseRequest(a: Approval, userId: string, now = new Date()): Promise<boolean> {
  if (a.kind !== PAUSE_REQUEST_KIND || a.status !== "approved") return false;
  // only the site's own request counts (an agent's look-alike never pauses anything)
  if (a.source === "mcp" || a.requestedBy) return false;
  const ref = parseRequestRef(a.ref);
  if (!ref) return false;
  try {
    const { itemsFor } = await import("@/jobs/night-round");
    const { propose } = await import("./changes");
    const items = await itemsFor({ rule: ref.rule as NightDecision["rule"], level: ref.level === "campaign" ? "adset" : ref.level, targetId: ref.targetId, accountMetaId: null, action: "pause", reasonCode: "S11", sentence: "" });
    // already paused (by him, from the ads manager, or by Meta): nothing is left to do, and it is done
    const live = items.filter((i) => !/PAUSED|ARCHIVED|DELETED/.test(String(i.before.status ?? "")));
    if (!live.length) {
      await db.approval.updateMany({ where: { id: a.id, actedAt: null }, data: { actedAt: now } });
      return true;
    }
    const account = await accountOf(ref.level, ref.targetId);
    const cs = await propose(
      { source: "user", sourceRef: userId, reasonCode: "S11", sentence: `وقف بموافقتك: ${a.title.replace(/^وقّف /, "").replace(/؟.*$/, "")}`, kind: "safety_pause", accountMetaId: account, items: live },
      { type: "user", id: userId },
    );
    if (cs.state === "executed") await db.approval.updateMany({ where: { id: a.id, actedAt: null }, data: { actedAt: now } });
    await audit({ type: "user", id: userId }, cs.state === "executed" ? "pause_request.carried_out" : "pause_request.not_carried_out", { type: "approval", id: a.id }, { after: { state: cs.state, changeSet: cs.id } });
    return cs.state === "executed";
  } catch (e) {
    console.error("pause request could not be carried out:", e instanceof Error ? e.message : e);
    await audit({ type: "user", id: userId }, "pause_request.failed", { type: "approval", id: a.id }, { after: { error: e instanceof Error ? e.message.slice(0, 200) : "?" } });
    return false;
  }
}

async function accountOf(level: "ad" | "adset" | "campaign" | "product", id: string): Promise<string | null> {
  if (level === "product") return null;
  if (level === "ad") return (await db.ad.findUnique({ where: { metaId: id }, select: { adSet: { select: { campaign: { select: { account: { select: { metaId: true } } } } } } } }))?.adSet.campaign.account.metaId ?? null;
  if (level === "adset") return (await db.adSet.findUnique({ where: { metaId: id }, select: { campaign: { select: { account: { select: { metaId: true } } } } } }))?.campaign.account.metaId ?? null;
  return (await db.campaign.findUnique({ where: { metaId: id }, select: { account: { select: { metaId: true } } } }))?.account.metaId ?? null;
}

export { PAUSE_AR };
