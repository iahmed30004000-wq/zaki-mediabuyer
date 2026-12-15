import { SheetTargets } from "@/components/tasks/sheet-targets";
import { writesToSheet } from "@/core/sheet-guard";
import { targetCountriesOf, targetWords } from "@/core/sheet-target";
import { notFound, redirect } from "next/navigation";
import { LiveRefresh } from "@/components/tasks/live";
import { JobModeBar } from "@/components/tasks/job-mode-bar";
import { modeOf } from "@/core/job-mode";
import { DoerPick } from "@/components/tasks/doer-pick";
import { rowDecisionNodes } from "../row-decisions";
import { RequestEndPick } from "@/components/tasks/request-end-pick";
import { doerStartsNone } from "@/core/needs";
import { Panel } from "@/components/mb/section";
import { NeedsPick } from "@/components/tasks/needs-pick";
import { SummaryPick } from "@/components/tasks/summary-pick";
import { SummaryConflictCard, SummaryNotApprovedCard } from "@/components/tasks/summary-flag";
import { loadSummaryView } from "@/server/summary-source";
import { WindowEdit } from "@/components/tasks/window-edit";
import { ProblemCard } from "@/components/tasks/problem-card";
import { SafeTwice } from "@/components/tasks/safe-twice";
import { listProblems } from "@/server/stuck-rule";
import { safeKey, safeTwiceOf } from "@/core/stuck-rule";
import { getSetting } from "@/server/settings";
import { DEFAULT_SILENCE_RULE, MEASURED_MIN_RUNS, silenceOf } from "@/core/task-window";
import { loadSilenceRule } from "@/server/task-window";
import { ResultTopicPick } from "@/components/tasks/result-topic-pick";
import { SourceTally } from "@/components/tasks/source-tally";
import { ChainBlock } from "@/components/tasks/chain-block";
import { chainPlaces, chainResult, chainRules, chainSteps, gateRun } from "@/core/job-chain";
import { STATE_WORDS } from "@/core/state-word";
import { stateOfRun } from "@/core/tasks-view";
import { atWords } from "@/lego/tasks/live";
import { loadSourceTally } from "@/server/result-cards";
import { topicRows } from "@/core/telegram-topics";
import { loadBook } from "@/server/topics";
import { loadSheetFiles } from "@/server/sheet-files";
import { OrdersSection } from "@/components/work/orders-section";
import { TaskSheet } from "@/components/tasks/task-sheet";
import { loadActual, loadSheetPeople } from "@/server/job-sheet";
import { stepSheetInfo } from "@/core/job-sheet";
import { FactsTable } from "@/components/ui/facts-table";
import { ammanKey } from "@/core/dates";
import { isLiveRun, isUnconfirmed, isNoProof, stepLamp } from "@/core/run-state";
import { isDemo } from "@/core/readiness";
import { can } from "@/core/roles";
import { stripMoneyText } from "@/core/redact-money";
import { canReadRunResult, runTextFor } from "@/core/run-access";
import { renderRule, scopeApplies } from "@/core/sentence-rules";
import { placeWords } from "@/core/places";
import { loadPlaces } from "@/server/places";
import { pieceContext } from "@/core/pieces";
import { eventOfNode } from "@/core/triggers";
import { stepOrder, type Executor } from "@/core/workflow";
import { LegoRoot } from "@/lego";
import { mapTasks } from "@/lego/adapter";
import { nodesOf } from "@/lego/adapter-tasks";
import { pickRun } from "@/lego/tasks/live";
import { TaskPage, TaskRuns } from "@/lego/tasks/task-page";
import type { NodeRun } from "@/lego/tasks/builder-model";
import { graphToSteps } from "@/core/job-draft";
import { loadWorkflowCards } from "@/lib/workflow-view";
import { loadJobPage } from "@/lib/tasks-view";
import { WeekStrip } from "@/components/tasks/week-strip";
import { topicOf } from "@/core/week";
import { readWeek } from "@/core/week";
import { currentCaller, requirePage } from "@/server/auth";
import { db } from "@/server/db";
import { loadJob } from "@/server/job-map";
import { loadAgentLinks } from "@/server/agent-link";
import { jobOffStory } from "@/server/job-off";
import { jobStanding } from "@/core/alert-digest";
import { standingLine } from "@/core/job-off";
import { loadPieceCatalog } from "@/server/lego";
import { listOrders } from "@/server/orders";
import { listSentenceRules } from "@/server/sentence-rules";
import { loadTasksInput } from "../load-list";
import { LinesPick } from "@/components/tasks/lines-pick";
import { lineWords, offeredLines } from "@/core/business-lines";
import { loadLines } from "@/server/business-lines";

export const dynamic = "force-dynamic";
export const metadata = { title: "مهمة" };

/**
 * المهام ← مهمة (LEGO PARITY · P3-2): the task's own page IS the builder like the mockup — its title, the chain of pieces under «إيمتى», «شو بعدها؟», the tray and the dock — over the site's own builder rules (src/lego/tasks/task-page.tsx). The run
 * that is going rings its piece; the last runs are listed under the chain (each opens its page); the standing orders on the task and its details stay below, as they were. The page follows a run that is going by itself.
 */
export default async function TaskRoute({ params: paramsP }: { params: Promise<{ key: string }> }) {
  await requirePage("work.view");
  const params = await paramsP;
  const key = decodeURIComponent(params.key);
  const demo = isDemo(process.env);
  // a job that was merged into another leads there
  if (!demo) {
    const row = await loadJob(key);
    if (row && row.key !== key) redirect(`/tasks/${encodeURIComponent(row.key)}`);
  }
  const now = new Date();
  const callerP = currentCaller();
  // the job page reads a run's free text by the role looking (an unknown caller reads as the least role, never as a job)
  const [page, me, cards, input, catalog, sheetFilesAll] = await Promise.all([callerP.then((c) => loadJobPage(key, now, c?.role ?? "VIEWER")), callerP, loadWorkflowCards(now), loadTasksInput(now, key), loadPieceCatalog(), loadSheetFiles()]);
  if (!page) notFound();
  const card = cards.cards.find((c) => c.key === key);
  if (!card) notFound();
  const { job } = page;
  const real = !!me && !me.demo;
  const role = me?.role ?? "VIEWER";
  const owner = real && can(me!.role, "owner_only");
  // this page needs the names only: the links are the owner's and live on الإعدادات ← الربط
  const sheetFiles = sheetFilesAll.map((f) => ({ ...f, url: null }));
  const canControl = real && can(me!.role, "work.control");
  const data = mapTasks(input);
  const view = input.jobs[0];
  const run = view ? pickRun(key, input.runs) : null;
  const nodeRun: Record<string, NodeRun> = {};
  if (view && run && isLiveRun(run.status)) {
    for (const n of nodesOf(view)) {
      const st = run.nodeStates?.[n.id];
      nodeRun[n.id] = { lamp: stepLamp(st), note: st?.note ?? null, error: st?.error ?? null, proof: st?.proof ?? null, ...(isUnconfirmed(st) ? { unconfirmed: true } : {}), ...(isNoProof(st) ? { noProof: true } : {}) };
    }
  }
  const timing = demo ? null : await db.workflow.findUnique({ where: { key: job.key }, select: { id: true, flexible: true, lateMin: true, fallbackKey: true, priority: true, brain: true, resultTopic: true, week: true, mode: true, version: true, tryAt: true, tryOk: true, tryVersion: true, tryReport: true } });
  // v7 · 9-A3b: where this task's results came from (the last 30 days), only from cards this role may see; one bounded read
  const sourceTallyP = demo || !timing ? null : loadSourceTally(timing.id, role).catch(() => null);
  const days = timing ? { week: readWeek(timing.week) } : null;
  const topics = owner && !demo ? topicRows(await loadBook()).map((t) => ({ key: t.key, name: t.name, groupName: t.groupName, ready: t.gap === null })) : [];
  const lineRead = graphToSteps(job.graph);
  const ctx = pieceContext(catalog);
  const rules = demo ? [] : (await listSentenceRules().catch(() => [])).filter((r) => r.enabled && scopeApplies(r.scope, { key, countries: card.countries })).map((r) => ({ id: r.id, text: renderRule(r.kind, r.segs, ctx), then: r.then }));
  // T4: why a job is off and who turned it off (from the audit log), a draft, or an agent that is not connected — one line in the details, in plain words
  const standing = demo ? null : await standingOf(job.key, job.assigneeKey, card.graph, !!card.recipe).catch(() => null);
  // T10: the sheet of the task — the «الفعلي» from its run log, and who is who (data)
  const [actual, sheetPeople, book] = demo ? [{ job: null, steps: {} }, { names: {}, people: [] }, null] : await Promise.all([loadActual(job.key).catch(() => ({ job: null, steps: {} })), loadSheetPeople().catch(() => ({ names: {}, people: [] })), loadBook().catch(() => null)]);
  // T10 · D174: where the task works (its countries, store and pages) — a badge for everybody, the picker for the owner
  const [places, lineRows] = demo ? [null, [] as Awaited<ReturnType<typeof loadLines>>] : await Promise.all([loadPlaces().catch(() => null), loadLines().catch(() => null)]);
  const place = places ? { words: placeWords({ countries: card.countries, storeKey: card.storeKey }, places), pages: card.pageKeys.map((k) => places.pages.find((p) => p.metaId === k)?.name ?? k), pick: owner ? { jobKey: job.key, countries: card.countries, storeKey: card.storeKey, pageKeys: card.pageKeys, book: places } : null } : undefined;
  // v7 · 9-C: the business lines of the task: a small label for everybody who sees the task (never the owner's note), the picker for who edits it
  // a failed read shows «—» (never «بلا خط» for a task that has lines) and no picker
  const lineLabel = lineRows ? lineWords(card.lines, lineRows) : "—";
  const orders = demo ? [] : await listOrders({ job: { key: job.key, domain: job.domain } });
  // v7 · step 2: the measured length (stored on the task) and the silence limit that follows it — no query per task
  const silenceNow = silenceOf(card, demo ? DEFAULT_SILENCE_RULE : await loadSilenceRule());
  const measuredOf = card.measuredMin && (card.measuredRuns ?? 0) >= MEASURED_MIN_RUNS ? { min: card.measuredMin, runs: card.measuredRuns! } : null;
  // the card has the item once (its own props): the data that goes to the browser carries no second copy
  const { nodes: decisionNodes, data: clientData } = rowDecisionNodes(data);
  // v7 · step 3-B: the problems of this task that are not closed, and the steps the owner marked «safe to do twice»
  // v7 · step 4-C: and the flag of the summary this task publishes (one source per summary) with the lists to pick from — read in the same batch
  const [problems, safeKeys, sums] = demo ? [[], [], null] : await Promise.all([listProblems({ jobKey: job.key, limit: 5 }).catch(() => []), getSetting("tasks.safe_twice").then((v) => safeTwiceOf(v)).catch(() => [] as string[]), loadSummaryView().catch(() => null)]);
  const myFlag = sums && Object.hasOwn(sums.flags, job.key) ? sums.flags[job.key]! : null;
  const myConflict = myFlag === "conflict" && card.summaryName ? (sums?.conflicts.find((c) => c.summary === card.summaryName) ?? null) : null;
  const myApproved = card.summaryName && sums && Object.hasOwn(sums.approved, card.summaryName) ? sums.approved[card.summaryName]! : null;
  // started above, finished here: the page's other reads do not wait for the numbers
  const sourceTally = sourceTallyP ? await sourceTallyP : null;
  // v7 · «السلسلة»: the whole task as one chain on top, from the data the page already read (nothing new is read, nothing is guessed)
  // a drawing the block cannot read must not take the page down: the page below stays
  let chain: Parameters<typeof ChainBlock>[0]["chain"] | null = null;
  try {
    chain = {
      name: job.name,
      on: job.enabled,
      schedule: job.words ?? null,
      countries: place?.words ?? null,
      steps: chainSteps(card.graph, sheetPeople.names, job.assigneeName ?? null),
      rules: chainRules(card.rules),
      result: chainResult(gateRun(run ? { live: isLiveRun(run.status), word: STATE_WORDS[stateOfRun(run, card.graph)].word, at: atWords(run.startedAt, now) ?? null, summary: run.summary, nodeStates: run.nodeStates ?? {} } : null, canReadRunResult(role, job.domain)), card.graph),
      places: chainPlaces({ graph: card.graph, resultTopic: timing?.resultTopic ?? null, sheetTargets: card.sheetTargets.map((t) => targetWords(t, sheetFiles)), book, links: canControl, siteHref: "/tasks/results" }),
    };
  } catch {
    chain = null;
  }
  return (
    <div className="space-y-6">
      <LiveRefresh jobKey={job.key} />
      {chain ? <ChainBlock chain={chain} /> : null}
      <p className="m-0 text-base text-fg-muted" data-tour="task-line">
        الخط: <span className="font-semibold text-fg">{lineLabel}</span>
      </p>
      {/* v7 · 1-B: the decision is on the page of its task: the card's own buttons, no trip to another page */}
      {decisionNodes[job.key] ?? null}
      {/* v7 · step 4-A: the doer on the task starts none of its steps — it will never run */}
      {!card.recipe && doerStartsNone({ assigneeKey: job.assigneeKey, nodes: card.graph.nodes }).none ? (
        <Panel>
          <p className="text-base font-bold text-fg">تنبيه: المنفّذ المسجّل على المهمة ما بيبدأ ولا خطوة منها</p>
          <p className="text-base text-fg-muted">كل خطوات المهمة لمنفّذين غيره، فهالمهمة ما رح تشتغل. غيّر المنفّذ على المهمة أو على خطواتها.</p>
        </Panel>
      ) : null}
      {myConflict ? <SummaryConflictCard c={myConflict} owner={owner} /> : null}
      {myFlag === "not_approved" && card.summaryName && card.summarySource && myApproved ? <SummaryNotApprovedCard jobKey={job.key} summary={card.summaryName} source={card.summarySource} approved={myApproved} owner={owner} /> : null}
      {problems.map((p) => (
        <ProblemCard key={p.id} p={{ ...p, problem: runTextFor(role, p.problem ?? null), causeText: runTextFor(role, p.causeText ?? null), fix: runTextFor(role, p.fix ?? null) }} />
      ))}
      <LegoRoot>
        <TaskPage
          data={clientData}
          jobKey={job.key}
          name={job.name}
          enabled={job.enabled}
          version={card.version}
          executor={card.executor as Executor}
          graph={card.graph}
          demo={cards.demo}
          owner={owner}
          canControl={canControl}
          recipe={!!card.recipe}
          catalog={catalog}
          event={eventOfNode(card.graph.nodes.find((n) => n.type === "trigger"))}
          jobDoer={job.assigneeKey}
          sheetMissing={view?.sheetMissing ?? null}
          notLine={lineRead.ok ? null : lineRead.reason}
          nodeRun={nodeRun}
          sheet={stepSheetInfo(card.graph, sheetPeople.names, book, actual)}
          meta={{ assignee: job.assigneeName ?? null, place: place?.words ?? null, last: page.runs[0] ? { state: page.runs[0].state, at: page.runs[0].startedAt } : null }}
          rules={rules}
          today={ammanKey(now)}
          nowIso={now.toISOString()}
        />
      </LegoRoot>
      {/* D210 · و: the head of the page is the name and the line under it; the mode and «شغّل هلق» come right after the steps */}
      {timing && !card.recipe ? <JobModeBar jobKey={job.key} mode={modeOf(timing.mode)} enabled={job.enabled} version={timing.version} tryAt={timing.tryAt?.toISOString() ?? null} tryOk={timing.tryOk} tryVersion={timing.tryVersion} tryReport={role && !can(role, "money.view") ? stripMoneyText(timing.tryReport) : timing.tryReport} canControl={canControl} /> : null}
      {/* D210 · و: «وين وكيف» — where the task works and how: its countries, store and pages, its rules, who thinks for it and where the result goes. Folded: the steps are the page */}
      <details className="rounded-2xl border border-border bg-surface-1 px-4 py-3" data-tour="sheet">
        <summary className="min-h-11 cursor-pointer text-base font-bold text-fg">وين وكيف</summary>
        <div className="mt-3 space-y-4">
          <TaskSheet
            graph={card.graph}
            rules={card.rules}
            expectedMin={card.expectedMin}
            measured={measuredOf}
            actual={actual}
            place={place}
            edit={owner && !demo ? { jobKey: job.key, version: card.version, graph: card.graph, rules: card.rules, expectedMin: card.expectedMin, people: sheetPeople.people, topics: book ? topicRows(book).map((t) => t.name) : [] } : null}
          />
          {!card.recipe ? <SheetTargets jobKey={job.key} need={targetCountriesOf(card.countries)} targets={card.sheetTargets} asked={writesToSheet(card.graph)} canEdit={owner && !demo} files={sheetFiles} /> : null}
          {canControl && !card.recipe ? (
            <div className="flex flex-wrap items-end gap-4">
              {owner && timing ? <DoerPick jobKey={job.key} doer={job.assigneeKey} timing={timing} /> : null}
              {owner && timing ? <ResultTopicPick jobKey={job.key} value={timing.resultTopic} topics={topics} /> : null}
              {timing ? <NeedsPick jobKey={job.key} value={card.needs} canEdit={owner && !demo} /> : null}
              {timing && sums ? <SummaryPick jobKey={job.key} name={card.summaryName} source={card.summarySource} names={sums.book.names} sources={sums.book.sources} canEdit={owner} /> : null}
              {owner && timing ? <RequestEndPick jobKey={job.key} value={card.approvalEnds} /> : null}
            </div>
          ) : null}
          {/* v7 · 9-C: the line is set by the owner on any task (a task-list row too), never by the site */}
          {owner && !demo && lineRows ? <div className="flex flex-wrap items-end gap-4"><LinesPick jobKey={job.key} lines={card.lines} offered={offeredLines(lineRows).map((l) => ({ key: l.key, nameAr: l.nameAr }))} kept={lineRows.filter((l) => card.lines.includes(l.key)).map((l) => ({ key: l.key, nameAr: l.nameAr }))} /></div> : null}
          {/* v7 · step 2: the task's own window — its grace and its silence limit, from the kind of its doer and its measured length */}
          {owner && !demo && !card.recipe ? <SafeTwice jobKey={job.key} steps={card.graph.nodes.filter((n) => n.type !== "trigger" && !n.disabled).map((n) => ({ id: n.id, label: n.label }))} marked={card.graph.nodes.filter((n) => safeKeys.includes(safeKey(job.key, n.id))).map((n) => n.id)} canEdit green={card.permission === "green"} /> : null}
          <WindowEdit jobKey={job.key} graceMin={card.graceMin} silenceMin={silenceNow.min} typedSilence={card.silenceMin} silenceSource={silenceNow.source} canEdit={owner && !demo} />
        </div>
      </details>
      <LegoRoot>
        <TaskRuns jobKey={job.key} runs={page.runs.map((r) => ({ id: r.id, state: r.state, startedAt: r.startedAt, duration: r.duration, line: r.line, href: r.href }))} live={page.live ? { id: page.live.id, state: page.live.state, sentence: page.live.sentence, actions: page.live.actions } : null} canControl={canControl} ps={data.tasks[0]!.p} T={data.T} />
      </LegoRoot>
      {/* D212: «الأيام» and «أوامر سارية» are folded like «آخر التشغيلات»: the title and one small word of what is inside, the whole thing opens in place */}
      {days && (owner || days.week) ? (
        <details className="group rounded-2xl border border-border bg-surface-1 px-4 py-3">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 text-base font-bold text-fg">
            الأيام
            <span className="text-base font-normal text-fg-muted">{topicOf(days.week, ammanKey(now)) ? `موضوع اليوم: ${topicOf(days.week, ammanKey(now))}` : days.week ? "مخصّصة" : "كل الأيام"}</span>
          </summary>
          <div className="mt-3">
            <WeekStrip bare jobKey={job.key} week={days.week} today={ammanKey(now)} canEdit={owner} steps={stepOrder(card.graph).filter((n) => n.type !== "trigger" && !n.disabled).map((n) => n.label)} />
          </div>
        </details>
      ) : null}
      {orders.length || owner || canControl ? (
        <details className="group rounded-2xl border border-border bg-surface-1 px-4 py-3">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 text-base font-bold text-fg">
            أوامر سارية
            <span className="text-base font-normal text-fg-muted">{orders.length ? `${orders.length}` : "ما في"}</span>
          </summary>
          <div className="mt-3">
            <OrdersSection bare orders={orders} scope={{ domain: job.domain, jobKeys: [job.key] }} canCreate={canControl} canEnd={owner} />
          </div>
        </details>
      ) : null}
      {sourceTally ? (
        <details className="rounded-2xl border border-border bg-surface-1 px-4 py-3">
          <summary className="min-h-11 cursor-pointer text-base font-bold text-fg">من وين إجت النتايج</summary>
          <div className="mt-3">
            <SourceTally rows={sourceTally.rows} withoutSource={sourceTally.withoutSource} truncated={sourceTally.truncated} />
          </div>
        </details>
      ) : null}
      <details className="rounded-2xl border border-border bg-surface-1 px-4 py-3">
        <summary className="min-h-11 cursor-pointer text-base font-bold text-fg">تفاصيل المهمة</summary>
        <div className="mt-3 space-y-4">
          {job.description ? <p className="text-base leading-7 text-fg">{job.description}</p> : null}
          <FactsTable
            facts={[
              { label: "حالتها", value: standing },
              { label: "الموعد", value: job.words },
              { label: "بتشتغل من", value: job.facts.runsFrom ?? job.assigneeName },
              { label: "من وين إجت", value: job.facts.origin },
              { label: "بتلمس", value: job.facts.touches.join("، ") },
              { label: "بتحكي مع", value: job.facts.talksTo.join("، ") },
            ]}
          />
          {job.note ? <p className="text-base leading-7 text-fg">{job.note}</p> : null}
        </div>
      </details>
    </div>
  );
}


/** The one line about the job's state: off (and by whom) · still a draft · its agent is not connected. Null when nothing is wrong. */
async function standingOf(key: string, assignee: string | null, graph: Parameters<typeof jobStanding>[0]["graph"], recipe: boolean): Promise<string | null> {
  const off = await jobOffStory(key);
  if (!off) return null;
  const link = assignee && !recipe ? (await loadAgentLinks([assignee])).get(assignee) : undefined;
  return standingLine(off, jobStanding({ graph, agentLinked: link ? link.linked : undefined }));
}
