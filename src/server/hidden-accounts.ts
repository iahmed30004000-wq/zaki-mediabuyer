import { parseHidden, withHidden } from "@/core/hidden-accounts";
import { audit } from "./audit";
import { HttpError } from "./auth";
import { db } from "./db";
import { getSetting, setSetting } from "./settings";

export const loadHiddenAccounts = async (): Promise<string[]> => parseHidden(await getSetting("ads.hidden_accounts").catch(() => []));

/** The owner hides or shows one ad account on the ads page. Logged with before → after; nothing in Meta changes. */
export async function setAccountHidden(p: { metaId: string; hidden: boolean; userId: string }): Promise<string[]> {
  const account = await db.adAccount.findUnique({ where: { metaId: p.metaId }, select: { metaId: true } });
  if (!account) throw new HttpError(404, "هاد الحساب مش موجود");
  const before = await loadHiddenAccounts();
  const after = withHidden(before, p.metaId, p.hidden);
  if (before.length !== after.length || before.some((x, i) => x !== after[i])) {
    await setSetting("ads.hidden_accounts", after, p.userId);
    await audit({ type: "user", id: p.userId }, "account.hidden", { type: "ad_account", id: p.metaId }, { before: { hidden: !p.hidden }, after: { hidden: p.hidden } });
  }
  return after;
}
