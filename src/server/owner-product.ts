import { parseOwnerProducts, withOwnerProduct } from "@/core/owner-product";
import { audit } from "./audit";
import { HttpError } from "./auth";
import { db } from "./db";
import { forget } from "./memo";
import { mutateSetting } from "./settings";

/**
 * The owner says which product a campaign is (D368). The choice is kept in the setting `campaign.products` (the structure sync keeps it) and the site's copy of the campaign takes it at once (only when its name says no product). The product must be one the site knows.
 * Logged with before → after. Nothing is written to Meta.
 */
export async function setCampaignProduct(p: { metaId: string; productCode: string | null; userId: string }): Promise<{ productCode: string | null }> {
  const campaign = await db.campaign.findUnique({ where: { metaId: p.metaId }, select: { metaId: true, name: true, productCode: true, productVia: true } });
  if (!campaign) throw new HttpError(404, "هاي الحملة مش موجودة");
  if (p.productCode !== null) {
    const known = await db.productEconomics.findFirst({ where: { productCode: p.productCode }, select: { productCode: true } });
    if (!known) throw new HttpError(422, "هالمنتج مش من منتجات الموقع");
  }
  // a name that says a product wins: the owner's word is for a campaign whose name does not say one (it does beat an alias match)
  if (p.productCode !== null && campaign.productVia === "name") throw new HttpError(409, "اسم الحملة بيقول منتجها: ما بنغيّرو من هون");
  const out = await mutateSetting(
    "campaign.products",
    async (current) => {
      const before = parseOwnerProducts(current);
      const after = withOwnerProduct(before, p.metaId, p.productCode);
      return JSON.stringify(before) === JSON.stringify(after) ? null : { value: after, result: after };
    },
    p.userId,
  );
  // the site's copy follows (also when the setting already said so: it heals a copy a sync left behind). Never over a product the NAME says; taking the word back touches only a product the owner gave
  await db.campaign.updateMany({ where: p.productCode ? { metaId: p.metaId, productVia: { not: "name" } } : { metaId: p.metaId, productVia: "owner" }, data: { productCode: p.productCode, productVia: p.productCode ? "owner" : "none" } });
  // the numbers were cached with the old product: forget them AFTER the row changed
  forget("numbers:");
  if (out) {
    await audit({ type: "user", id: p.userId }, "campaign.product", { type: "campaign", id: p.metaId }, { before: { productCode: campaign.productCode }, after: { productCode: p.productCode, name: campaign.name } });
  }
  return { productCode: p.productCode };
}
