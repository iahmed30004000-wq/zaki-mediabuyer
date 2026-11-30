"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { LegoRoot, mapGoals } from "@/lego";
import { LegoOfficeScreen } from "@/lego/office";
import { GoalStrip, LegoRulesScreen } from "@/lego/rules";
import { Frame, TasksScreen } from "@/lego/tasks";
import { FIXTURE_DECISIONS, FIXTURE_GOALS, FIXTURE_JOBS, FIXTURE_OFFICE, FIXTURE_RULES, OFFICE_STEPS, RULES_STEPS, TASK_STEPS, VIDEO_TASK, fixtureTasks, officeWorldAt, parityNow, rulesCatchesAt, videoCardAt } from "@/lego/fixtures";

/** The real 3D world, loaded in the browser only (like the production office). */
const World3D = dynamic(() => import("@/components/ui/world/world-3d").then((m) => m.World3D), { ssr: false, loading: () => <p className="note">عم نجهّز المكتب…</p> });

/** Walks `steps` steps, one every `every` ms, starting once `ready()` says so (checked every 250 ms). The sequence itself is src/lego/fixtures/live.ts. */
function useSteps(steps: number, every: number, ready: () => boolean = () => true): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    let i = 0;
    const tick = () => {
      i += 1;
      setN(i);
      if (i < steps - 1) t = setTimeout(tick, every);
    };
    const wait = setInterval(() => {
      if (!ready()) return;
      clearInterval(wait);
      t = setTimeout(tick, every);
    }, 250);
    return () => {
      clearInterval(wait);
      if (t) clearTimeout(t);
    };
    // the sequence starts once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return n;
}

const map3dReady = () => !!document.querySelector('[data-world="3d"]') && !document.querySelector('[data-world="3d"] p');

function LiveOffice() {
  const qc = useQueryClient();
  const n = useSteps(OFFICE_STEPS, 700, map3dReady);
  const world = officeWorldAt(n);
  // the 3D world reads the snapshot from the query cache (src/components/ui/world/use-world.ts): the harness is the one that "polls"
  useEffect(() => {
    qc.setQueryData(["world"], world);
  }, [qc, world]);
  const goals = mapGoals({ goals: FIXTURE_GOALS, now: parityNow() });
  return <LegoOfficeScreen view={FIXTURE_OFFICE} world={world} renderMap={(h) => <World3D initial={officeWorldAt(0)} live={false} onDesk={h.onDesk} />} items={FIXTURE_DECISIONS} decisionCount={FIXTURE_DECISIONS.length} goals={goals} canEdit={false} />;
}

/** The list of tasks; one card («جولة الليل للحملات») runs piece by piece, stops at the fourth (Claude takes it over) and finishes the lap. */
function LiveTasks() {
  const n = useSteps(TASK_STEPS, 480);
  // the card that moves sits in the middle of the screen (the harness scrolls to it once; the screens never scroll themselves)
  useEffect(() => {
    document.querySelector(`[data-id="${VIDEO_TASK}"]`)?.scrollIntoView({ block: "center" });
  }, []);
  return (
    <Frame>
      <TasksScreen data={fixtureTasks({ [VIDEO_TASK]: videoCardAt(n) })} canControl={false} owner={false} canCreate={false} newTask={{ assistantOn: false, systems: [], actors: [] }} />
    </Frame>
  );
}

function LiveRules() {
  const n = useSteps(RULES_STEPS, 700);
  // a catch is news for 12 s after `now` (src/core/rule-catches.ts `FRESH_MS`): `now` is the moment the page opened, the catches carry it
  const [now, setNow] = useState(() => parityNow());
  useEffect(() => setNow(new Date()), []);
  const goals = mapGoals({ goals: FIXTURE_GOALS, now: parityNow() });
  return (
    <LegoRulesScreen rules={FIXTURE_RULES} jobs={FIXTURE_JOBS} canEdit={false} catches={rulesCatchesAt(n, now)}>
      <GoalStrip goals={goals} />
    </LegoRulesScreen>
  );
}

export function ParityLive({ seg }: { seg: "office" | "tasks" | "rules" }) {
  return <LegoRoot>{seg === "office" ? <LiveOffice /> : seg === "rules" ? <LiveRules /> : <LiveTasks />}</LegoRoot>;
}
