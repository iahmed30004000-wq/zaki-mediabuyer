import { LiveRefresh } from "@/components/tasks/live";
import { isDemo } from "@/core/readiness";
import { can } from "@/core/roles";
import { LegoRoot } from "@/lego";
import { mapTasks } from "@/lego/adapter";
import { Frame, TasksScreen, parseView } from "@/lego/tasks";
import { assistantConfigured, externalModelsOff } from "@/server/assistant/config";
import { currentCaller, requirePage } from "@/server/auth";
import { loadPieceCatalog } from "@/server/lego";
import { loadTasksInput } from "./load-list";

export const metadata = { title: "المهام" };
export const dynamic = "force-dynamic";

/**
 * المهام (LEGO PARITY · P3-2): THE TASKS LIST like the mockup and nothing else — a card per task with the mini chain of its pieces, when it starts, the switch, the state pill and who carries it out. The cards move with the REAL run
 * (the page follows what is going on by itself: the live answer every 5 seconds while a run goes). The old tabs (هلق · جدول اليوم · كل المهام · النتائج) are not tabs of this page any more: the day board, the whole list, the results and the team's
 * tasks still open at their own addresses, and each task's page links to them.
 */
export default async function TasksPage({ searchParams: searchParamsP }: { searchParams: Promise<{ v?: string | string[] }> }) {
  await requirePage("work.view");
  const { v } = await searchParamsP;
  const me = await currentCaller();
  const [input, catalog, assistantOn] = await Promise.all([loadTasksInput(), loadPieceCatalog(), assistantOnNow()]);
  const data = mapTasks(input);
  const real = !!me && !me.demo;
  return (
    <LegoRoot>
      <LiveRefresh />
      <Frame>
        <TasksScreen
          data={data}
          canControl={real && can(me!.role, "work.control")}
          owner={real && can(me!.role, "owner_only")}
          canCreate={!!me && can(me.role, "work.create")}
          initialView={parseView(v)}
          newTask={{ assistantOn, systems: catalog.systems, actors: catalog.actors.map((a) => ({ key: a.key, name: a.name, kind: a.kind })) }}
        />
      </Frame>
    </LegoRoot>
  );
}

async function assistantOnNow(): Promise<boolean> {
  try {
    return !isDemo(process.env) && (await assistantConfigured()) && !externalModelsOff();
  } catch {
    return false;
  }
}

