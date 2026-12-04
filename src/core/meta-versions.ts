/**
 * THE META API VERSIONS THE SITE ACCEPTS (T7 · D159) — the ONE place. Pure; nothing here calls Meta. The validator (`checkApiVersion`), the hint on the «الربط» card, the
 * default of every client, the «اختبر الربط» sentence and the tests all read THIS list; adding a new Meta version is ONE line at the top of `META_VERSIONS`.
 *
 * Source: the official Graph API changelog, as verified by the owner's main session (changelog of 3/12/2026; this code never calls Meta to check): newest version v27.0 (released 4/11/2026);
 * Marketing API working versions v27.0 · v26.0 · v25.0; v24.0 expired 6/10/2026. Graph API: v25.0 until 29/7/2028; v26.0 and v27.0 have no expiry date yet.
 * A version is always named `vNN.0`.
 *
 * ORDER MATTERS: newest first. The default is the newest. A version OLDER than the oldest one in the list is expired too (Meta retires its oldest version first,
 * and the first one it retired — v24.0 — is older than everything listed).
 */
export interface MetaVersion {
  version: string;
  /** when Meta released it (d/m/yyyy), if known */
  released?: string;
  /** the date its Graph API support ends (d/m/yyyy); null = Meta has not announced one */
  graphUntil: string | null;
}

export const META_VERSIONS: readonly MetaVersion[] = [
  { version: "v27.0", released: "4/11/2026", graphUntil: null },
  { version: "v26.0", graphUntil: null },
  { version: "v25.0", graphUntil: "29/7/2028" },
];

/** Versions Meta has already switched off, with the day (the Marketing API: the one the site uses). Anything older than the list is expired as well, with no date. */
export const EXPIRED_VERSIONS: Readonly<Record<string, { on: string }>> = {
  "v24.0": { on: "6/10/2026" },
};

export const SUPPORTED_VERSIONS: readonly string[] = META_VERSIONS.map((v) => v.version);
/** What an empty field means: the newest supported version. */
export const DEFAULT_API_VERSION: string = META_VERSIONS[0]!.version;

const major = (v: string): number => Number(/^v(\d{2})\.0$/.exec(v)![1]);
const SHAPE = /^v(\d{2})\.0$/;

/** One line per version, in the owner's words: for the card's hint and the test's sentence. */
export function versionNote(v: MetaVersion, list: readonly MetaVersion[] = META_VERSIONS): string {
  const bits = [v.version === list[0]?.version ? "الأحدث" : null, v.released ? `نزل ${v.released}` : null, v.graphUntil ? `شغّال لحد ${v.graphUntil}` : "ما في تاريخ انتهاء"].filter(Boolean);
  return `${v.version} (${bits.join("، ")})`;
}

/** The text under the field: what is accepted, and what an empty field means. */
export function versionsHint(list: readonly MetaVersion[] = META_VERSIONS): string {
  return `المقبول بس: ${list.map((v) => versionNote(v, list)).join(" · ")}. إذا تركته فاضي الموقع بيستعمل ${list[0]!.version}.`;
}

export type VersionChecked = { ok: true; value: string } | { ok: false; error: string };

/** The check, against a given list (the default is the real one — a test can pass a list with one more line). The error is a sentence for the owner, never a silent refusal. */
export function checkVersionIn(raw: string, list: readonly MetaVersion[] = META_VERSIONS): VersionChecked {
  const v = raw.trim().toLowerCase();
  const names = list.map((x) => x.version);
  const shown = names.join(" · ");
  if (!SHAPE.test(v)) return { ok: false, error: `اكتب الإصدار هيك: ${names[0]} (حرف v، رقمين، نقطة، صفر) — المقبول: ${shown}` };
  if (names.includes(v)) return { ok: true, value: v };
  const known = EXPIRED_VERSIONS[v];
  if (known) return { ok: false, error: `هالإصدار (${v}) انتهى عند ميتا بتاريخ ${known.on} — اختار واحد من: ${shown}` };
  if (major(v) < Math.min(...names.map(major))) return { ok: false, error: `هالإصدار (${v}) انتهى عند ميتا — اختار واحد من: ${shown}` };
  return { ok: false, error: `هالإصدار (${v}) مش بقائمة الإصدارات المدعومة بالموقع (${shown}). إذا ميتا نزّلت إصدار جديد لازم المطوّر يضيفه للقائمة أول` };
}

/** A version that is IN USE (saved, or from the server) but is no longer accepted: a sentence to say beside a test, or null when it is fine. Reads only; changes nothing. */
export function versionWarning(version: string, list: readonly MetaVersion[] = META_VERSIONS): string | null {
  const r = checkVersionIn(version, list);
  return r.ok ? null : r.error;
}

/**
 * The version a call to Meta really uses (D192) — pure. An empty value is the newest supported one (as D159 says). A value on the list is used as it is (trimmed, lower case). Anything else — an expired
 * version (v24.0), a shape that is not a version («abc», «27»), a version the list does not know («v99.0») — falls back to the newest supported one and is named in `bad`, so the caller can say so ONCE.
 * It never throws and never changes what is stored: the stored value and the saving rules (`checkVersionIn`) are untouched.
 */
export function effectiveVersion(raw: string | null | undefined, list: readonly MetaVersion[] = META_VERSIONS): { version: string; bad: string | null } {
  const newest = list[0]!.version;
  const v = (raw ?? "").trim();
  if (!v) return { version: newest, bad: null };
  const checked = checkVersionIn(v, list);
  return checked.ok ? { version: checked.value, bad: null } : { version: newest, bad: v };
}
