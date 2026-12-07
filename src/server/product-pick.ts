/**
 * The server half of «أي منتج هاي الحملة؟» (D232; the rules are src/core/product-pick.ts). After every Meta pull, each campaign the family match could not settle (but has candidates) becomes an approval of
 * kind `product_pick` — once (the ref is the campaign), so an answered card never comes back. The owner's tap is `decideApproval`; the link itself is written here, after the decision, only on a
 * campaign that still has no product, with an audit row. Nothing is sent to Meta.
 */
import type { Approval } from "@prisma/client";
import { campaignOfRef, chosenCode, pickRequest, PICK_KIND } from "@/core/product-pick";
import { audit } from "./audit";
import { db } from "./db";
import { forget } from "./memo";
import type { UnlinkedCampaign } from "@/jobs/meta-sync";

/** One card for each live campaign that has candidates (a campaign that was archived is history, not a question). Returns how many cards were new. */
export async function askProductPicks(unresolved: readonly UnlinkedCampaign[]): Promise<number> {
  const open = unresolved.filter((u) => u.id && u.candidates.length);
  if (!open.length) return 0;
  const [rows, products] = await Promise.all([
    db.campaign.findMany({ where: { metaId: { in: open.map((u) => u.id!) }, productCode: null, status: { notIn: ["ARCHIVED", "DELETED"] } }, select: { metaId: true } }),
    db.productEconomics.findMany({ select: { productCode: true, name: true } }),
  ]);
  const live = new Set(rows.map((r) => r.metaId));
  const nameOf = new Map(products.map((p) => [p.productCode, p.name]));
  const { requestApproval } = await import("./approvals");
  let made = 0;
  for (const u of open) {
    if (!live.has(u.id!)) continue;
    const req = pickRequest({ campaignMetaId: u.id!, campaignName: u.name, family: u.family, market: u.market, why: u.why, candidates: u.candidates.map((code) => ({ code, name: nameOf.get(code) ?? code })) });
    if (!req) continue;
    const r = await requestApproval(req, { type: "system" });
    if (r.created) made++;
  }
  return made;
}

/** After the owner answered a `product_pick` card: link the campaign to the product he picked. Anything else (a refusal, a postponement, a campaign that has a product by now) changes nothing. */
export async function applyProductPick(a: Approval, userId: string): Promise<boolean> {
  if (a.kind !== PICK_KIND || a.status !== "approved") return false;
  const metaId = campaignOfRef(a.ref);
  const code = chosenCode(a.options as { key: string }[] | null, a.chosenOption);
  if (!metaId || !code) return false;
  if (!(await db.productEconomics.findUnique({ where: { productCode: code }, select: { productCode: true } }))) return false;
  const done = await db.campaign.updateMany({ where: { metaId, productCode: null }, data: { productCode: code, productVia: "owner" } });
  if (!done.count) return false;
  await audit({ type: "user", id: userId }, "campaign.product", { type: "campaign", id: metaId }, { after: { productCode: code, via: "owner" } });
  forget("numbers:");
  // the spend of the campaign's old days moves onto its product: the days behind it are worked out again (the same as when the site links one by itself)
  void import("@/jobs/truth").then((m) => {
    const to = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
    return m.computeTruthDays(new Date(to.getTime() - m.TRUTH_REBUILD_DAYS * 86_400_000), to);
  }).catch(() => undefined);
  return true;
}
