"use client";

import { usePathname } from "next/navigation";
import { Tabs } from "@/components/ui/tabs";
import { ALL_PLACES, INBOX_TABS, type PlaceKey } from "@/lib/nav";
import { useInboxCount } from "./shell-context";

/** The tabs of a place (from src/lib/nav.ts), as links under the page header; the place's layout puts it first. «بانتظار قرارك» (the decisions list) carries the open count. */
export function PlaceTabs({ place, only }: { place: PlaceKey | "inbox"; /** the tabs this person may open (the server asked `canOpenPath`): a tab that would answer «مش من صلاحياتك» is not drawn */ only?: readonly string[] }) {
  usePathname();
  const inbox = useInboxCount();
  const all = place === "inbox" ? INBOX_TABS : (ALL_PLACES.find((x) => x.key === place)?.tabs ?? []);
  const tabs = only ? all.filter((t) => only.includes(t.href)) : all;
  if (tabs.length < 2) return null;
  const items = tabs.map((t) => ({ href: t.href, label: t.label, count: place === "inbox" && t.href === "/inbox" ? inbox : null }));
  return <Tabs items={items} label={place === "inbox" ? "بانتظارك" : (ALL_PLACES.find((x) => x.key === place)?.title ?? "")} className="mb-4" />;
}
