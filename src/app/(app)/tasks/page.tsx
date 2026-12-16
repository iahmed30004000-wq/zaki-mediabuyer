import { LiveRefresh } from "@/components/tasks/live";
import { isDemo } from "@/core/readiness";
import { can, taskScopeOf } from "@/core/roles";
import { LegoRoot } from "@/lego";
import { mapTasks } from "@/lego/adapter";
import { Frame, TasksScreen, parseView } from "@/lego/tasks";
import {
  assistantConfigured,
  externalModelsOff,
} from "@/server/assistant/config";
import { currentCaller, requirePage } from "@/server/auth";
import { loadPieceCatalog } from "@/server/lego";
import { loadTasksInput } from "./load-list";
import { rowDecisionNodes } from "./row-decisions";
import { CountryStrip } from "@/components/tasks/country-strip";
import { countUnplaced } from "@/server/country-assign";
import { selectedCountry } from "@/server/country";
import { loadMissedWeek } from "@/server/missed-week";
import { MissedWeekLine } from "@/components/tasks/missed-week";
import { SummaryUndeclaredLine } from "@/components/tasks/summary-undeclared";
import { loadSummaryView } from "@/server/summary-source";
import { SlotsStrip } from "@/components/tasks/slots-strip";
import { isFamilyKey, slotsOf, viewsOf } from "@/core/task-slots";
import { loadSlotView } from "@/server/task-slots";
import { startOfJob } from "@/lego/tasks/trig";

export const metadata = { title: "المهام" };
export const dynamic = "force-dynamic";

/**
 * المهام (LEGO PARITY · P3-2): THE TASKS LIST like the mockup and nothing else — a card per task with the mini chain of its pieces, when it starts, the switch, the state pill and who carries it out. The cards move with the REAL run
 * (the page follows what is going on by itself: the live answer every 5 seconds while a run goes). The old tabs (هلق · جدول اليوم · كل المهام · النتائج) are not tabs of this page any more: the day board, the whole list, the results and the team's
 * tasks still open at their own addresses, and each task's page links to them.
 */
export default async function TasksPage({
  searchParams: searchParamsP,
}: {
  searchParams: Promise<{
    v?: string | string[];
    country?: string;
    market?: string;
    family?: string;
  }>;
}) {
  await requirePage("work.view");
  const sp = await searchParamsP;
  const { v } = sp;
  const me = await currentCaller();
  // T11 · D179: the header's country filters the list; what has no country is counted in the strip above it
  const [country, unplaced] = await Promise.all([
    selectedCountry(sp),
    countUnplaced(),
  ]);
  const [input, catalog, assistantOn, week, sums, slotView] = await Promise.all([
    loadTasksInput(new Date(), undefined, country),
    loadPieceCatalog(),
    assistantOnNow(),
    // v7 · 1-A: the weekly counter — nothing in the demo; «—» when it cannot be counted honestly (null)
    me?.demo ? Promise.resolve(undefined) : loadMissedWeek().catch(() => null),
    // v7 · step 4-C: the tasks that post where a summary is written and say nothing about their own
    me?.demo ? Promise.resolve(null) : loadSummaryView().catch(() => null),
    // D306/D307: the slots of the tasks (a failed read leaves every slot «—»: never a guess)
    !me || taskScopeOf(me.role) !== "all" ? Promise.resolve(null) : loadSlotView(!(me.demo || isDemo(process.env))).catch(() => ({ slots: slotsOf(null), tasks: null })),
  ]);
  const undeclared = sums?.undeclared ?? [];
  const data = mapTasks(input);
  const real = !!me && !me.demo;
  // v7 · 1-B: the decision is on the row (the card of the one decision each row waits on)
  const { nodes: decisions, data: clientData } = rowDecisionNodes(data);
  return (
    <>
      <LegoRoot>
        <LiveRefresh />
        <Frame>
          <TasksScreen
            data={clientData}
            decisions={decisions}
            canControl={real && can(me!.role, "work.control")}
            owner={real && can(me!.role, "owner_only")}
            canCreate={!!me && can(me.role, "work.create")}
            initialView={parseView(v)}
            banner={
              <>
                {unplaced > 0 ? <CountryStrip count={unplaced} /> : null}
                {week !== undefined ? <MissedWeekLine week={week} /> : null}
                <SummaryUndeclaredLine tasks={undeclared} />
                {me && slotView ? <SlotsStrip views={viewsOf(slotView.slots.tasks, slotView.tasks).map((v) => (v.task?.start ? { ...v, task: { ...v.task, when: startOfJob(v.task.start, null, new Date()).text } } : v))} family={isFamilyKey(sp.family) ? sp.family : null} role={me.role} /> : null}
              </>
            }
            newTask={{
              assistantOn,
              systems: catalog.systems,
              actors: catalog.actors.map((a) => ({
                key: a.key,
                name: a.name,
                kind: a.kind,
              })),
            }}
          />
        </Frame>
      </LegoRoot>
    </>
  );
}

async function assistantOnNow(): Promise<boolean> {
  try {
    return (
      !isDemo(process.env) &&
      (await assistantConfigured()) &&
      !externalModelsOff()
    );
  } catch {
    return false;
  }
}
