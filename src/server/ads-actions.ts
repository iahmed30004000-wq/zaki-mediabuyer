/**
 * What a person can ask for from a row of «الإعلانات» (v3 · C) besides pausing it: one step up of the ladder on the object's
 * own daily budget. It is a PROPOSAL — it never spends. It goes through the change service like every change to Meta
 * (simulate → route by the account's level): a level-1/2 account puts it in «المهام ← بانتظار موافقتك» with its money effect,
 * and only a person's yes on the site executes it; an advisor account (level 0) just records it as a suggestion.
 */
import { scaleStep } from "@/core/ads-table";
import { propose } from "./changes";
import { HttpError } from "./auth";
import { db } from "./db";
import { getSetting } from "./settings";

export interface RaiseProposal {
  id: string;
  /** pending_approval — waiting for a yes · simulated — recorded only (an advisor account executes nothing) */
  state: string;
  before: number;
  after: number;
}

export async function proposeRaise(target: { objectType: "campaign" | "adset"; objectId: string }, caller: { id: string }): Promise<RaiseProposal> {
  const { objectType, objectId } = target;
  const row =
    objectType === "adset"
      ? await db.adSet.findUnique({ where: { metaId: objectId }, include: { campaign: { include: { account: true } } } })
      : await db.campaign.findUnique({ where: { metaId: objectId }, include: { account: true } });
  if (!row) throw new HttpError(404, "العنصر مش موجود");
  const account = "campaign" in row ? row.campaign.account : row.account;
  const stepPct = Number(await getSetting("scale.step_pct"));
  const step = scaleStep(row.dailyBudget === null ? null : Number(row.dailyBudget), stepPct);
  if (!step) throw new HttpError(409, "هالعنصر ما إله ميزانية يومية خاصة فيه — اقترح الزيادة على مجموعته (أو على الحملة إذا ميزانيتها عليها)");
  const cs = await propose(
    {
      source: "user",
      sourceRef: caller.id,
      reasonCode: "S11",
      sentence: `زيادة ${row.name}: ${step.before}$ ← ${step.after}$ باليوم (+${Math.round(stepPct * 100)}%) — اقتراح يدوي`,
      kind: "raise_step",
      accountMetaId: account.metaId,
      items: [{ op: "set_budget", objectType, objectId, before: { dailyBudget: step.before }, after: { dailyBudget: step.after } }],
    },
    { type: "user", id: caller.id },
  );
  return { id: cs.id, state: cs.state, before: step.before, after: step.after };
}

/** technical bounds on a typed daily budget (against a slipped finger; the account's own caps and the safety rules judge the rest when the change is simulated): at least one dollar, at most 100,000$, and at most double in ONE step (more is done in steps, like the ladder) */
export const MIN_TYPED_BUDGET = 1;
export const MAX_TYPED_BUDGET = 100_000;
export const MAX_TYPED_RATIO = 2;
/** a change of this object that is still waiting or only recorded: a second proposal on top of it would carry a stale «before» */
const OPEN_STATES = ["draft", "simulated", "pending_approval", "approved", "executing"];

/**
 * A daily budget the person TYPED for an ad set or a campaign (D349). A RAISE is a proposal like a step of the ladder: it goes through the change service (simulate → route by the account's level), waits for a yes on the site with its money effect, and
 * an advisor account (level 0) only records it. A CUT (it only ever lowers spend) is the same safety road as «اوقف»: one confirmation on the button, then it goes through and is logged and undoable. Never from Telegram; only on an account switched to «قراءة وكتابة».
 */
export async function proposeBudget(target: { objectType: "campaign" | "adset"; objectId: string; dailyBudget: number }, caller: { id: string }): Promise<RaiseProposal> {
  const { objectType, objectId } = target;
  const after = Math.round(target.dailyBudget * 100) / 100;
  if (!Number.isFinite(after) || after < MIN_TYPED_BUDGET || after > MAX_TYPED_BUDGET) throw new HttpError(400, `اكتب ميزانية يومية بالدولار (من ${MIN_TYPED_BUDGET}$ لـ${MAX_TYPED_BUDGET.toLocaleString("en")}$)`);
  const row =
    objectType === "adset"
      ? await db.adSet.findUnique({ where: { metaId: objectId }, include: { campaign: { include: { account: true } } } })
      : await db.campaign.findUnique({ where: { metaId: objectId }, include: { account: true } });
  if (!row) throw new HttpError(404, "العنصر مش موجود");
  const account = "campaign" in row ? row.campaign.account : row.account;
  // fail closed: only an account that bills in dollars (an account with no currency written is not one)
  if (account.currency !== "USD") throw new HttpError(409, "الميزانية بتنكتب هون بالدولار: هالحساب عملتو تانية أو مش مكتوبة، غيّرها من مدير الإعلانات");
  const before = row.dailyBudget === null ? null : Number(row.dailyBudget);
  if (before === null || before <= 0) throw new HttpError(409, "هالعنصر ما إله ميزانية يومية خاصة فيه — غيّرها على مجموعته (أو على الحملة إذا ميزانيتها عليها)");
  if (before === after) throw new HttpError(409, "هاي نفس الميزانية الحالية");
  if (after > before * MAX_TYPED_RATIO) throw new HttpError(409, `زيادة أكتر من الضعف مرة وحدة (${before}$ ← ${after}$): اعملها على مراحل`);
  const open = await db.changeItem.findFirst({ where: { objectId, op: "set_budget", changeSet: { state: { in: OPEN_STATES } } }, select: { id: true } });
  if (open) throw new HttpError(409, "في تغيير ميزانية لهالعنصر لسا ما خلص (بانتظار موافقة أو تنفيذ): خلّصو أول");
  const raise = after > before;
  const cs = await propose(
    {
      source: "user",
      sourceRef: caller.id,
      reasonCode: "S11",
      sentence: `${raise ? "زيادة" : "تخفيض"} ${row.name}: ${before}$ ← ${after}$ باليوم — ميزانية كتبتها بإيدك`,
      // a raise waits for a yes (it spends); a cut only lowers spend, like a stop
      kind: raise ? "raise_step" : "safety_reduce",
      accountMetaId: account.metaId,
      items: [{ op: "set_budget", objectType, objectId, before: { dailyBudget: before }, after: { dailyBudget: after } }],
    },
    { type: "user", id: caller.id },
  );
  return { id: cs.id, state: cs.state, before, after };
}
