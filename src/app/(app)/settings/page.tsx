import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { GeneralTag } from "@/components/settings/general-strip";
import { HashRedirect } from "@/components/settings/hash-redirect";
import { DesktopApp } from "@/components/settings/desktop-app";
import { AppDevices, type DeviceView } from "@/components/settings/app-devices";
import { listAppDevices } from "@/server/app-sign-in";
import { GENERAL_WORDS } from "@/core/country-scope";
import { settingsGroups, type SettingsPage } from "@/lib/settings-nav";
import { canOpenPath } from "@/core/roles";
import { currentCaller, requirePage } from "@/server/auth";
import { loadReadiness } from "@/lib/readiness-view";

export const metadata = { title: "الإعدادات" };
export const dynamic = "force-dynamic";

/**
 * الإعدادات: six lines, each a page (docs/rebuild/02-structure.md §3.7). Nothing is edited here. The long page of the older versions is gone; its old
 * `#anchors` (an alert, a message, a bookmark) are sent to the new address by `HashRedirect`.
 */
export default async function SettingsPage() {
  await requirePage("settings.view");
  const me = await currentCaller();
  const readiness = await loadReadiness().catch(() => null);
  const linked = readiness ? readiness.rows.filter((r) => r.linked && !r.broken).length : null;
  const groups = settingsGroups();
  // «الأجهزة»: the programs of this person that signed in through the browser (nothing is drawn when there are none)
  const now = Date.now();
  const devices: DeviceView[] = me && !me.demo ? (await listAppDevices(me.id).catch(() => [])).map((d) => ({ id: d.id, label: d.label, idleMin: (now - d.lastSeenAt.getTime()) / 60_000, sinceDays: Math.floor((now - d.createdAt.getTime()) / 86_400_000), current: d.id === me.deviceId })) : [];
  const row = (p: SettingsPage) => (
    <li key={p.href}>
      <Link href={p.href} className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-surface-2">
        <span className="min-w-0 flex-1">
          <span className="block text-base font-extrabold text-fg">{p.title}</span>
          <span className="block text-sm text-fg-muted">{p.line}</span>
        </span>
        {p.href === "/settings/connections" && readiness && linked !== null ? <span className="shrink-0 text-sm font-bold text-fg-muted">{linked} من {readiness.rows.length} مربوطين</span> : null}
        <ChevronLeft className="size-5 shrink-0 text-fg-muted" aria-hidden />
      </Link>
    </li>
  );
  const allowed = (p: SettingsPage) => !me || canOpenPath(me.role, p.href);
  const general = groups.general.filter(allowed);
  const rest = groups.rest.filter(allowed);
  return (
    <div data-tour="groups" className="space-y-5">
      <HashRedirect />
      <DesktopApp />
      <AppDevices devices={devices} />
      {general.length ? (
        <section className="space-y-2" aria-label={GENERAL_WORDS}>
          <div data-tour="general" className="flex flex-wrap items-center gap-2">
            <GeneralTag />
            <p className="text-base text-fg-muted">لكل البلدان مع بعض: البلد اللي بالهيدر ما بيغيّر شي فيها</p>
          </div>
          <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-surface-1">
            {general.map(row)}
          </ul>
        </section>
      ) : null}
      {rest.length ? (
        <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-surface-1">{rest.map(row)}</ul>
      ) : null}
    </div>
  );
}
