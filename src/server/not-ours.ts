import { parseHiddenCampaigns, withHiddenCampaign } from "@/core/not-ours";
import { audit } from "./audit";
import { HttpError } from "./auth";
import { db } from "./db";
import { getSetting, mutateSetting } from "./settings";

export const loadHiddenCampaigns = async (): Promise<string[]> => parseHiddenCampaigns(await getSetting("ads.hidden_campaigns").catch(() => []));

/** The owner says a campaign is not his (or puts it back). Logged with before → after; nothing in Meta changes, the campaign is still read. */
export async function setCampaignHidden(p: { metaId: string; hidden: boolean; userId: string }): Promise<string[]> {
  const campaign = await db.campaign.findUnique({ where: { metaId: p.metaId }, select: { metaId: true, name: true } });
  if (!campaign) throw new HttpError(404, "هاي الحملة مش موجودة");
  // under the setting's lock: two quick presses (two devices) wait for each other, so neither overwrites the other
  const out = await mutateSetting(
    "ads.hidden_campaigns",
    async (current) => {
      const before = parseHiddenCampaigns(current);
      const after = withHiddenCampaign(before, p.metaId, p.hidden);
      return before.length === after.length && before.every((x, i) => x === after[i]) ? null : { value: after, result: after };
    },
    p.userId,
  );
  if (out) await audit({ type: "user", id: p.userId }, "campaign.hidden", { type: "campaign", id: p.metaId }, { before: { hidden: !p.hidden }, after: { hidden: p.hidden, name: campaign.name } });
  return out?.result ?? (await loadHiddenCampaigns());
}

/** the campaigns the owner took off, with their names (a campaign the site no longer has keeps its id as its name, so it can still be put back) */
export async function hiddenCampaignRows(): Promise<{ id: string; name: string }[]> {
  const ids = await loadHiddenCampaigns();
  if (!ids.length) return [];
  const rows = await db.campaign.findMany({ where: { metaId: { in: ids } }, select: { metaId: true, name: true } });
  const names = new Map(rows.map((r) => [r.metaId, r.name]));
  return ids.map((id) => ({ id, name: names.get(id) ?? id }));
}
