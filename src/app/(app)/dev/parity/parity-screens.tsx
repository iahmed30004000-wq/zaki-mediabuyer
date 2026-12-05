"use client";

import { LegoRoot, mapGoals } from "@/lego";
import { LegoOfficeScreen } from "@/lego/office";
import { GoalStrip, LegoRulesScreen } from "@/lego/rules";
import { mapTasks } from "@/lego/adapter";
import { Frame, TasksScreen } from "@/lego/tasks";
import { TaskPage } from "@/lego/tasks/task-page";
import {
  FIXTURE_CATCHES_TODAY,
  FIXTURE_DECISIONS,
  FIXTURE_GOALS,
  FIXTURE_JOBS,
  FIXTURE_OFFICE,
  FIXTURE_RULES,
  FIXTURE_WORLD,
  BUILDER_JOB,
  BUILDER_NAME,
  builderCatalog,
  builderGraph,
  builderInput,
  builderRules,
  fixtureTasks,
  fixtureTasksViews,
  parityNow,
} from "@/lego/fixtures";

/** The map is the one part that is not compared (the mockup's is a three.js canvas that needs the network): a frame of the same size stands in. */
const MapFrame = () => (
  <div id="parity-map" className="w3d" style={{ background: "grey" }} />
);

/** The screens with the mockup's seed data and no network. The screenshot script crops to `.shl-main > .lego` (the page's own root, exactly what a production route renders). */
export function ParityScreens({ screen }: { screen: string }) {
  const goals = mapGoals({ goals: FIXTURE_GOALS, now: parityNow(), canEdit: true, edit: { counts: [], tasks: [], products: [] } });
  return (
    <LegoRoot>
      {screen === "office" ? (
        <LegoOfficeScreen
          view={FIXTURE_OFFICE}
          world={FIXTURE_WORLD}
          renderMap={() => <MapFrame />}
          items={FIXTURE_DECISIONS}
          decisionCount={FIXTURE_DECISIONS.length}
          goals={goals}
          canEdit
        />
      ) : null}
      {screen === "tasks" ? (
        <Frame>
          <TasksScreen data={fixtureTasks()} canControl={false} owner canCreate newTask={{ assistantOn: false, systems: [], actors: [] }} />
        </Frame>
      ) : null}
      {screen === "tasks-views" ? (
        <Frame>
          <TasksScreen data={fixtureTasksViews()} canControl={false} owner canCreate newTask={{ assistantOn: false, systems: [], actors: [] }} frozenClock />
        </Frame>
      ) : null}
      {screen === "builder" ? (
        <TaskPage
          data={mapTasks(builderInput())}
          jobKey={BUILDER_JOB}
          name={BUILDER_NAME}
          enabled
          version={1}
          sheet={{}}
          meta={{ assignee: null, place: null, last: null }}
          executor="agent"
          graph={builderGraph()}
          demo={false}
          owner
          canControl={false}
          recipe={false}
          catalog={builderCatalog()}
          event={null}
          jobDoer="claude"
          notLine={null}
          nodeRun={{}}
          rules={builderRules()}
          today="2026-11-10"
          nowIso={parityNow().toISOString()}
        />
      ) : null}
      {screen === "rules" ? (
        <LegoRulesScreen
          rules={FIXTURE_RULES}
          jobs={FIXTURE_JOBS}
          canEdit
          catches={{
            ok: true,
            now: parityNow().toISOString(),
            catches: [],
            today: FIXTURE_CATCHES_TODAY,
          }}
        >
          <GoalStrip goals={goals} />
        </LegoRulesScreen>
      ) : null}
    </LegoRoot>
  );
}
