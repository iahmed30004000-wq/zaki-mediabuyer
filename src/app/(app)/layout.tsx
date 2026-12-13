import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { NoAccess } from "@/components/shell/no-access";
import { LazyCommandPalette, LazyConsultant, LazyEditPanel } from "@/components/shell/lazy-shell";
import { PeopleProvider } from "@/components/shell/people-context";
import { ShellProvider } from "@/components/shell/shell-context";
import { ApprovalRinger } from "@/components/approvals/approval-ringer";
import { PushRefresh } from "@/components/shell/push-refresh";
import { TourListener } from "@/components/shell/page-help";
import { KillSwitch } from "@/components/mb/kill-switch";
import { MissionProvider } from "@/components/mb/mission";
import { LegoShell } from "@/lego/shell";
import { ROLE_AR, ROLE_PLACES, ROLE_START, canOpenPath, can, capabilitiesOf, hasHome } from "@/core/roles";
import { isDemo } from "@/core/readiness";
import { countWaitingHome } from "@/server/dash-snapshot";
import { currentCaller } from "@/server/auth";
import { loadDirectory } from "@/server/directory";
import { CountrySwitcher } from "@/components/shell/country-switcher";
import { countryChoices, selectedCountry } from "@/server/country";
import { db } from "@/server/db";
import { timed } from "@/server/timing";

/** The ad accounts the full stop can be aimed at: the REAL ones (never the demo list). In the demo the list is empty — «كل الحسابات» only. */
async function loadStopAccounts(): Promise<{ id: string; name: string }[]> {
  if (isDemo(process.env)) return [];
  const rows = await db.adAccount.findMany({ select: { metaId: true, name: true }, orderBy: { name: "asc" } }).catch(() => []);
  return rows.map((a) => ({ id: a.metaId, name: a.name }));
}

/** Every screen: the header, the bottom bar (phone) or the side bar (desktop) in the mockup's own classes (src/lego/shell), the page, and ONE line when the site is on the demo data. */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  // D205: the shell's own time is one of the parts of the Server-Timing header
  return timed("layout", () => Shell({ children }));
}

async function Shell({ children }: { children: React.ReactNode }) {
  // D201: everything the header needs that does not depend on WHO is calling starts at once, beside the session read — they used to wait for it, one after the other
  const started = { directory: loadDirectory().catch(() => []), accounts: loadStopAccounts(), countries: countryChoices(), country: selectedCountry() };
  const me = await currentCaller();
  // a person who is not signed in goes to the door
  if (!me) redirect("/login");
  const country = await started.country;
  // T11 · D185: the red number follows the header's country (and always adds what has no country)
  const [inbox, directory, accounts, countries] = await Promise.all([countWaitingHome(me, country), started.directory, started.accounts, started.countries]);
  // a role sees only its own places (docs/rebuild/05-permissions.md §3): the bar hides the rest, and an address that is not theirs answers «هالصفحة مش من صلاحياتك»
  const path = (await headers()).get("x-pathname") ?? "/";
  if (me && path === "/office" && !hasHome(me.role)) redirect(ROLE_START[me.role]);
  const body = me && !canOpenPath(me.role, path) ? <NoAccess home={ROLE_START[me.role]} /> : children;
  // the boards and fields of the team's tasks are the owner's to change, signed in: with sign-in switched off nothing can be saved, so nothing is offered
  const canEdit = !!me && !me.demo && can(me.role, "owner_only");
  return (
    <MissionProvider>
      <PeopleProvider people={directory.map((d) => ({ key: d.key, label: d.name }))}>
      <ShellProvider canEdit={canEdit} inbox={inbox} places={me ? ROLE_PLACES[me.role] : undefined} role={me ? me.role : null} settings={!me || can(me.role, "settings.view")} caps={me ? capabilitiesOf(me.role) : undefined} stopAccounts={accounts}>
        <LegoShell
          data={{ places: ROLE_PLACES[me.role], role: me.role, inbox, caps: capabilitiesOf(me.role), settings: can(me.role, "settings.view"), signedIn: !me.demo, roleLabel: ROLE_AR[me.role] }}
          country={<CountrySwitcher options={countries} initial={country} />}
          stop={can(me.role, "ads.pause") ? <KillSwitch compact accounts={accounts} /> : null}
          banner={
            <>
              {isDemo(process.env) ? (
                <p role="status" className="border-b border-warn/30 bg-warn/10 px-4 py-1.5 text-center text-sm font-semibold text-warn">
                  وضع تجريبي — الأرقام أمثلة
                </p>
              ) : null}
              {can(me.role, "inbox.view") ? <ApprovalRinger /> : null}
            </>
          }
        >
          {body}
        </LegoShell>
        {!me || can(me.role, "assistant.use") ? <LazyConsultant /> : null}
        <LazyCommandPalette />
        <PushRefresh />
        <TourListener />
        <LazyEditPanel />
      </ShellProvider>
      </PeopleProvider>
    </MissionProvider>
  );
}
