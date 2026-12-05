/**
 * D210 · و — the order of the task's page on the phone: the head (name · badge · the line «schedule · who · where · last run»), the steps ONCE (each opens in place on its own sheet), then — folded — «وين وكيف» and «آخر التشغيلات»,
 * with the bar at the bottom (+ piece · try). The step table, the drawing and the list of step sheets are not drawn a second and third time; nothing they said is lost (it is on the step's own sheet).
 */
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, push: () => undefined, replace: () => undefined }), usePathname: () => "/tasks/t3", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: () => undefined }), ToastProvider: ({ children }: { children: unknown }) => children }));
vi.mock("next/font/google", () => ({ Baloo_Bhaijaan_2: () => ({ variable: "baloo-var" }) }));

import { mapTasks } from "@/lego/adapter";
import { TaskPage, TaskRuns } from "@/lego/tasks/task-page";
import { BUILDER_JOB, BUILDER_NAME, builderCatalog, builderGraph, builderInput, builderRules } from "@/lego/fixtures";
import { stepSheetInfo } from "@/core/job-sheet";
import fs from "node:fs";

const props = (over: object = {}) => ({
  data: mapTasks(builderInput()),
  jobKey: BUILDER_JOB,
  name: BUILDER_NAME,
  enabled: true,
  version: 1,
  executor: "agent",
  graph: builderGraph(),
  demo: false,
  owner: true,
  canControl: false,
  recipe: false,
  catalog: builderCatalog(),
  event: null,
  jobDoer: "claude",
  notLine: null,
  nodeRun: {},
  sheet: {},
  meta: { assignee: "Claude", place: "سوريا · متجر سوريا", last: { state: "done", at: "2026-11-09T10:00:00.000Z" } },
  rules: builderRules(),
  today: "2026-11-10",
  nowIso: "2026-11-10T02:24:00.000Z",
  ...over,
});
const page = (over: object = {}) => render(h(QueryClientProvider, { client: new QueryClient() }, h(TaskPage, props(over) as never)));

describe("the head and the steps", () => {
  it("the line under the name says the schedule · who runs it · where it works · the last run", () => {
    const out = page();
    expect(out).toContain('class="tk-meta"');
    expect(out).toMatch(/tk-meta[^>]*>[^<]*Claude · سوريا · متجر سوريا · آخر تشغيل: /);
    expect(page({ meta: { assignee: null, place: null, last: null } })).toContain("ما اشتغلت لسا");
  });
  it("the steps are listed once, and the runs are not part of the builder any more (they have their own fold, under «وين وكيف»)", () => {
    const out = page();
    expect(out).toContain('class="chain');
    expect(out).not.toContain("آخر التشغيلات");
    expect(out).not.toContain("كل التشغيلات والنتائج");
    expect(out).not.toContain("الرسمة");
  });
});

describe("«آخر التشغيلات» is a fold", () => {
  const T = mapTasks(builderInput()).T;
  const run = { id: "r1", state: "done" as const, startedAt: "2026-11-09T10:00:00.000Z", duration: "٣ دقايق", line: null, href: "/tasks/x/runs/r1" };
  const view = (over: object = {}) => render(h(QueryClientProvider, { client: new QueryClient() }, h(TaskRuns, { jobKey: "x", runs: [run], live: null, canControl: false, ps: [], T, ...over } as never)));
  it("closed while nothing is going, with the count on the summary; each run is a link to its page; the link to all of them is there", () => {
    const out = view();
    expect(out).toMatch(/<details class="tk-fold">/);
    expect(out).toContain("آخر التشغيلات");
    expect(out).toContain("1 تشغيلات");
    expect(out).toContain('href="/tasks/x/runs/r1"');
    expect(out).toContain("كل التشغيلات والنتائج");
  });
  it("open while a run is going, with its sentence", () => {
    const out = view({ live: { id: "r2", state: "run", sentence: "الخطوة 2 من 3", actions: [] } });
    expect(out).toMatch(/<details class="tk-fold" open/);
    expect(out).toContain("الخطوة 2 من 3");
  });
  it("no run yet says so", () => {
    expect(view({ runs: [] })).toContain("ما اشتغلت لسا");
  });
});

describe("the sheet of a step carries what the table carried", () => {
  it("who starts it · to whom it hands · where the result goes · how long (expected · real) — by the id of the step", () => {
    const g = { nodes: [{ id: "start", type: "trigger" as const, label: "كل يوم" }, { id: "a", type: "step" as const, label: "اقرا", startedBy: "claude", handoffTo: "owner", expectedMin: 5 }], edges: [{ from: "start", to: "a" }] };
    expect(stepSheetInfo(g as never, {}, null, { steps: { a: { min: 4.5 } } }).a).toMatchObject({ by: "Claude", to: "المالك", expectedMin: 5, actualMin: 4.5 });
  });
  it("the page's source opens a step in place for everybody (not only the owner) and shows the proof or «ما وصل تأكيد»", () => {
    const src = fs.readFileSync("src/lego/tasks/task-page.tsx", "utf8");
    expect(src).toContain("onClick={() => !R && setSel(sel === i ? null : i)}");
    expect(src).toContain("ما وصل تأكيد");
    expect(src).toContain('["الدليل"');
  });
});
