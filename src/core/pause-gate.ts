/**
 * «الإيقاف لكل حساب» (step 13) — what the site does with a verdict that says «this should stop», per ad account. Pure: no database, no clock.
 *
 *   «تلقائي» (every account starts here = today's written rule): the site pauses a losing ad by itself, through a ChangeSet, and tells the owner.
 *   «يدوي»: the site touches nothing. A red alarm on the home and a red line on the object in the ads manager with the button «وقّف».
 *   Whatever the account's choice: a verdict that would stop the LAST active ad of an ad set, a whole ad set, a whole campaign or a product's ads
 *   never pauses by itself. It opens ONE request for the owner (the numbers that crossed the limit, what waiting costs) and pauses only after he
 *   approves on the site — as his own stop, at once. The hourly safety of the account (the day's cap, a spend spike) is NOT in this file: it stays automatic.
 */
export type PauseMode = "auto" | "manual";
export const PAUSE_AR: Record<PauseMode, string> = { auto: "تلقائي", manual: "يدوي" };

/** How much of Meta's tree a stop would take down. «ad» is one ad of an ad set that keeps others running. */
export type StopScope = "ad" | "last_ad" | "adset" | "campaign" | "product" | "round_cap";

export const SCOPE_AR: Record<Exclude<StopScope, "ad">, string> = {
  last_ad: "آخر إعلان شغّال بمجموعته",
  adset: "المجموعة كلها",
  campaign: "الحملة كلها",
  product: "كل إعلانات المنتج",
  round_cap: "وصلت حد أوقاف الجولة",
};

/** The saved choices: only «يدوي» is stored, so an account with nothing saved is «تلقائي» (today's rule). Anything unreadable is «تلقائي» too — never a silent «يدوي». */
export function parsePauseModes(raw: unknown): Record<string, PauseMode> {
  const out: Record<string, PauseMode> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) if (v === "manual" && /^[A-Za-z0-9_]{3,64}$/.test(id)) out[id] = "manual";
  return out;
}

export const pauseModeOf = (modes: Record<string, PauseMode>, accountMetaId: string | null): PauseMode => (accountMetaId && modes[accountMetaId] === "manual" ? "manual" : "auto");

export type Route = "propose" | "request" | "alarm";

/**
 * What the night round does with one verdict.
 *  - a budget cut is not a pause: it goes as it always has;
 *  - «يدوي»: an alarm and nothing else (a stop of any size is the owner's own);
 *  - «تلقائي»: one ad of several → the site pauses it; anything bigger → a request, never a pause.
 */
export function routeOf(mode: PauseMode, d: { action: "pause" | "reduce"; scope?: StopScope }): Route {
  if (d.action !== "pause") return "propose";
  if (mode === "manual") return "alarm";
  // only an explicit «one ad of several» is the site's own to pause; a verdict with no scope is asked, never assumed
  return d.scope === "ad" ? "propose" : "request";
}

/** The scope of an ad's verdict: the last active ad of its ad set; and if that ad set is the last active one of its campaign, the whole campaign. */
export function adScope(activeAdsInSet: number, activeSetsInCampaign: number): StopScope {
  if (activeAdsInSet > 1) return "ad";
  return activeSetsInCampaign > 1 ? "last_ad" : "campaign";
}
/** The scope of an ad set's pause: the whole ad set, or the whole campaign when it is the campaign's last active ad set. */
export const adSetScope = (activeSetsInCampaign: number): StopScope => (activeSetsInCampaign > 1 ? "adset" : "campaign");

/** One request per target, rule and Amman day: the same round again, or tomorrow's round while he has not answered, finds it. */
export function requestRef(level: string, targetId: string, rule: string, day: string): string {
  return `pause:${level}:${targetId}:${rule}:${day}`.slice(0, 80);
}
export function parseRequestRef(ref: string | null | undefined): { level: "ad" | "adset" | "campaign" | "product"; targetId: string; rule: string; day: string } | null {
  const m = /^pause:(ad|adset|campaign|product):([^:]+):([a-z_]+):(\d{4}-\d{2}-\d{2})$/.exec(ref ?? "");
  return m ? { level: m[1] as "ad" | "adset" | "campaign" | "product", targetId: m[2]!, rule: m[3]!, day: m[4]! } : null;
}
export const PAUSE_REQUEST_KIND = "pause_request";

/** What waiting costs, in the owner's words: until he answers the object keeps spending, and the account's daily cap is said — or its absence, in red. */
export function waitCost(dailyCap: number | null, unit = "$"): { text: string; danger: boolean } {
  const base = "لحد ما تجاوب الإعلان بيضل يصرف.";
  if (dailyCap && dailyCap > 0) return { text: `${base} سقف الحساب اليومي ${dailyCap}${unit}.`, danger: false };
  return { text: `${base} ما في سقف مكتوب لهالحساب.`, danger: true };
}

/** The request's title and text for one verdict. */
export function requestWords(d: { scope: Exclude<StopScope, "ad">; name: string; sentence: string }, cost: { text: string }): { title: string; why: string } {
  return { title: `وقّف ${d.name}؟ (${SCOPE_AR[d.scope]})`.slice(0, 160), why: `${d.sentence} ${cost.text}`.slice(0, 400) };
}

/** The one notice of a round for one account (never one per request). */
export function roundNotice(count: number, accountName: string): { title: string; body: string } {
  return count === 1
    ? { title: `بانتظار قرارك: وقف واحد على ${accountName}`, body: "الموقع ما بيوقّف لحالو هالنوع من الإيقاف (آخر إعلان، مجموعة كاملة، أو بعد حد الجولة). افتح القرار — الموافقة من الموقع بس." }
    : { title: `بانتظار قرارك: ${count} حالات وقف على ${accountName}`, body: "الموقع ما بيوقّف لحالو هالنوع من الإيقاف (آخر إعلان، مجموعة كاملة، أو بعد حد الجولة). افتحهم من «بانتظارك» — الموافقة من الموقع بس." };
}

/** The red line for a manual account, and the one a request leaves on a row. */
/** One red notice for a round on a manual account (never one per ad). */
export const manualRoundText = (count: number, accountName: string): string => (count === 1 ? `في إعلان بيخسّرك على ${accountName} والحساب «يدوي»: الموقع ما بيوقّفو لحاله، وقّفو إنت.` : `في ${count} إعلانات بتخسّرك على ${accountName} والحساب «يدوي»: الموقع ما بيوقّفها لحاله، وقّفها إنت.`);
export const manualAlarmText = (sentence: string): string => `${sentence} الحساب «يدوي»: الموقع ما بيوقّف لحاله، وقّفو إنت.`;
export const MANUAL_ALARM_KIND = "pause.manual";
