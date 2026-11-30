/**
 * THE ASKS AT THE OWNER'S DOOR (mockup scene2.js `queueH`, app.js `askH`): the decisions that wait for the owner, as the office shows them — a figure in the queue and a card with the buttons.
 * PURE. The decisions are the site's own `InboxItem`s (the change sets, the approvals, the requests: `loadInbox`), so every rule of the decision card survives: the buttons are the item's own actions in
 * the item's own order (the first is the main one), «متأكد؟» before a hard one, an answer an agent wrote itself goes by its own key, «أجّل» offers its three times, and the money a change moves is shown on the card.
 */
import { inboxHref, splitItemId, type InboxActionKey, type InboxItem } from "@/core/inbox";
import type { DeskView } from "@/core/office";

export interface AskView {
  id: string;
  item: InboxItem;
  /** the job it comes from, when the site knows it («من مهمة «…»»); else null */
  jobName: string | null;
  /** the key of the desk that carries it out: the figure at the door (null = none known: a plain robot) */
  who: string | null;
}

/** How many figures wait at the door at most (mockup `asks.slice(0,3)`). */
export const QUEUE_SHOWN = 3;

/** The sentence under an ask: where it comes from. */
export function fromLine(a: Pick<AskView, "item" | "jobName">): string {
  if (a.jobName) return `من مهمة «${a.jobName}»`;
  if (a.item.from?.label) return `من ${a.item.from.label}`;
  return "";
}

/** The decisions of the owner as asks: who carries the job (the figure at the door) and its name. */
export function buildAsks(items: readonly InboxItem[], desks: readonly DeskView[]): AskView[] {
  const agents = desks.filter((d) => d.kind === "agent" && !d.inactive);
  const fallback = agents.find((d) => d.key === "claude") ?? agents[0] ?? null;
  return items.map((item) => {
    const jobKey = item.from?.jobKey;
    const carrier = jobKey ? desks.find((d) => d.kind === "agent" && d.carries.some((c) => c.key === jobKey)) : undefined;
    const jobName = jobKey ? (desks.flatMap((d) => d.carries).find((c) => c.key === jobKey)?.name ?? desks.find((d) => d.work?.jobKey === jobKey)?.work?.jobName ?? null) : null;
    return { id: item.id, item, jobName, who: (carrier ?? fallback)?.key ?? null };
  });
}

/** The decisions that belong to a desk: the ones whose job he carries or is on (shown under the desk in its sheet). */
export function asksOfDesk(asks: readonly AskView[], desk: Pick<DeskView, "carries" | "work">): AskView[] {
  const keys = new Set(desk.carries.map((c) => c.key));
  if (desk.work?.jobKey) keys.add(desk.work.jobKey);
  return asks.filter((a) => !!a.item.from?.jobKey && keys.has(a.item.from.jobKey));
}

export interface AskButton {
  key: InboxActionKey;
  option?: string;
  label: string;
  /** `ok` the main one · `no` a refusal / a cancel · `` the others */
  tone: "ok" | "no" | "";
  /** presses twice: the first asks «متأكد؟» */
  confirm: boolean;
  /** `later` opens its three times; `open` is a link to the decision's page */
  kind: "act" | "later" | "open";
}

const REFUSALS: readonly InboxActionKey[] = ["reject", "cancel"];

/** The buttons of an ask, from the item's own actions (never invented, never reordered). «افتحها» (the page of the decision) is always there at the end. */
export function askButtons(item: InboxItem): AskButton[] {
  const out: AskButton[] = item.actions
    .filter((a) => a.key !== "open")
    .map((a, i) => ({
      key: a.key,
      ...(a.option ? { option: a.option } : {}),
      label: a.label,
      tone: REFUSALS.includes(a.key) ? ("no" as const) : i === 0 || a.variant === "primary" ? ("ok" as const) : ("" as const),
      confirm: !!a.confirm,
      kind: a.key === "later" ? ("later" as const) : ("act" as const),
    }));
  out.push({ key: "open", label: "افتحها", tone: "", confirm: false, kind: "open" });
  return out;
}

/** The three times «أجّل» offers (`LATER_CHOICES` of the decision card): the same words, the same keys. */
export const LATER = [
  { until: "15m", label: "15 دقيقة" },
  { until: "1h", label: "ساعة" },
  { until: "morning", label: "الصبح" },
] as const;

/** The words after a decision (the decision card's own). */
export const DECIDED: Partial<Record<InboxActionKey, string>> = {
  approve: "وافقت ✓",
  choose: "سجّلت اختيارك ✓",
  send: "وافقت ✓ — Claude بيبعتها",
  reject: "رفضت",
  later: "تأجّلت",
  complete: "تمّت ✓",
  keep: "خلّيتها ✓",
  merge: "انضمّت — وClaude رح يشيلها",
  cancel: "انلغت",
};

/** The page of the decision (`/inbox/…`). */
export const askHref = (item: Pick<InboxItem, "id">): string => inboxHref(item.id);

/** The endpoint and the body a press goes to — the ones the decision card has always used (nothing new can spend money from here). null = a decision this office does not know. */
export function decisionRequest(item: Pick<InboxItem, "id">, key: InboxActionKey, extra?: { until?: string; option?: string }): { url: string; method: "POST" | "PATCH"; body: Record<string, unknown> } | null {
  const ids = splitItemId(item.id);
  if (!ids) return null;
  if (ids.source === "change") return { url: `/api/changes/${ids.rowId}`, method: "POST", body: { action: key === "approve" ? "approve" : "reject" } };
  if (ids.source === "approval") return { url: `/api/approvals/${ids.rowId}`, method: "POST", body: key === "later" ? { action: "postpone", until: extra?.until ?? "1h" } : { action: key === "reject" ? "reject" : "approve", ...(extra?.option ? { option: extra.option } : {}) } };
  if (ids.source === "order") return { url: `/api/orders/${ids.rowId}`, method: "POST", body: { action: key === "reject" ? "reject" : "approve" } };
  if (ids.source === "advice") return { url: "/api/work/decisions", method: "POST", body: { items: [{ key: ids.rowId, decision: key === "cancel" ? "cancel" : key === "merge" ? "merge" : "keep" }] } };
  return { url: `/api/handoffs/${ids.rowId}`, method: "PATCH", body: key === "cancel" ? { action: "cancel" } : { action: "complete" } };
}
