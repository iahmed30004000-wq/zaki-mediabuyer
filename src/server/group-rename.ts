/**
 * «غيّر الاسم» (D365), the server half: one change of kind `rename` on ONE ad group, written to Meta only after a person approves it on the site, read back after the write, and undone by writing the old name back. The pure check is src/core/group-rename.ts.
 */
import { db } from "./db";
import { HttpError, type Caller } from "./auth";
import { propose } from "./changes";
import { can } from "@/core/roles";
import { renameProblem } from "@/core/group-rename";
import { parseAdSetName } from "@/core/naming";
import { loadAccountStates } from "./account-permission";
import { loadHiddenAccounts } from "./hidden-accounts";
import { loadHiddenCampaigns } from "./not-ours";

export interface RenameInput {
  adSetId: string;
  name: string;
}

export async function proposeRename(input: RenameInput, caller: Caller) {
  if (!can(caller.role, "ads.propose")) throw new HttpError(403, "دورك ما بيسمح بتغيير الاسم");
  const set = await db.adSet.findUnique({ where: { metaId: input.adSetId }, select: { metaId: true, name: true, campaignId: true, campaign: { select: { account: { select: { metaId: true } } } } } });
  if (!set) throw new HttpError(404, "المجموعة مش موجودة");
  const campaign = await db.adSet.findUnique({ where: { metaId: input.adSetId }, select: { campaign: { select: { metaId: true } } } });
  const accountId = set.campaign.account.metaId;
  // not the owner's (taken off his numbers) and an account on «قراءة»: said here, not after somebody approved
  if ((await loadHiddenCampaigns()).includes(campaign?.campaign.metaId ?? "") || (await loadHiddenAccounts()).includes(accountId)) throw new HttpError(422, "هالمجموعة من حملة أو حساب مش إلنا (مخبّى من أرقامك)");
  if ((await loadAccountStates([accountId])).get(accountId)?.permission !== "write") throw new HttpError(422, "الحساب «قراءة» بس: فعّل الكتابة من الإعدادات ← الربط ← إذن كل حساب إعلاني");
  const siblings = (await db.adSet.findMany({ where: { campaignId: set.campaignId, NOT: { metaId: set.metaId } }, select: { name: true } })).map((s) => s.name);
  const problem = renameProblem({ current: set.name, next: input.name, siblings });
  if (problem) throw new HttpError(422, problem);
  const ref = `rename:${set.metaId}`;
  const open = await db.changeSet.findFirst({ where: { sourceRef: ref, state: { in: ["simulated", "pending_approval", "approved", "executing"] } }, select: { id: true } });
  if (open) throw new HttpError(409, "في تغيير اسم لهالمجموعة بانتظار الموافقة — خلّصو أول");
  const next = input.name.trim();
  const cs = await propose(
    {
      source: "user",
      sourceRef: ref,
      reasonCode: "S12",
      sentence: `تغيير اسم مجموعة: «${set.name.replace(/[\u0000-\u001f\u007f]/g, " ")}» ← «${next}»${changesWhere(set.name, next) ? ` — ⚠️ بيغيّر ${changesWhere(set.name, next)}` : ""}`,
      kind: "rename",
      accountMetaId: set.campaign.account.metaId,
      items: [{ op: "rename", objectType: "adset", objectId: set.metaId, before: { name: set.name }, after: { name: next } }],
    },
    { type: "user", id: caller.id },
  );
  return { changeSet: cs, from: set.name, to: next };
}

/** what a name change moves besides the label: the page or the concept the site attributes the group's spend and results to ("" = neither) */
function changesWhere(from: string, to: string): string {
  const a = parseAdSetName(from);
  const b = parseAdSetName(to);
  if (!b) return "";
  const parts = [a && a.pageCode !== b.pageCode ? "الصفحة" : "", a && a.conceptId !== b.conceptId ? "المفهوم" : ""].filter(Boolean);
  return parts.join(" و");
}
