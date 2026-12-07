import { ModeSwitch } from "@/components/home/mode-switch";
import { ModeSettings } from "@/components/settings/mode-settings";
import { NotificationsPanel } from "@/components/settings/notifications-panel";
import { FoldCard } from "@/components/settings/fold-card";
import { RingSettingsCard } from "@/components/settings/ring-settings";
import { TelegramTopicsPanel } from "@/components/settings/telegram-topics-panel";
import { topicRows } from "@/core/telegram-topics";
import { lastDeliveries, loadBook } from "@/server/topics";
import { fcmFromEnv, firebaseMissing } from "@/adapters/fcm";
import { projectProblem } from "@/core/push-advice";
import { agoWords } from "@/core/bell";
import { normalizeRing } from "@/core/ring";
import { getSetting } from "@/server/settings";
import { isDemo } from "@/core/readiness";
import { can } from "@/core/roles";
import { loadWorkflowCards } from "@/lib/workflow-view";
import { currentCaller, requirePage } from "@/server/auth";
import { currentMode } from "@/server/mode";
import { loadNotifyStatus } from "@/server/notifications";
import { audienceOfUser, getPrefs, listDevices } from "@/server/push-devices";

export const metadata = { title: "الإشعارات" };
export const dynamic = "force-dynamic";

/**
 * الإعدادات ← الإشعارات (docs/rebuild-v6/05-notify.md §4; and, from T9 · D168, «تيليجرام: وين بتروح كل رسالة» — the numbers of the groups and topics): what rings, what is silent and what stays in the bell — per kind of notice; this phone and the other phones with «شيله»; a test;
 * and the awake / asleep switch with its schedule (moved here from «القواعد»). With Firebase not set up it says what is missing and what still works.
 */
export default async function NotificationsPage() {
  await requirePage("settings.view");
  const me = await currentCaller();
  if (!me) return null;
  const demo = isDemo(process.env) || me.demo;
  const now = new Date();
  // the demo has no database: its switch and night list are not shown (nothing real to set)
  const [mode, wf, prefs, devices, status] = await Promise.all([
    demo ? Promise.resolve(null) : currentMode(),
    demo ? Promise.resolve(null) : loadWorkflowCards(),
    demo ? Promise.resolve({}) : getPrefs(me.id),
    demo ? Promise.resolve([]) : listDevices(me.id),
    demo ? Promise.resolve({ waiting: 0, held: 0, gaveUp: 0 }) : audienceOfUser(me).then((a) => (a ? loadNotifyStatus(a, now) : { waiting: 0, held: 0, gaveUp: 0 })),
  ]);
  // T9 · D168: where each kind of message goes on Telegram — the owner's alone (the numbers are his to write)
  const owner = can(me.role, "owner_only") && !me.demo && !demo;
  const book = owner ? await loadBook() : null;
  const last = owner ? await lastDeliveries().catch(() => ({})) : {};
  const rows = book ? topicRows(book) : [];
  const ring = owner ? normalizeRing(await getSetting("notify.ring")) : null;
  return (
    <div className="space-y-4">
      <NotificationsPanel
        prefs={prefs}
        devices={devices.map((d) => ({ id: d.id, label: d.label, platform: d.platform, seen: d.lastSeenAt ? agoWords((now.getTime() - new Date(d.lastSeenAt).getTime()) / 60_000) : "لسا", failure: d.lastError }))}
        missing={demo ? firebaseMissing({}) : firebaseMissing()}
        problem={demo ? null : projectProblem(process.env, fcmFromEnv()?.account.project_id)}
        canLink={can(me.role, "owner_only")}
        waiting={status.waiting}
        held={status.held}
        gaveUp={status.gaveUp}
        demo={demo}
      />
      {ring ? (
        <FoldCard id="ring" title="الرنّة الأحمر" summary={`بيرجع يرنّ كل ${ring.everyMin} دقيقة، ${ring.times} مرات، لحد ما تفتحه`}>
          <RingSettingsCard initial={ring} demo={false} />
        </FoldCard>
      ) : null}
      {book ? (
        <FoldCard id="telegram" title="تيليجرام: وين بتروح كل رسالة" summary={`${rows.filter((t) => t.gap === null).length} من ${rows.length} توبيك جاهز`}>
          <TelegramTopicsPanel book={book} last={last} nowIso={now.toISOString()} demo={false} />
        </FoldCard>
      ) : null}
      {mode && wf ? (
        <section id="mode" className="scroll-mt-24 space-y-3">
          <h2 className="text-base font-extrabold text-fg">صاحي ونايم</h2>
          <p className="text-sm text-fg-muted">جدول الليل، وشو بيشتغل وإنت نايم، وشو بيصحّيك.</p>
          <ModeSwitch initial={{ mode: mode.mode, since: mode.since, schedule: mode.schedule }} demo={demo} />
          <ModeSettings schedule={mode.schedule} night={mode.nightPermissions} wakeKinds={mode.wakeKinds} workflows={wf.cards.map((c) => ({ key: c.key, name: c.name }))} demo={demo} />
        </section>
      ) : null}
    </div>
  );
}
