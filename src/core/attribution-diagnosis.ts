/**
 * WHY ONLY SOME ORDERS REACH THEIR AD (T4 · D142) — pure. «نسبة الإسناد» was one number (orders that came with an ad id ÷ all orders of the week) and nothing said where the rest were lost. The chain is
 * ad link (`url_tags`, src/core/templates.ts) → the landing page (Pages) → the OMS (`/orders/attribution`) → here; an order without its ad id was lost at one of four places, and the order row itself says which:
 * what the landing address it carries holds (only the NAMES of its parameters are read, and whether the ad-id one is a number — never a value that is kept), and the channel it came through.
 * Two fixes inside the one number: orders written from a tally Claude pushed (`mcp`) have no tags by nature and are not counted; and the week is split by channel, so «ويب» and «رسائل» are told apart.
 * A third (v7): the ratio is of LANDING-PAGE orders only. The orders that came through a messaging channel are NOT part of it and are not called lost: their attribution is the replies system's, which is not wired yet
 * (the site does not know whether a message came from an ad — some messages do: a messages campaign runs). They are one item of their own, with their count; they are not «organic» either.
 */
const AD_ID = /^\d{6,25}$/;

export type LossPlace = "ads" | "pages" | "oms" | "replies" | "none_expected";
export type LossKey = "macro_not_filled" | "oms_not_mapped" | "link_without_ad_id" | "no_params" | "no_landing" | "messaging_no_ad" | "other";

export interface OrderFacts {
  channel: string;
  method: string;
  adId: string | null;
  lpUrl: string | null;
}

export const LOSS: Record<LossKey, { place: LossPlace; say: string; fix: string }> = {
  macro_not_filled: { place: "ads", say: "رابط الصفحة وصل وفيه «{{ad.id}}» مكتوب حرفياً — ميتا ما بدّلتها برقم الإعلان", fix: "نوع الإعلان أو مكانه ما بيدعم المعاملات الديناميكية، أو الرابط انحط يدوي بلا url_tags — راجع الإعلان بمدير الإعلانات" },
  oms_not_mapped: { place: "oms", say: "عنوان الصفحة فيه رقم الإعلان بس الـOMS ما حفظه كـ ad_id", fix: "الـOMS (أو Pages بجسم الطلب): utm_content لازم يتحوّل attribution.ad_id وبيرجع بـ /orders/attribution" },
  link_without_ad_id: { place: "ads", say: "عنوان الصفحة فيه وسوم بس بلا رقم الإعلان (utm_content)", fix: "رابط الإعلان ناقصه utm_content={{ad.id}} — الإعلانات اللي بينشئها الموقع فيها الوسوم كلها، فهاي إعلانات انعملت من برّا" },
  no_params: { place: "pages", say: "عنوان الصفحة بلا أي وسوم — إعلانات قديمة قبل الوسوم، أو Pages حفظت العنوان بلا الوسوم", fix: "Pages: لازم تقرا الوسوم من أول زيارة، تحفظها 7 أيام، وتبعتها بجسم الطلب بـ attribution" },
  no_landing: { place: "oms", say: "الطلب بلا عنوان صفحة — ما إجا من صفحة هبوط (متجر أو طلب يدوي)", fix: "طلب من برّا صفحات الهبوط: مش مفروض يلزمه إعلان؛ إذا من متجر لازم يبعت attribution" },
  messaging_no_ad: { place: "replies", say: "طلب رسائل بلا رقم إعلان — الشخص حكى مع الصفحة مش من إعلان، أو أول رسالة ما حملت الإحالة", fix: "الردود: لازم تلقط ad_id (مسنجر referral · واتساب source_id + ctwa_clid) وتبعتو مع الطلب للـOMS" },
  other: { place: "none_expected", say: "طلبات بلا رقم إعلان بدون سبب واضح من العنوان", fix: "" },
};

/** The names of the parameters of an address, and the value of the one that holds the ad id (checked, never kept). Anything that is not an address gives nothing. */
function paramsOf(lp: string): { names: Set<string>; adValue: string | null } | null {
  try {
    const u = new URL(lp, "https://landing.invalid");
    const names = new Set([...u.searchParams.keys()].map((k) => k.toLowerCase()));
    return { names, adValue: u.searchParams.get("utm_content") ?? u.searchParams.get("ad_id") };
  } catch {
    return null;
  }
}

/** An order that came through a messaging channel (anything but the landing pages — an unknown word is kept as it is, not guessed). */
export const isMessaging = (channel: string): boolean => channel !== "website";

/** Where ONE order that has no ad id was lost. */
export function lossOf(o: Pick<OrderFacts, "channel" | "lpUrl">): LossKey {
  if (o.channel !== "website") return "messaging_no_ad";
  const lp = o.lpUrl?.trim();
  if (!lp) return "no_landing";
  const p = paramsOf(lp);
  if (!p || p.names.size === 0) return "no_params";
  if (p.adValue !== null && /\{\{|%7B%7B/i.test(p.adValue)) return "macro_not_filled";
  if (p.adValue !== null && AD_ID.test(p.adValue)) return "oms_not_mapped";
  if (p.names.has("utm_source") || p.names.has("utm_campaign") || p.names.has("utm_term") || p.names.has("fbclid")) return "link_without_ad_id";
  return "no_params";
}

export interface ChannelShare {
  channel: string;
  total: number;
  withAdId: number;
  /** % to one decimal; null when there are no orders */
  pct: number | null;
}

/** The orders that came through a messaging channel (WhatsApp · Messenger · Instagram…): counted, never in the ratio, never «lost». `withAdId` is how many of them carry an ad id anyway (information only). */
export interface MessagingOrders {
  total: number;
  withAdId: number;
}

export interface AttributionDiagnosis {
  /** landing-page orders counted: not fake, not made from a pushed tally, not a messaging order */
  total: number;
  withAdId: number;
  pct: number | null;
  /** the week split by channel, biggest first */
  byChannel: ChannelShare[];
  /** the messaging orders, apart from everything above (the replies system carries their attribution) */
  messaging: MessagingOrders;
  /** where the landing-page orders without an ad id were lost, biggest first (counts only) */
  losses: { key: LossKey; place: LossPlace; count: number; say: string; fix: string }[];
}

const pct1 = (n: number, d: number): number | null => (d ? Math.round((n / d) * 1000) / 10 : null);

/** Orders from a tally Claude pushed (`mcp`) carry no tags by nature; they are not part of how well real orders reach their ad. */
export function diagnoseAttribution(orders: readonly OrderFacts[]): AttributionDiagnosis {
  const counted = orders.filter((o) => o.method !== "mcp");
  const withId = (o: OrderFacts) => o.method === "ad_id";
  const messages = counted.filter((o) => isMessaging(o.channel));
  const messaging: MessagingOrders = { total: messages.length, withAdId: messages.filter(withId).length };
  const real = counted.filter((o) => !isMessaging(o.channel));
  const channels = new Map<string, { total: number; withAdId: number }>();
  const lost = new Map<LossKey, number>();
  // the week by channel keeps the messaging channels (information); only the landing-page orders can be «lost»
  for (const o of counted) {
    const c = channels.get(o.channel) ?? { total: 0, withAdId: 0 };
    c.total++;
    if (withId(o)) c.withAdId++;
    else if (!isMessaging(o.channel)) lost.set(lossOf(o), (lost.get(lossOf(o)) ?? 0) + 1);
    channels.set(o.channel, c);
  }
  const withAdId = real.filter(withId).length;
  return {
    total: real.length,
    withAdId,
    pct: pct1(withAdId, real.length),
    messaging,
    byChannel: [...channels.entries()].map(([channel, c]) => ({ channel, total: c.total, withAdId: c.withAdId, pct: pct1(c.withAdId, c.total) })).sort((a, b) => b.total - a.total),
    losses: [...lost.entries()].map(([key, count]) => ({ key, place: LOSS[key].place, count, say: LOSS[key].say, fix: LOSS[key].fix })).sort((a, b) => b.count - a.count),
  };
}

export const CHANNEL_AR: Record<string, string> = { website: "صفحات الهبوط", whatsapp: "واتساب", messenger: "مسنجر", instagram: "إنستغرام" };
export const channelWord = (c: string): string => CHANNEL_AR[c] ?? (c === "website" ? "صفحات الهبوط" : "رسائل");
