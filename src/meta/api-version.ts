/**
 * THE GRAPH API VERSION A CALL USES (D192). One place for `MetaClient` and the video upload: the version the call asks for (an explicit option, else `META_API_VERSION` — the site's saved value is laid over
 * that variable by the overlay), checked against the ONE accepted list (`src/core/meta-versions.ts`, D159). On the list: used as it is. Empty: the newest (v27.0). Anything else: the newest is used instead,
 * with ONE warning line per distinct value for the life of the process (a sync makes a client every run — no spam). No error is thrown and nothing stored is changed; the screens that SHOW the configured
 * value (the «اختبر» message, the warning on the «الربط» page) still read the configured value, so they say what is configured, and this says what is used.
 */
import { DEFAULT_API_VERSION, SUPPORTED_VERSIONS, effectiveVersion } from "../core/meta-versions";

const warned = new Set<string>();

/** For tests: forget which values were already warned about. */
export function resetApiVersionWarnings(): void {
  warned.clear();
}

export function resolveApiVersion(explicit?: string | null, warn: (line: string) => void = (l) => console.warn(l)): string {
  const { version, bad } = effectiveVersion(explicit ?? process.env.META_API_VERSION);
  if (bad !== null && !warned.has(bad)) {
    warned.add(bad);
    // the value is whatever someone typed: cut and quoted, so a long or odd one cannot fill or forge a log line
    warn(`[meta] the configured API version ${JSON.stringify(bad.slice(0, 40))} is outside the accepted range (${SUPPORTED_VERSIONS.join(", ")}); using ${DEFAULT_API_VERSION} instead. The stored value was not changed.`);
  }
  return version;
}
