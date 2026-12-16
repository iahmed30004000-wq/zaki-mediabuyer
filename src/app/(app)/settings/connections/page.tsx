import { FoldCard } from "@/components/settings/fold-card";
import { AiStaffNames } from "@/components/settings/ai-staff-names";
import { AnthropicLink } from "@/components/settings/anthropic-link";
import { ClaudeCap } from "@/components/settings/claude-cap";
import { ClaudeLink } from "@/components/settings/claude-link";
import { MuseLink } from "@/components/settings/muse-link";
import { ConnectionsPanel, type SystemExtras } from "@/components/settings/connections-panel";
import { CouriersPanel } from "@/components/settings/couriers-panel";
import { ReachPanel } from "@/components/settings/reach-panel";
import { RoutinePanel } from "@/components/settings/routine-panel";
import { QuietAccounts } from "@/components/settings/quiet-accounts";
import { SheetFiles } from "@/components/settings/sheet-files";
import { StudioLink } from "@/components/settings/studio-link";
import { CommandLink } from "@/components/settings/command-link";
import { WorkspaceSetup } from "@/components/settings/workspace-setup";
import { ReadinessPanel } from "@/components/setup/readiness-panel";
import { isDemo } from "@/core/readiness";
import { museExamples } from "@/core/agent-test";
import { loadReadiness } from "@/lib/readiness-view";
import { requirePage } from "@/server/auth";
import { appOrigin } from "@/server/env";
import { loadSheetFiles } from "@/server/sheet-files";
import { getSetting } from "@/server/settings";
import { loadSelfRunCap } from "@/server/self-run-cap";
import { SELF_RUN_TOKEN_CAP } from "@/core/job-card";
import { SelfRunCap } from "@/components/settings/self-run-cap";

export const metadata = { title: "الربط" };
export const dynamic = "force-dynamic";

/**
 * الإعدادات ← الربط (للمالك بس): سطر واحد («9 من 19 مربوطين») وفلتر، وبعدها الأنظمة كل واحد بسطر مطوي: «أساسي» أول و«اختياري» مطوية تحته، والناقص أول بكل مجموعة. المفتاح بينكتب مرة وما بيرجع،
 * وزر «احفظ» واحد لكل نظام. اللي كان بطاقة لحاله صار جوّا نظامه: منفّذ Claude والورك سبيس بـ«خيارات إضافية» عنده. والباقي (جاهزية الربط، ربط Claude والاستوديو وميوز، الوصلات، شركات الشحن) مطوي تحت «ربط متقدّم».
 * A value saved here wins over the server's; delete it and the server's comes back (D62). How a value is saved, sealed and tested is unchanged.
 */
export default async function ConnectionsPage() {
  await requirePage("owner_only");
  const demo = isDemo(process.env);
  const readiness = await loadReadiness();
  const [sheetFiles, selfRunCap, sheetsOff] = await Promise.all([loadSheetFiles(), demo ? SELF_RUN_TOKEN_CAP : loadSelfRunCap(), getSetting("sheets.off")]);
  // what used to be cards of their own, now inside their system's «خيارات إضافية»
  const extras: SystemExtras = demo
    ? {}
    : {
        meta: { label: "حسابات معطّلة من زمان", node: <QuietAccounts /> },
        routine: { label: "حالة التشغيل", node: <RoutinePanel /> },
        workspace: { label: "الأشخاص والأعمدة", node: <WorkspaceSetup /> },
      };
  return (
    <div className="space-y-4">
      <ConnectionsPanel extras={extras} />
      <FoldCard id="advanced" title="ربط متقدّم" summary="جاهزية الربط، ربط Claude والاستوديو وميوز، وصلات الوكلاء، شركات الشحن">
        <FoldCard id="readiness" title="جاهزية الربط" summary="آخر نداء حقيقي لكل رابط، وشو ناقص بالضبط">
          <ReadinessPanel data={readiness} />
        </FoldCard>
        <FoldCard id="sheets" title="ملفات الشيت" summary="اسم ورابط كل ملف شيت، واللي بتختار منو المهمة وين تكتب نتيجتها">
          <SheetFiles files={sheetFiles} demo={demo} off={sheetsOff === true} />
        </FoldCard>
        <FoldCard id="claude" title="ربط Claude" summary="مفتاح المساعد، وتوكن الموصّل اللي بيستعمله Claude، وحد الشغلات اللي بتشتغل لحالها">
          <div className="space-y-3">
            <AnthropicLink />
            <AiStaffNames />
            <ClaudeLink mock={demo} />
            {demo ? null : <ClaudeCap />}
            <SelfRunCap cap={selfRunCap} demo={demo} />
          </div>
        </FoldCard>
        {demo ? null : (
          <FoldCard id="muse" title="ربط ميوز" summary="مفتاح لميوز، وكيف يسجّل أول كل مهمة وآخرها، وجرّب الاتصال">
            <MuseLink examples={museExamples(appOrigin())} />
          </FoldCard>
        )}
        {demo ? null : (
          <FoldCard id="reach" title="وصلات الوكلاء" summary="كل وكيل ووين بيوصل (ok · limited · cut)">
            <ReachPanel />
          </FoldCard>
        )}
        <FoldCard id="studio" title="ربط الاستوديو" summary="توكن للاستوديو اللي بيطلب ويسلّم الفيديوهات">
          <StudioLink />
        </FoldCard>
        {demo ? null : (
          <FoldCard id="command" title="ربط مركز القيادة" summary="توكن للقراءة بس: ملخّص يومي بلا مفاتيح ولا بيانات زبائن">
            <CommandLink />
          </FoldCard>
        )}
        {demo ? null : (
          <FoldCard id="couriers" title="شركات الشحن" summary="حالة الطرود من الشركة نفسها — قراءة بس">
            <CouriersPanel />
          </FoldCard>
        )}
      </FoldCard>
    </div>
  );
}
