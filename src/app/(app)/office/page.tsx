import { cookies } from "next/headers";
import { LegoRoot, mapGoals } from "@/lego";
import { posterVariantFor } from "@/components/ui/world/poster";
import { THEME_COOKIE } from "@/lib/themes/registry";
import { OfficeLive } from "./office-live";
import { LiveRefresh } from "@/components/tasks/live";
import { can } from "@/core/roles";
import { currentCaller, requirePage } from "@/server/auth";
import { selectedCountry } from "@/server/country";
import { listGoals } from "@/server/goals";
import { officeDecisions } from "@/server/inbox";
import { loadOffice } from "@/server/office";
import { loadWorldSnapshot } from "@/server/world-snapshot";
import { readEngineManifest } from "@/server/world-engine";
import { timedPage } from "@/server/timing";

export const metadata = { title: "المكتب" };
export const dynamic = "force-dynamic";

/** How many of the owner's open decisions the office reads (the three at the door are drawn; the sheet of a desk shows the ones of his job). */
const DECISIONS_READ = 24;

/**
 * المكتب (LEGO PARITY · P3-1): THE OFFICE like the mockup (`vOffice` / `officeV2`) — the header with the clock of Amman, the three counters (working · waiting · cut off), the map of the world, «مكتبك» with the decisions
 * at the door, the goals, the agents and the team as stations. The data is what the site already loads (the office, the world snapshot, «بانتظارك», the goals); `mapOffice` turns it into the mockup's shape. Roles and
 * permissions are untouched: the screen is for `work.view`, the buttons that change the team are the owner's. The page follows what is going on by itself (the live answer, the office polling).
 */
async function OfficePage() {
  await requirePage("work.view");
  const me = await currentCaller();
  // T11 · D190: the office reads the same rule as the red number: the header's country, what has no country, and «عام» (under «عام» everything)
  const country = await selectedCountry();
  const [office, door, goals] = await Promise.all([
    loadOffice(),
    me ? officeDecisions(me, country, DECISIONS_READ).catch(() => ({ items: [], count: 0 })) : Promise.resolve({ items: [], count: 0 }),
    listGoals({ country }).catch(() => []),
  ]);
  const owner = !!me && !me.demo && can(me.role, "owner_only");
  const world = await loadWorldSnapshot(new Date(), office).catch(() => null);
  // the picture of the empty office that is in the first HTML: the dark one when the theme cookie says dark (the root layout reads the same cookie), light otherwise
  const poster = posterVariantFor((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <LegoRoot>
      <LiveRefresh />
      <OfficeLive initial={office} world={world} items={door.items} decisionCount={door.count} goals={mapGoals({ goals, now: new Date() })} canEdit={owner} poster={poster} engine={world ? readEngineManifest() : null} />
    </LegoRoot>
  );
}

/** D205: this page's own loads show as `page` in the Server-Timing header */
export default timedPage(OfficePage);
