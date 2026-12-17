"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Select } from "@/components/ui/input";
import { callJson } from "@/lib/call";
import { COUNTRY_COOKIE, COUNTRY_COOKIE_AGE, chooseCountry, type CountryOption } from "@/core/country-scope";

/**
 * «البلد» (T11 · D178): the ONE country filter of the whole site, in the header. The choice is remembered (the cookie `mb_country`) and a `?country=` in the address beats it; the first time it is Syria. The old «السوق» of the
 * numbers is this same choice (a market code is a country code), and «عام» there means every market. It is not a place in the bar and not a tab.
 */
export function CountrySwitcher({ options, initial }: { options: CountryOption[]; /** what the server chose for this request */ initial: string }) {
  const router = useRouter();
  const path = usePathname() ?? "/";
  const params = useSearchParams();
  const now = chooseCountry({ country: params?.get("country"), market: params?.get("market"), cookie: initial }, options);
  const go = async (next: string) => {
    try {
      document.cookie = `${COUNTRY_COOKIE}=${next}; path=/; max-age=${COUNTRY_COOKIE_AGE}; samesite=lax`;
    } catch {
      // a browser that blocks cookies still gets the address
    }
    // D359: the server keeps the choice too, so the phone and the app open on the same country (a failure leaves the cookie, which still works on this device)
    // it is awaited: the page that comes back reads it before the cookie, so it must be written first
    const saved = await callJson("/api/me/country", { method: "PUT", body: { country: next } });
    // the address no longer carries an old choice (the cookie is the choice now); what else is in it stays
    const q = new URLSearchParams(params?.toString() ?? "");
    q.delete("country");
    q.delete("market");
    // the server could not keep it: this one trip carries the choice in the address, so the screen does not flip back to the old one
    if (!saved.ok) q.set("country", next);
    const query = q.toString();
    router.replace(query ? `${path}?${query}` : path, { scroll: false });
    router.refresh();
  };
  return (
    <Select aria-label="البلد" value={now} onChange={(e) => void go(e.target.value)} className="h-11 w-auto min-w-[5.5rem] max-w-[8rem]" data-tour="country">
      {options.map((o) => (
        <option key={o.key} value={o.key}>
          {o.label}
        </option>
      ))}
    </Select>
  );
}

