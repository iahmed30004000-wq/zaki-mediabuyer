import { FoldCard } from "@/components/settings/fold-card";
import { AnthropicLink } from "@/components/settings/anthropic-link";
import { ClaudeCap } from "@/components/settings/claude-cap";
import { ClaudeLink } from "@/components/settings/claude-link";
import { MuseLink } from "@/components/settings/muse-link";
import { ConnectionsPanel } from "@/components/settings/connections-panel";
import { CouriersPanel } from "@/components/settings/couriers-panel";
import { ReachPanel } from "@/components/settings/reach-panel";
import { RoutinePanel } from "@/components/settings/routine-panel";
import { StudioLink } from "@/components/settings/studio-link";
import { WorkspaceSetup } from "@/components/settings/workspace-setup";
import { ReadinessPanel } from "@/components/setup/readiness-panel";
import { Panel } from "@/components/mb/section";
import { isDemo } from "@/core/readiness";
import { museExamples } from "@/core/agent-test";
import { loadReadiness } from "@/lib/readiness-view";
import { loadEditView } from "@/lib/settings-view";
import { cn } from "@/lib/utils";
import { requirePage } from "@/server/auth";
import { appOrigin } from "@/server/env";

export const metadata = { title: "الربط" };
export const dynamic = "force-dynamic";

/**
 * الإعدادات ← الربط (للمالك بس): «المفاتيح والروابط» (كل سطر: اكتب/ارفع المفتاح مرة وما بيرجع، أو توكن من «توكنات الأنظمة»، و«اختبر الربط») · جاهزية الربط ·
 * ربط Claude والاستوديو · الكتابة على ميتا. A value saved here wins over the server's; delete it and the server's comes back (D62).
 */
export default async function ConnectionsPage() {
  await requirePage("owner_only");
  const [readiness, edit] = await Promise.all([loadReadiness(), loadEditView()]);
  const linked = readiness.rows.filter((r) => r.linked && !r.broken).length;
  return (
    <div className="space-y-3">
      <p className="text-sm text-fg-muted">اكتب المفتاح هون مرة وحدة وما بيرجع يظهر. توكن كل نظام من أنظمتنا (الـOMS · الردود · Workspace) بتعمله من صفحة «توكنات الأنظمة» عنده، وبتلصقه هون. وإذا ما كتبت شي هون بيضل اللي بإعدادات الخادم شغّال.</p>
      <FoldCard id="keys" open title="المفاتيح والروابط" summary="ميتا · جوجل درايف · الـOMS · الردود · Workspace · المحرّك · منفّذ Claude">
        <ConnectionsPanel />
      </FoldCard>
      {isDemo(process.env) ? null : (
        <FoldCard id="routine" title="منفّذ Claude" summary="الموقع هو الساعة: بيشغّل المهام بمواعيدها">
          <RoutinePanel />
        </FoldCard>
      )}
      {isDemo(process.env) ? null : (
        <FoldCard id="workspace" title="الورك سبيس: الأشخاص والأعمدة" summary="مهمة الشخص هي كرته: مين هو هونيك، وأي عمود لكل مرحلة">
          <WorkspaceSetup />
        </FoldCard>
      )}
      {isDemo(process.env) ? null : (
        <FoldCard id="couriers" title="شركات الشحن" summary="حالة الطرود من الشركة نفسها — قراءة بس">
          <CouriersPanel />
        </FoldCard>
      )}
      <FoldCard id="readiness" title="جاهزية الربط" summary={`${linked} من ${readiness.rows.length} مربوطين`}>
        <ReadinessPanel data={readiness} />
      </FoldCard>
      <FoldCard id="claude" title="ربط Claude" summary="مفتاح المساعد، وتوكن الموصّل اللي بيستعمله Claude">
        <div className="grid gap-3 md:grid-cols-2">
          <AnthropicLink />
          <ClaudeLink mock={isDemo(process.env)} />
          {isDemo(process.env) ? null : <ClaudeCap />}
        </div>
      </FoldCard>
      {isDemo(process.env) ? null : (
        <FoldCard id="muse" title="ربط ميوز" summary="مفتاح لميوز، وكيف يسجّل أول كل مهمة وآخرها، وجرّب الاتصال">
          <MuseLink examples={museExamples(appOrigin())} />
        </FoldCard>
      )}
      {isDemo(process.env) ? null : (
        <FoldCard id="reach" title="وصلات الوكلاء" summary="كل وكيل ووين بيوصل (ok · limited · cut)">
          <ReachPanel />
        </FoldCard>
      )}
      <FoldCard id="studio" title="ربط الاستوديو" summary="توكن للاستوديو اللي بيطلب ويسلّم الفيديوهات">
        <StudioLink />
      </FoldCard>
      {edit ? (
        <FoldCard id="meta-write" title="الكتابة على ميتا" summary={edit.writeMode === "live" ? "الكتابة حقيقية" : "الكتابة تجريبية"}>
          <div className="grid gap-3">
            <Panel className="space-y-1">
              <p className="text-base font-semibold text-fg">الكتابة على ميتا</p>
              <p className={cn("text-base", edit.writeMode === "live" ? "text-warn" : "text-fg-muted")}>{edit.writeMode === "live" ? "حقيقية — كل قرار بيوصل لميتا" : "تجريبية — كل قرار بيتسجّل وما بيوصل لميتا"}</p>
            </Panel>
          </div>
        </FoldCard>
      ) : null}
    </div>
  );
}
