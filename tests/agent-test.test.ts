/**
 * T4 · D139 — «ربط ميوز»: the read-only «جرّب الاتصال» says only what is true and what to do next, the copy-paste examples are real calls (they pass the same checks the site
 * runs) with a PLACEHOLDER instead of a key, and the route reads without writing or sending anything.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { MUSE_TOKEN_PLACEHOLDER, agentTest, museExamples, type AgentTestFacts } from "@/core/agent-test";
import { LogRunInput } from "@/server/workflows";
import { toolAllowed } from "@/core/token-scopes";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: () => undefined }) }));

const NOW = new Date("2026-12-02T12:00:00Z");
const f = (over: Partial<AgentTestFacts> = {}): AgentTestFacts => ({ name: "ميوز", inDirectory: true, keys: 1, lastHeard: null, loggedRuns: 0, lastRunAt: null, jobs: 24, ...over });

describe("«جرّب الاتصال» for an agent", () => {
  it("walks the steps in order: not in the team → no key → key never used → heard but never logged → connected", () => {
    expect(agentTest(f({ inDirectory: false }), NOW).state).toBe("not_in_team");
    const noKey = agentTest(f({ keys: 0 }), NOW);
    expect(noKey).toMatchObject({ state: "no_key", ok: false });
    expect(noKey.say).toContain("24 مهمة");
    expect(noKey.next).toContain("اعمل مفتاح");
    expect(agentTest(f(), NOW).state).toBe("never_heard");
    const heard = agentTest(f({ lastHeard: new Date("2026-12-02T11:30:00Z") }), NOW);
    expect(heard).toMatchObject({ state: "heard_no_runs", ok: false });
    expect(heard.say).toContain("من 30 دقيقة");
    const ok = agentTest(f({ lastHeard: NOW, loggedRuns: 5, lastRunAt: new Date("2026-12-02T08:00:00Z") }), NOW);
    expect(ok).toMatchObject({ state: "connected", ok: true, next: null });
    expect(ok.say).toContain("من 4 ساعة");
  });
  it("is plain words", () => {
    for (const s of [f({ inDirectory: false }), f({ keys: 0 }), f(), f({ lastHeard: NOW })]) expect(JSON.stringify(agentTest(s, NOW))).not.toMatch(/webhook|cron|\bAPI\b|\bMCP\b|token/i);
  });
});

describe("the copy-paste examples", () => {
  const ex = museExamples("https://mb.example.test/");
  it("point at the site's own /mcp and carry a placeholder, never a key", () => {
    expect(ex.url).toBe("https://mb.example.test/mcp");
    for (const t of [ex.mcp, ex.start, ex.end]) expect(t).toContain(MUSE_TOKEN_PLACEHOLDER);
    expect(`${ex.mcp}${ex.start}${ex.end}`).not.toMatch(/mbm_[A-Za-z0-9]{20,}/);
  });
  it("the two calls are valid log_run calls, with the same ref, and the key of a Muse token may call it", () => {
    const body = (s: string) => JSON.parse(/-d '(.*)'$/s.exec(s)![1]!) as { method: string; params: { name: string; arguments: unknown } };
    const a = body(ex.start);
    const b = body(ex.end);
    for (const x of [a, b]) {
      expect(x.method).toBe("tools/call");
      expect(x.params.name).toBe("log_run");
      expect(LogRunInput.safeParse(x.params.arguments).success).toBe(true);
    }
    expect((a.params.arguments as { ref: string }).ref).toBe((b.params.arguments as { ref: string }).ref);
    expect((a.params.arguments as { status: string }).status).toBe("running");
    expect((b.params.arguments as { status: string }).status).toBe("ok");
    // the scopes the card asks for (src/components/settings/muse-link.tsx)
    const scopes = ["mcp:read", "mcp:run", "mcp:ask", "mcp:tasks", "mcp:handoff"];
    expect(toolAllowed(scopes, "log_run")).toBe(true);
    expect(toolAllowed(scopes, "get_jobs")).toBe(true);
    expect(toolAllowed(scopes, "push_metrics")).toBe(false);
  });
});

describe("the card", () => {
  it("renders the key button, the test button and the instructions with the placeholder (no key)", async () => {
    const { MuseLink } = await import("@/components/settings/muse-link");
    const out = renderToStaticMarkup(createElement(MuseLink, { examples: museExamples("https://mb.example.test") }));
    expect(out).toContain("اعمل مفتاح لميوز");
    expect(out).toContain("جرّب الاتصال");
    expect(out).toContain("كيف ميوز بيسجّل؟");
    expect(out).toContain(MUSE_TOKEN_PLACEHOLDER);
  });
});
