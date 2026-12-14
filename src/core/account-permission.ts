/**
 * A WRITE PERMISSION PER AD ACCOUNT (step 11, note §7 items 8 and 21), pure. Nothing here calls Meta.
 *
 * A write reaches Meta only when BOTH allow it: the site-wide switch (`meta.write_mode`, «حقيقي», turned by the owner only) and the account's permission («قراءة وكتابة»). A new account starts «قراءة». An account that is «قراءة» is never written to:
 * the check is made on the server, right before anything is sent, per item, by the account the item's object belongs to. «وقّف الكل» skips such an account and says how many it skipped.
 *
 * The first real change on an account (after real writing opens for it) goes through a trial first: the site records what would be sent, stores it beside the simulation, and only then sends. A trial of the site's own asks Meta nothing, so by itself it
 * shows, it does not test — the card says so. It is never an approval: what waits for the owner waits whatever the trial says. A change that only LOWERS spend is never held by a failed trial.
 */
import type { ChangeItemDraft } from "./changeset";

export type AccountPermission = "read" | "write";

export const PERMISSION_AR: Record<AccountPermission, string> = { read: "قراءة", write: "قراءة وكتابة" };

/** What a stored value means. Anything that is not exactly «write» is «read» (a broken or hand-made row never opens the door). */
export const parsePermission = (v: unknown): AccountPermission => (v === "write" ? "write" : "read");

/**
 * Does a change only LOWER spend? Decided from its items — never from the kind a caller names. No resume, no creation, no higher budget, no cap that is raised or removed. A pause (or a switched-off rule) lowers; a lower budget lowers; a cap that is set
 * where none was, or made smaller, lowers.
 */
export function lowersSpendOnly(items: readonly ChangeItemDraft[]): boolean {
  if (!items.length) return false;
  return items.every((i) => {
    if (i.op === "pause") return true;
    if (i.op === "set_budget") return i.before.dailyBudget !== undefined && i.after.dailyBudget !== undefined && i.after.dailyBudget < i.before.dailyBudget;
    if (i.op === "set_account_cap") {
      const next = i.after.spendCap;
      const was = i.before.spendCap;
      return next !== undefined && next > 0 && (was === undefined || was === 0 || next <= was);
    }
    return false; // resume, create
  });
}

export interface AccountState {
  permission: AccountPermission;
  /** the first real change on it went clean (null = the next change starts with a trial) */
  cleanAt: Date | null;
}

export type ItemVerdict =
  | { send: true }
  | { send: false; reason: "read_account" | "unknown_account"; sentence: string };

export const READ_ACCOUNT_SENTENCE = "الحساب «قراءة» — ما انكتب عليه شي";
export const UNKNOWN_ACCOUNT_SENTENCE = "ما انعرف لأي حساب بينتمي هالعنصر — ما انكتب شي";

/**
 * May this item be sent to Meta? `account` is the account its object belongs to (null when the site does not know it). A «قراءة» account refuses. An item whose account is unknown is refused too, except one that only lowers spend (a stop of a campaign the
 * site's copy does not list must still go through: a stop only ever lowers).
 */
export function itemVerdict(item: ChangeItemDraft, account: AccountState | null | undefined, knownAccount: boolean): ItemVerdict {
  if (!knownAccount) return lowersSpendOnly([item]) ? { send: true } : { send: false, reason: "unknown_account", sentence: UNKNOWN_ACCOUNT_SENTENCE };
  if (!account || account.permission !== "write") return { send: false, reason: "read_account", sentence: READ_ACCOUNT_SENTENCE };
  return { send: true };
}

/** The card's words for a trial of the site's own (it asks Meta nothing). */
export const FIRST_TRIAL_NOTE = "تجربة: ما انبعت شي، وما انفحص عند ميتا";

/** The sentence that says how many items a change skipped because their account is «قراءة». */
export const skippedSentence = (n: number): string => (n === 1 ? "تخطّيت عنصر واحد لأنو حسابه «قراءة»" : `تخطّيت ${n} عناصر لأنّ حساباتها «قراءة»`);
