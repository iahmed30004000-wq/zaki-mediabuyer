import { STARTING_AD_RESULTS, STARTING_VIDEO_VERDICT } from "@/core/starting-values";
import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { LevelStars } from "@/components/mb/level-stars";
import { Panel } from "@/components/mb/section";
import { CapsEditor, CurrencyEditor } from "@/components/settings/editors";
import { LevelPicker } from "@/components/settings/level-picker";
import { WhoExecutes } from "@/components/settings/who-executes";
import { parseChoices } from "@/core/who-executes";
import { pauseModeOf } from "@/core/pause-gate";
import { loadPauseModes } from "@/server/pause-request";
import { RejectionRulesEditor } from "@/components/settings/rejection-rules-editor";
import { NumbersCountEditor } from "@/components/settings/numbers-count-editor";
import { hiddenCampaignRows } from "@/server/not-ours";
import { notCountedFrom } from "@/core/order-count";
import { CountryRules, type CountryRow } from "@/components/settings/country-rules";
import { loadCountryOverrides } from "@/server/country-rules";
import { marketLabel } from "@/core/markets";
import { VideoLimits } from "@/components/settings/video-limits";
import { BankFlowEditor } from "@/components/settings/bank-flow-editor";
import { AdResultsEditor } from "@/components/settings/ad-results-editor";
import { GroupBuildEditor } from "@/components/settings/group-build-editor";
import { buildRulesOf } from "@/core/group-build";
import { parseResultRules } from "@/core/ad-results";
import { GroupCopyEditor } from "@/components/settings/group-copy-editor";
import { RuleModesEditor } from "@/components/settings/rule-modes-editor";
import { parseRuleModes } from "@/core/rule-mode";
import { VideoVerdictEditor } from "@/components/settings/video-verdict-editor";
import { parseVideoDoc } from "@/core/video-verdict";
import { copyOf } from "@/core/group-replace";
import { SlotNamesEditor } from "@/components/settings/slot-names-editor";
import { slotsOf } from "@/core/task-slots";
import { rowsOfSlots } from "@/core/task-slots-form";
import { GroupRulesEditor } from "@/components/settings/group-rules-editor";
import { formOfGroups } from "@/core/group-rules-form";
import { parseGroupRules } from "@/core/group-rules";
import { BankViewPanel } from "@/components/settings/bank-view";
import { loadBankView } from "@/server/bank-states";
import { parseFlow } from "@/core/bank-flow";
import { formOfFlow } from "@/core/bank-flow-form";
import { parseIntakeConfig } from "@/core/bank-intake";
import { loadVideoBank } from "@/server/video-bank";
import { RulesEditorGate } from "@/components/settings/rules-editor-gate";
import { OrdersSection } from "@/components/work/orders-section";
import { Pill } from "@/components/ui/pill";
import { missingRateText } from "@/core/currency";
import { DOMAIN_AR, EFFECT_AR, untilWords, type OrderDomain } from "@/core/orders";
import { SET_KEYS } from "@/core/numbers";
import { pieceContext } from "@/core/pieces";
import { isDemo } from "@/core/readiness";
import { can } from "@/core/roles";
import { loadCurrencyView } from "@/lib/currency-view";
import { metricLabel } from "@/lib/glossary";
import { loadEditView, loadSettingsView } from "@/lib/settings-view";
import { currentCaller, requirePage } from "@/server/auth";
import { db } from "@/server/db";
import { countUnplacedGoals, listGoals } from "@/server/goals";
import { LegoRoot } from "@/lego";
import { LegoRulesScreen } from "@/lego/rules";
import { listOrders } from "@/server/orders";
import { loadPieceCatalog } from "@/server/lego";
import { getRules } from "@/server/rules";
import { rulesFrom } from "@/core/rejection";
import { getSetting } from "@/server/settings";
import { listSentenceRules } from "@/server/sentence-rules";
import { loadPlaces } from "@/server/places";
import { countryScopeJobs } from "@/core/places";
import { GENERAL, placementOf, showsIn, splitRulesByCountry } from "@/core/country-scope";
import { CountryStrip } from "@/components/tasks/country-strip";
import { GeneralRulesFold } from "@/components/settings/general-rules-fold";
import { renderRule } from "@/core/sentence-rules";
import { selectedCountry } from "@/server/country";
import { seenReasonCodes } from "@/server/rejection-read";

export const metadata = { title: "القواعد" };
export const dynamic = "force-dynamic";

/** A folded card: a one-line summary, and the editor inside. Several are open at once, none is long. */
function RuleCard({ id, title, summary, children, open = false }: { id: string; title: string; summary: string; children: ReactNode; open?: boolean }) {
  return (
    <details id={id} open={open} className="group scroll-mt-24 rounded-card border border-border bg-surface-1">
      <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3">
        <span className="min-w-0 flex-1">
          <span className="block text-base font-extrabold text-fg">{title}</span>
          <span className="block text-sm text-fg-muted">{summary}</span>
        </span>
        <ChevronDown className="size-5 shrink-0 text-fg-muted transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="space-y-3 border-t border-border p-4">{children}</div>
    </details>
  );
}

/**
 * القواعد (LEGO PARITY · P3-3): the rules as the mockup draws them — each sentence rule a card with its words as chips, «وإذا انكسرت» under it, the switch inside it, «مسكت N اليوم» from the run log —
 * and under them «أهدافنا» (the goals, with «كيف نوصل؟»). They are the site's own sentence rules and goals (src/server/sentence-rules.ts · goals.ts), nothing new.
 * The screen replaces `<SentenceRules>` (src/components/settings/sentence-rules.tsx, which stays for «الإعدادات»). Everything this page held before stays under «السقوف والأحكام والأوامر»: the caps and the budget split, the exchange rates, each account's level, the campaign rules and the standing orders.
 */
export default async function RulesPage({ searchParams: searchParamsP }: { searchParams: Promise<{ country?: string; market?: string }> }) {
  await requirePage("settings.view");
  const choice = await selectedCountry(await searchParamsP);
  const [real, edit, me, rulesView, productRows, archive, active, currency] = await Promise.all([
    loadSettingsView(),
    loadEditView(),
    currentCaller(),
    getRules(),
    db.productEconomics.findMany({
      select: { productCode: true },
      orderBy: { productCode: "asc" },
    }),
    listOrders({ archive: true, limit: 200 }),
    listOrders({}),
    loadCurrencyView(),
  ]);
  const demo = isDemo(process.env);
  const owner = !!me && !me.demo && can(me.role, "owner_only");
  // the rules as sentences: in the demo there is nothing to read (the screen then shows its empty state)
  const [sentences, catalog, taskRows] = await Promise.all([
    demo ? Promise.resolve([]) : listSentenceRules().catch(() => []),
    loadPieceCatalog(),
    demo
      ? Promise.resolve([])
      : db.workflow.findMany({
          where: { archivedAt: null, mergedInto: null },
          select: { key: true, name: true, countries: true },
          orderBy: { number: "asc" },
          take: 200,
        }),
  ]);
  // T10 · D174: a rule can be for a whole COUNTRY (its scope is `country:SY`): the picker lists the active countries, and a country rule that no task works under says so — a rule is never skipped without a word
  const places = demo ? null : await loadPlaces().catch(() => null);
  // T11 · D180: the header's country filters the rules (a rule takes its country from its scope: «عام» = `all`, `country:XX`, or its task's); a rule of a task that has no country waits with that task
  const taskPlaces = new Map(taskRows.map((t) => [t.key, placementOf(t.countries)]));
  const split = splitRulesByCountry(sentences, taskPlaces, choice);
  const countryScopes = places ? countryScopeJobs(places.countries, sentences, taskRows).filter((c) => c.key === `country:${choice}`) : [];
  const tasksHere = taskRows.filter((t) => showsIn(placementOf(t.countries), choice));
  // the goals (L8) are not drawn here any more (D212): one link to their section in «لوحة التحكم», with their count. A role without `work.view` sees none; money goals are left out by the loader for a role without `money.view`.
  const seesGoals = !!me && can(me.role, "work.view");
  // T11 · D181: the goals follow the header's country too
  const [goalList, unplacedGoals] = await Promise.all([
    seesGoals ? listGoals({ includeOff: owner, country: choice }).catch(() => []) : Promise.resolve([]),
    demo ? Promise.resolve(0) : countUnplacedGoals().catch(() => 0),
  ]);
  // T11 · D186: under a country its own rules come first; the «عام» rules apply there too, so they sit below it, folded
  const pctx = pieceContext(catalog, Object.fromEntries(SET_KEYS.map((k) => [k, metricLabel(k)])));
  const generalHere = choice === GENERAL ? [] : sentences.filter((r) => r.scope === GENERAL).map((r) => ({ id: r.id, sentence: renderRule(r.kind, r.segs, pctx), then: r.then, enabled: r.enabled }));
  // step 12 · «مين بينفّذ»: what the owner chose per kind of action (nothing chosen = every row «حسب مستوى الحساب», today's table)
  const pauseModes = demo ? {} : await loadPauseModes();
  const choices = demo ? {} : parseChoices(await getSetting("autonomy.choices").catch(() => ({})));
  const whoSummary = "لكل إجراء: لحاله · لحاله إلا… · بيقترح — والافتراضي زي ما هو اليوم";
  // step 14 · the number each country is judged by (nothing saved = «متل اليوم», every country judged by the base rules)
  const countryOver = demo ? {} : await loadCountryOverrides();
  const marketCodes = demo ? [] : [...new Set([...(await db.adAccount.findMany({ distinct: ["market"], select: { market: true } })).map((a) => a.market).filter((m): m is string => !!m), ...Object.keys(countryOver)])].sort();
  const countryRows: CountryRow[] = marketCodes.map((code) => {
    const o = countryOver[code] ?? {};
    const basis = (["mixed", "oms", "meta", "meta_ratio"] as const).find((b) => b === o.numberBasis) ?? rulesView.rules.numberBasis;
    return { code, name: marketLabel(code), basis, ratio: typeof o.realCostFactor === "number" ? o.realCostFactor : null, stored: o };
  });
  // B4: both bank settings are read together
  // read once: two editors on this page show the reasons the order system really sent
  const seenCodes = demo ? [] : await seenReasonCodes().catch(() => [] as string[]);
  const [flowSaved, intakeSaved, groupSaved, copySaved, slotsSaved, roundSaved, verdictSaved, modesSaved, resultsSaved] = demo ? [null, null, null, null, null, null, null, null, null] : await Promise.all([getSetting("bank.flow"), getSetting("bank.intake"), getSetting("group.rules"), getSetting("group.copy"), getSetting("tasks.slots"), getSetting("group.round"), getSetting("video.verdict"), getSetting("rules.modes"), getSetting("ads.results")]);
  const groupRound = roundSaved === true;
  const intakeCfg = parseIntakeConfig(intakeSaved);
  const bankView = demo ? { rows: [], noCountry: 0, cut: false } : await loadBankView(new Date()).catch(() => ({ rows: [], noCountry: 0, cut: false, error: true }));
  const videoBank = demo ? { limits: null, approvedAt: null, snapshot: null } : await loadVideoBank();
  const ended = archive.filter((o) => o.status === "ended" || o.status === "rejected");
  return (
    <div className="space-y-6">
      <CountryStrip count={split.unplaced.length + unplacedGoals} text={(n) => `${n} قاعدة أو هدف بدها تحديد بلد`} />
      <LegoRoot>
        <LegoRulesScreen
          key={choice}
          rules={split.shown}
          defaultScope={choice === GENERAL ? "all" : `country:${choice}`}
          jobs={[...tasksHere.map((t) => ({ key: t.key, name: t.name })), ...countryScopes]}
          ctx={pctx}
          actors={catalog.actors.map((a) => ({
            key: a.key,
            name: a.name,
            kind: a.kind,
          }))}
          canEdit={owner && !demo}
        >
        </LegoRulesScreen>
      </LegoRoot>
      {seesGoals ? (
        <Link href="/dashboard?open=goals#goals" className="flex min-h-12 min-w-0 items-center justify-between gap-3 rounded-card border border-border bg-surface-1 px-4 py-2 hover:bg-surface-2" aria-label="أهدافنا">
          <span className="min-w-0 text-base font-bold text-fg">
            أهدافنا
            <span className="ms-2 text-base font-normal text-fg-muted">{goalList.length ? `${goalList.length} ${goalList.length === 1 ? "هدف" : "أهداف"}` : "ما في أهداف لسا"}</span>
          </span>
          <span className="shrink-0 text-base font-semibold text-info">افتحها بـ«الأهداف والتشغيل»</span>
        </Link>
      ) : null}
      <GeneralRulesFold rules={generalHere} />

      <h2 className="font-display text-xl font-extrabold">السقوف والأحكام والأوامر</h2>
      <RuleCard id="money" title="السقوف وتوزيع الميزانية" summary="ولا دولار فوق السقف، ولا حملة جديدة بلا سقف معروف">
        {edit ? (
          <CapsEditor accounts={edit.accounts} split={edit.split} uploadAccounts={edit.uploadAccounts} />
        ) : (
          <p className="text-sm text-fg-muted">السقوف بتنكتب لما يشتغل الموقع على البيانات الحقيقية.</p>
        )}
      </RuleCard>

      <RuleCard
        id="currency"
        title="أسعار الصرف"
        summary={
          currency.missing.length
            ? missingRateText(currency.missing)
            : currency.updatedAt
              ? `آخر تحديث ${new Intl.DateTimeFormat("ar-SY-u-nu-latn", { timeZone: "Asia/Amman", day: "numeric", month: "numeric", year: "numeric" }).format(new Date(currency.updatedAt))}`
              : "كل مبلغ بيتحوّل لدولار قبل ما ينجمع"
        }
      >
        <CurrencyEditor view={currency} demo={demo || !owner} />
      </RuleCard>

      <RuleCard id="rules" title="مستوى كل حساب" summary={real ? `${real.levels.length} حساب · البداية ★ لكل الحسابات` : "★ لكل الحسابات"}>
        <div className="grid gap-3 md:grid-cols-2">
          {real?.levels.length ? (
            real.levels.map((a) => (
              <Panel key={a.metaId} className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-base font-semibold text-fg">{a.name}</p>
                  <LevelStars level={a.level as 0 | 1 | 2 | 3} />
                </div>
                <LevelPicker row={a} />
              </Panel>
            ))
          ) : (
            <p className="text-sm text-fg-muted">ما في حسابات مربوطة لسا.</p>
          )}
        </div>
      </RuleCard>

      <RuleCard id="who" title="مين بينفّذ" summary={whoSummary}>
        <WhoExecutes choices={choices} canEdit={owner && !demo} accounts={(real?.levels ?? []).map((a) => ({ metaId: a.metaId, name: a.name, mode: pauseModeOf(pauseModes, a.metaId) }))} />
      </RuleCard>

      <RuleCard id="campaign-rules" title="أحكام الحملات" summary={`النسخة ${rulesView.version} · بتتحفظ بنسخ وClaude بيقراها بكل تشغيل`}>
        <RulesEditorGate initial={rulesView.rules} version={rulesView.version} products={productRows.map((p) => p.productCode)} demo={demo} />
      </RuleCard>

      <RuleCard id="country-rules" title="الرقم اللي بنحكم فيه لكل بلد" summary="متل اليوم · حقيقة الـOMS · رقم ميتا (استثناء بكلمتك)">
        <CountryRules rows={countryRows} baseRatio={rulesView.rules.realCostFactor} canEdit={owner && !demo} />
      </RuleCard>


      {/* D372 · ONE card for how a video is judged (it was three: «تصنيف الفيديو» · «نتيجة الفيديو والمجموعة» · «حكم الفيديوهات»). The bank and the ads page read the limits from the first part; the second proposes limits from his history; the third is his written rules per group. */}
      <RuleCard id="video-judgement" title="حكم الفيديو" summary="الحدود (ناجح · متعادل · فاشل · مظلوم · أقل صرف · أيام) · اقتراح من تاريخك · قواعد الحكم بالمجموعة · البنك وصفحة الإعلانات بيقروا من هون">
        <section id="ad-results" className="scroll-mt-24 space-y-3">
          <h3 className="text-base font-extrabold text-fg">الحدود</h3>
          <AdResultsEditor initial={parseResultRules(demo ? STARTING_AD_RESULTS : resultsSaved)} canEdit={owner && !demo} />
        </section>
        <section id="video-verdict" className="scroll-mt-24 space-y-3 border-t border-border pt-4">
          <h3 className="text-base font-extrabold text-fg">قواعد الحكم بالمجموعة</h3>
          <p className="text-sm text-fg-muted">أرقام هالقواعد (صرف · تكلفة · أيام · حصة) مستقلة عن «الحدود» فوق: لو غيّرت حد فوق، غيّر الرقم اللي بقاعدة بدك ياها تتبعو.</p>
          <VideoVerdictEditor initial={parseVideoDoc(demo ? STARTING_VIDEO_VERDICT : verdictSaved)} canEdit={owner && !demo} />
        </section>
        <section id="video-limits" className="scroll-mt-24 space-y-3 border-t border-border pt-4">
          <h3 className="text-base font-extrabold text-fg">اقتراح من تاريخك <span className="text-sm font-normal text-fg-muted">{videoBank.limits ? "حدود سارية" : "حدود مقترحة، مستنية موافقتك"}</span></h3>
          <VideoLimits approved={videoBank.limits} snapshot={videoBank.snapshot as never} canEdit={owner && !demo} />
        </section>
      </RuleCard>

      <RuleCard id="group-build" title="المجموعة البديلة" summary="كم فيديو من البنك بتروح بالمجموعة اللي بتنبني مكان الموقوفة">
        <GroupBuildEditor initial={buildRulesOf(demo ? null : await getSetting("group.build"))} canEdit={owner && !demo} />
      </RuleCard>


      <RuleCard id="bank-flow" title="بنك الفيديوهات" summary="خانات كل منتج وبلد · الدفعة الأولى · المظلوم · المواسم">
        <BankViewPanel view={bankView} canEdit={owner && !demo} />
        <BankFlowEditor
          initial={formOfFlow(parseFlow(flowSaved))}
          tags={intakeCfg.tags}
          folderId={intakeCfg.folderId}
          country={intakeCfg.country}
          intakeSaved={intakeSaved}
          canEdit={owner && !demo}
        />
      </RuleCard>

      <RuleCard id="group-rules" title="قواعد المجموعات الإعلانية" summary="كل كم يوم · حد الزيادة · حد التوقيف · الرجوع · لكل بلد وموسم · مطفية">
        <GroupRulesEditor initial={formOfGroups(parseGroupRules(groupSaved))} canEdit={owner && !demo} inRound={groupRound} />
        <GroupCopyEditor initial={copyOf(copySaved)} canEdit={owner && !demo} />
      </RuleCard>

      <RuleCard id="rule-modes" title="وضع كل قاعدة" summary="عارض · تنفيذي بزر تأكيد · تنفيذي · الكل بيبدا متل اليوم">
        <RuleModesEditor initial={parseRuleModes(modesSaved)} canEdit={owner && !demo} />
      </RuleCard>


      <RuleCard id="slot-names" title="أسماء خانات المهام" summary="اسم كل خانة وعيلتها وربطها بمهمة · ما بيعمل مهمة">
        <SlotNamesEditor initial={rowsOfSlots(slotsOf(slotsSaved).all)} canEdit={owner && !demo} />
      </RuleCard>

      <RuleCard id="rejection" title="أسباب الرفض" summary="كل سبب رفض بيروح لمصدره: الإعلان · العرض والتأكيد · الشحن · غير محدد">
        <RejectionRulesEditor rules={demo ? rulesFrom(null) : rulesFrom(await getSetting("rejection.rules"))} readOnly={demo || !owner} seen={seenCodes} />
      </RuleCard>

      <RuleCard id="counting" title="شو بنعدّ طلب جديد؟" summary="الطلب المكرر ما بيتعدّ · الحملات اللي مش إلنا بتطلع من الأرقام">
        <NumbersCountEditor
          notCounted={demo ? [...notCountedFrom(undefined)] : [...notCountedFrom(await getSetting("numbers.not_counted"))]}
          seen={seenCodes}
          hiddenCampaigns={demo ? [] : await hiddenCampaignRows()}
          readOnly={demo || !owner}
        />
      </RuleCard>

      <RuleCard id="orders" title="الأوامر السارية" summary={`${active.filter((o) => o.status === "active").length} فعّال · ${ended.length} بالأرشيف`}>
        <OrdersSection orders={active} scope={{ domain: "all" }} title="الفعّالة" canCreate={!!me && !me.demo && can(me.role, "orders.restrict")} canEnd={owner} />
        <div className="space-y-2">
          <h3 className="text-base font-extrabold text-fg">الأرشيف</h3>
          {ended.length ? (
            <ul className="divide-y divide-border rounded-card border border-border">
              {ended.map((o) => (
                <li key={o.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm">
                  <Pill tone="neutral">{o.status === "rejected" ? "انرفض" : "انتهى"}</Pill>
                  <span className="min-w-0 flex-1 text-fg">{o.text}</span>
                  <span className="text-sm text-fg-muted">
                    {EFFECT_AR[o.effect]} · {DOMAIN_AR[o.domain as OrderDomain] ?? o.domain} ·{" "}
                    {o.endedBy ? `${untilWords(o.endsAt)} · ${o.endedBy === "system" ? "انتهى لحاله" : "إنت"}` : untilWords(o.endsAt)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-fg-muted">ما في أوامر منتهية لسا.</p>
          )}
        </div>
      </RuleCard>

      <p className="text-sm text-fg-muted">
        <Link href="/settings" className="font-semibold text-info hover:underline">
          ← الإعدادات
        </Link>
      </p>
    </div>
  );
}
