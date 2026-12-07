/**
 * IS A CAMPAIGN A SALES CAMPAIGN (D231) — pure. A hiring or a followers campaign has no orders, so «spent and no order» says nothing about it. What decides, in this order:
 *   1. the owner's mark on the campaign (`campaign.kind`: `sales` or `other`) — he can change it either way, any time;
 *   2. Meta's own objective on the campaign: anything but `OUTCOME_SALES` is not sales;
 *   3. an objective the site never read (null) says nothing, so the campaign stays judged as sales (it is never hidden by a guess).
 * The name is not read.
 */

export type CampaignKind = "sales" | "other";
export type KindMarks = Readonly<Record<string, CampaignKind>>;

/** The setting as saved, checked: only a campaign id with a known kind. */
export function normalizeKinds(raw: unknown): Record<string, CampaignKind> {
  const out: Record<string, CampaignKind> = {};
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    for (const [id, v] of Object.entries(raw as Record<string, unknown>)) if (id.trim() && (v === "sales" || v === "other")) out[id.trim()] = v;
  }
  return out;
}

export interface KindFacts {
  metaId: string;
  /** Meta's objective as the structure sync stored it (`OUTCOME_SALES` …), null when unknown */
  objective: string | null | undefined;
}

export function kindOf(c: KindFacts, marks: KindMarks): { sales: boolean; by: "owner" | "objective" | "unknown" } {
  const own = marks[c.metaId];
  if (own) return { sales: own === "sales", by: "owner" };
  const obj = c.objective?.trim().toUpperCase();
  if (!obj) return { sales: true, by: "unknown" };
  return { sales: obj === "OUTCOME_SALES", by: "objective" };
}

export const isSalesCampaign = (c: KindFacts, marks: KindMarks): boolean => kindOf(c, marks).sales;
