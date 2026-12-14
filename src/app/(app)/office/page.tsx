import { cookies } from "next/headers";
import { LegoRoot, mapGoals } from "@/lego";
import { posterVariantFor } from "@/components/ui/world/poster";
import { THEME_COOKIE } from "@/lib/themes/registry";
import { OfficeHome } from "@/components/home/office-home";
import { OfficeLive } from "./office-live";
import { LiveRefresh } from "@/components/tasks/live";
import { can } from "@/core/roles";
import { currentCaller, requirePage } from "@/server/auth";
import { selectedCountry } from "@/server/country";
import { loadOfficeBundle } from "@/server/office-bundle";
import { readEngineManifest } from "@/server/world-engine";

export const metadata = { title: "الرئيسية" };
export const dynamic = "force-dynamic";

/**
 * المكتب (LEGO PARITY · P3-1): THE OFFICE like the mockup (`vOffice` / `officeV2`) — the header with the clock of Amman, the three counters (working · waiting · cut off), the map of the world, «مكتبك» with the decisions
 * at the door, the goals, the agents and the team as stations. The data is what the site already loads (the office, the world snapshot, «بانتظارك», the goals); `mapOffice` turns it into the mockup's shape. Roles and
 * permissions are untouched: the screen is for `work.view`, the buttons that change the team are the owner's. The page follows what is going on by itself (the live answer, the office polling).
 */
export default async function OfficePage({ searchParams: searchParamsP }: { searchParams: Promise<{ p?: string; from?: string; to?: string }> }) {
  await requirePage("work.view");
  const me = await currentCaller();
  // T11 · D190: the office reads the same rule as the red number: the header's country, what has no country, and «عام» (under «عام» everything)
  const country = await selectedCountry();
  const { office, world, door, goals } = await loadOfficeBundle(me, country);
  const owner = !!me && !me.demo && can(me.role, "owner_only");
  // the picture of the empty office that is in the first HTML: the dark one when the theme cookie says dark (the root layout reads the same cookie), light otherwise
  const poster = posterVariantFor((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <LegoRoot>
      <LiveRefresh />
      <OfficeLive top={<OfficeHome items={door.items} count={door.count} team={await searchParamsP} />} initial={office} world={world} items={door.items} decisionCount={door.count} goals={mapGoals({ goals, now: new Date() })} canEdit={owner} poster={poster} engine={world ? readEngineManifest() : null} />
    </LegoRoot>
  );
}
