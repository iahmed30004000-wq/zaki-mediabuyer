/**
 * LEGO PARITY T1 — the two real differences the builder screen's diff found (docs/lego/parity/T1/NOTES.md): the gap before the «+» of the trigger row, and the pictures of the team in the builder's harness data.
 */
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, push: () => undefined, replace: () => undefined }), usePathname: () => "/tasks/t3", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: () => undefined }), ToastProvider: ({ children }: { children: unknown }) => children }));
vi.mock("next/font/google", () => ({ Baloo_Bhaijaan_2: () => ({ variable: "baloo-var" }) }));

import { mapTasks } from "@/lego/adapter";
import { TaskPage } from "@/lego/tasks/task-page";
import { BUILDER_JOB, BUILDER_NAME, builderCatalog, builderGraph, builderInput, builderRules } from "@/lego/fixtures";

const page = () =>
  render(
    h(
      QueryClientProvider,
      { client: new QueryClient() },
      h(TaskPage, {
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
        sheet: {},
        meta: { assignee: null, place: null, last: null },
        nodeRun: {},
        rules: builderRules(),
        today: "2026-11-10",
        nowIso: "2026-11-10T02:24:00.000Z",
      } as never),
    ),
  );

describe("the builder's trigger row (mockup trigH)", () => {
  const html = page();
  it("writes its chips with a space between them, the one before «+» included (the mockup's template strings do)", () => {
    expect(html).toContain('</button> <button type="button" class="chip plus"');
  });
  it("draws the claude desk with its picture, like the office does (the harness gave the builder no avatars)", () => {
    expect(html).toContain("/world/chars/claude.webp");
  });
});
