/**
 * «غيّر الاسم» (D365), the server half: one change of kind `rename` on ONE ad group, written to Meta only after a person approves it on the site, read back after the write, and undone by writing the old name back. The pure check is src/core/group-rename.ts.
 */
import { db } from "./db";
import { HttpError, type Caller } from "./auth";
import { propose } from "./changes";
import { can } from "@/core/roles";
import { renameProblem } from "@/core/group-rename";

export interface RenameInput {
  adSetId: string;
  name: string;
}

export async function proposeRename(input: RenameInput, caller: Caller) {
  if (!can(caller.role, "ads.propose")) throw new HttpError(403, "دورك ما بيسمح بتغيير الاسم");
  const set = await db.adSet.findUnique({ where: { metaId: input.adSetId }, select: { metaId: true, name: true, campaignId: true, campaign: { select: { account: { select: { metaId: true } } } } } });
  if (!set) throw new HttpError(404, "المجموعة مش موجودة");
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
      sentence: `تغيير اسم مجموعة: «${set.name}» ← «${next}»`,
      kind: "rename",
      accountMetaId: set.campaign.account.metaId,
      items: [{ op: "rename", objectType: "adset", objectId: set.metaId, before: { name: set.name }, after: { name: next } }],
    },
    { type: "user", id: caller.id },
  );
  return { changeSet: cs, from: set.name, to: next };
}
