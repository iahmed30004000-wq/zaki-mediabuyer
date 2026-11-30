import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { NoAccess } from "@/components/shell/no-access";
import { Sidebar } from "@/components/shell/sidebar";
import { BottomNav } from "@/components/shell/bottom-nav";
import { PageHeader } from "@/components/shell/page-header";
import { CommandPalette } from "@/components/shell/command-palette";
import { Consultant } from "@/components/shell/consultant";
import { PeopleProvider } from "@/components/shell/people-context";
import { ShellProvider } from "@/components/shell/shell-context";
import { EditPanel } from "@/components/customize/edit-panel";
import { ApprovalRinger } from "@/components/approvals/approval-ringer";
import { PushRefresh } from "@/components/shell/push-refresh";
import { MissionProvider } from "@/components/mb/mission";
import { ROLE_PLACES, ROLE_START, canOpenPath, can, capabilitiesOf, hasHome } from "@/core/roles";
import { isDemo } from "@/core/readiness";
import { countWaiting } from "@/lib/inbox-count";
import { currentCaller } from "@/server/auth";
import { loadDirectory } from "@/server/directory";
import { db } from "@/server/db";

/** The ad accounts the full stop can be aimed at: the REAL ones (never the demo list). In the demo the list is empty — «كل الحسابات» only. */
async function loadStopAccounts(): Promise<{ id: string; name: string }[]> {
  if (isDemo(process.env)) return [];
  const rows = await db.adAccount.findMany({ select: { metaId: true, name: true }, orderBy: { name: "asc" } }).catch(() => []);
  return rows.map((a) => ({ id: a.metaId, name: a.name }));
}

/** Every screen: the side menu (desktop) or the bottom bar (phone), the page header, and ONE line when the site is on the demo data. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await currentCaller();
  // a person who is not signed in goes to the door
  if (!me) redirect("/login");
  const [inbox, directory, accounts] = await Promise.all([countWaiting(me), loadDirectory().catch(() => []), loadStopAccounts()]);
  // a role sees only its own places (docs/rebuild/05-permissions.md §3): the bar hides the rest, and an address that is not theirs answers «هالصفحة مش من صلاحياتك»
  const path = (await headers()).get("x-pathname") ?? "/";
  if (me && path === "/office" && !hasHome(me.role)) redirect(ROLE_START[me.role]);
  const body = me && !canOpenPath(me.role, path) ? <NoAccess home={ROLE_START[me.role]} /> : children;
  // the boards and fields of the team's tasks are the owner's to change, signed in: with sign-in switched off nothing can be saved, so nothing is offered
  const canEdit = !!me && !me.demo && can(me.role, "owner_only");
  return (
    <MissionProvider>
      <PeopleProvider people={directory.map((d) => ({ key: d.key, label: d.name }))}>
      <ShellProvider canEdit={canEdit} inbox={inbox} places={me ? ROLE_PLACES[me.role] : undefined} settings={!me || can(me.role, "settings.view")} caps={me ? capabilitiesOf(me.role) : undefined} stopAccounts={accounts}>
        <div className="flex min-h-dvh">
          <Sidebar />
          <div className="min-w-0 flex-1">
            <PageHeader />
            {isDemo(process.env) ? (
              <p role="status" className="border-b border-warn/30 bg-warn/10 px-4 py-1.5 text-center text-sm font-semibold text-warn">
                وضع تجريبي — الأرقام أمثلة
              </p>
            ) : null}
            <main className="mx-auto max-w-[1180px] px-4 pb-28 pt-4 md:px-6 md:pb-12">{body}</main>
          </div>
        </div>
        {!me || can(me.role, "assistant.use") ? <Consultant /> : null}
        <CommandPalette />
        <ApprovalRinger />
        <PushRefresh />
        <BottomNav />
        <EditPanel />
      </ShellProvider>
      </PeopleProvider>
    </MissionProvider>
  );
}
