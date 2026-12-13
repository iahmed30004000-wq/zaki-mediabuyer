"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import type { RoleKey } from "@/core/roles";
import { barFor, morePlacesFor, placeOf, placesFor, type Place } from "@/lib/nav";

/** What the layout tells the shell about the person (read on the server, plain values): the role's places, the number waiting, the capabilities, whether the settings and the sign-out are theirs. */
export interface ShellData {
  /** the places of this role's bar (`ROLE_PLACES`) */
  places: readonly string[];
  /** the role: when given, the bar is built from its permissions (`barFor`: only places its role may open); without it, from `places` alone */
  role?: RoleKey | null;
  /** how many decisions wait for the owner */
  inbox: number;
  /** the capabilities of the role; null = the demo owner (everything) */
  caps: readonly string[] | null;
  /** may open the settings */
  settings: boolean;
  /** a real person is signed in (not the demo owner): only then is «تسجيل الخروج» offered */
  signedIn: boolean;
  /** the role's name for the menu, or null */
  roleLabel: string | null;
}

const Ctx = createContext<ShellData | null>(null);

export function ShellDataProvider({ value, children }: { value: ShellData; children: ReactNode }) {
  const v = useMemo(() => value, [value]);
  return <Ctx.Provider value={v}>{children}</Ctx.Provider>;
}

export function useShellData(): ShellData {
  const v = useContext(Ctx);
  if (!v) throw new Error("useShellData: no ShellDataProvider above");
  return v;
}

/** The places of every day this role's bar has (in the bar's order), the places of «المزيد» it is given (المهام · القواعد), and whether the settings are open to it. */
export function useMyPlaces(): { places: readonly Place[]; more: readonly Place[]; settings: boolean } {
  const { places, settings, role } = useShellData();
  if (role) return { ...barFor(role), settings };
  return { places: placesFor(places), more: morePlacesFor(places), settings };
}

/** Does this person's role hold the capability? (No role known = the demo owner: yes.) */
export function useCan(capability: string): boolean {
  const { caps } = useShellData();
  return caps === null || caps.includes(capability);
}

/** Where the person is: a place, the decisions list or the settings. */
export function useCurrentPlace() {
  const pathname = usePathname() ?? "/";
  const here = placeOf(pathname);
  return { key: here.key, label: here.label, title: here.title, question: here.question, href: here.href };
}
