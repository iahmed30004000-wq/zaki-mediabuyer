/**
 * «مهمة جديدة» and «تعديل الخطوات» as drawn (v6 · P4-1), and who is offered them: the blocks (kind · text box · arrows · cross), the question under a «قرّر», the row «ضيف خطوة», the four
 * questions with their big keys and the bar with the sentence and «اعتمد المهمة»; the «＋» offers the screen to the roles that hold `work.create` and the address is theirs alone.
 * Rendered on the server (no browser); the router and the toast are stand-ins.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, push: () => undefined, replace: () => undefined }), usePathname: () => "/tasks/new", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: () => undefined }) }));

import { NewJob, type DoerOption } from "@/components/tasks/new-job";
import { EditSteps } from "@/components/tasks/edit-steps";
import { PieceBuilder } from "@/components/tasks/piece-builder";
import { starterCatalog } from "@/core/pieces";
import { PLUS_ITEMS } from "@/components/shell/plus-sheet";
import { MAX_STEPS, type DraftStep } from "@/core/job-draft";
import { ROLES, canOpenPath, can } from "@/core/roles";
import { SEED_WORKFLOWS } from "@/core/workflow";
import { PAGE_GUIDE } from "@/lib/guide";

const count = (s: string, re: RegExp) => (s.match(re) ?? []).length;
const noop = () => undefined;
const steps: DraftStep[] = [
  { verb: "read", text: "اقرا المخزون" },
  { verb: "decide", text: "إذا المخزون قليل", elseGoto: 3 },
  { verb: "do", text: "نفّذ" },
  { verb: "tell", text: "ابعتلي تنبيه" },
];

describe("the chain of pieces", () => {
  const builder = (list: DraftStep[], extra: object = {}) => render(h(PieceBuilder, { steps: list, onChange: noop, catalog: starterCatalog(), ...extra }));

  it("one piece per step: its verb in the heavy weight, its words in a chip, and a joint between them (a tab down, a socket up)", () => {
    const out = builder(steps);
    expect(count(out, /role="group"[^>]*data-state=/g)).toBe(4);
    for (const kind of ["اقرا", "قرّر", "نفّذ", "بلّغ"]) expect(out).toContain(`>${kind}</span>`);
    expect(out).toContain(">اقرا المخزون<");
    expect(out).toContain('aria-label="نص الخطوة 2"');
    expect(count(out, /--zk-socket/g)).toBeGreaterThanOrEqual(1);
  });

  it("an old step is a free-text piece that stays editable: its words are a chip you tap", () => {
    const out = builder(steps);
    expect(count(out, /aria-label="نص الخطوة \d"/g)).toBe(4);
    expect(out).toContain("bg-surface-2"); // the quiet panel of the free text
  });

  it("the question under an old «قرّر»: «النهاية» or the step it goes to — and only that block has it", () => {
    const out = builder(steps);
    expect(count(out, /وإلا روح لـ/g)).toBe(1);
    // the «no» of step 2 points at step 4 (index 3)
    expect(out).toContain(">الخطوة 4<");
    expect(builder([{ verb: "decide", text: "إذا", }, { verb: "do", text: "x" }])).toContain(">النهاية<");
  });

  it("the dock: «＋ قطعة» and «جرّبها» above the bottom bar, and «شو بعدها؟» with three suggestions", () => {
    const out = builder(steps);
    expect(out).toContain("قطعة");
    expect(out).toContain("جرّبها");
    expect(out).toContain("شو بعدها؟");
    expect(out).toContain("كل القطع");
    expect(out).toContain("sticky");
    expect(out).toContain("bottom-20");
  });

  it("a piece switched off says so, and at the limit nothing more can be added", () => {
    const off = builder([{ verb: "do", text: "نفّذ", off: true }]);
    expect(off).toContain('data-state="off"');
    expect(off).toContain("line-through");
    const full = builder(Array.from({ length: MAX_STEPS }, () => ({ verb: "read" as const, text: "a" })));
    expect(full).toContain(`أقصى عدد قطع (${MAX_STEPS})`);
    expect(count(full, /disabled=""[^>]*>[^<]*<svg[^>]*>.*?قطعة/g) + count(full, /disabled=""/g)).toBeGreaterThan(0);
  });

  it("pieces of the catalog show their words as chips, with the verb apart: «اقرا الطلبات من نظام الطلبات»", () => {
    const list: DraftStep[] = [{ verb: "do", text: "اقرا الطلبات من نظام الطلبات", piece: "read", slots: { what: "الطلبات", sys: "orders" } }];
    const out = builder(list);
    expect(out).toContain(">اقرا</span>");
    expect(out).toContain(">الطلبات<");
    expect(out).toContain(">نظام الطلبات<");
    expect(out).toContain("bg-cat-4"); // the «جيب» family
    // an empty chip is a dashed «…», never a guess
    expect(builder([{ verb: "do", text: "x", piece: "read", slots: { sys: "orders" } }])).toContain("border-dashed");
  });

  it("the start piece is the first one and says when", () => {
    const out = builder(steps, { trigger: { label: "كل يوم 09:30" } });
    expect(out).toContain("إيمتى");
    expect(out).toContain("كل يوم 09:30");
    expect(out).toContain("bg-accent");
  });

  it("no pieces: it says what to do next, not a dead end", () => {
    const out = builder([]);
    expect(out).toContain("ما في قطع لسا");
    expect(out).toContain("＋ قطعة");
  });
});

describe("the screen", () => {
  const people: DoerOption[] = [
    { key: "claude", name: "Claude الرئيسي", kind: "agent", hint: "وكيل" },
    { key: "hermes", name: "هيرمز", kind: "agent", hint: "وكيل" },
    { key: "member1", name: "عضو الفريق", kind: "person", hint: "التأكيد" },
  ];

  it("the switch and the four questions, in order, each with its big keys; the people come from the directory", () => {
    const out = render(h(NewJob, { people }));
    expect(out).toContain('aria-label="كيف بدك تعملها"');
    expect(out).toContain("ابدأ فاضي");
    expect(out).toContain("احكيها بكلامك");
    expect(out).toContain("من قالب");
    for (const q of ["مين بدّه يعملها؟", "إيمتى؟", "شو تعمل؟ خطوة خطوة", "إيمتى أخبّرك؟", "شو نسمّيها؟"]) expect(out).toContain(q);
    for (const p of ["Claude الرئيسي", "هيرمز", "عضو الفريق"]) expect(out).toContain(p);
    for (const t of ["هلق", "مرة وحدة", "كل يوم", "كل ساعة", "كل أسبوع", "لفترة"]) expect(out).toContain(`<b class="text-base font-bold">${t}</b>`);
    for (const t of ["لما تخلص", "لما توقف أو تفوت", "بس لو في شي مهم"]) expect(out).toContain(t);
    // the first panel is the 1, the second the 2…
    expect(out.indexOf("مين بدّه يعملها؟")).toBeLessThan(out.indexOf("إيمتى؟"));
    expect(out.indexOf("إيمتى؟")).toBeLessThan(out.indexOf("شو تعمل؟ خطوة خطوة"));
    expect(out.indexOf("شو تعمل؟ خطوة خطوة")).toBeLessThan(out.indexOf("إيمتى أخبّرك؟"));
  });

  it("the «site by itself» is not offered when the directory has no row for it, and nothing is chosen at first: no tile is pressed for the doer", () => {
    const out = render(h(NewJob, { people }));
    expect(out).not.toContain("الموقع لحاله</b>");
    const who = out.slice(out.indexOf('id="q-who"'), out.indexOf('id="q-when"'));
    expect(count(who, /aria-pressed="true"/g)).toBe(0);
    expect(count(who, /aria-pressed="false"/g)).toBe(3);
  });

  it("«كل يوم» is the first choice for the time (09:30) and «لما توقف أو تفوت» for the telling", () => {
    const out = render(h(NewJob, { people }));
    const when = out.slice(out.indexOf('id="q-when"'), out.indexOf('id="q-steps"'));
    expect(when).toMatch(/aria-pressed="true"[^>]*><b class="text-base font-bold">كل يوم<\/b>/);
    expect(when).toContain('type="time"');
    expect(when).toContain('value="09:30"');
    expect(when).toContain("الأوقات كلها بتوقيت عمّان");
    const tell = out.slice(out.indexOf('id="q-tell"'), out.indexOf('id="q-name"'));
    expect(tell).toMatch(/aria-pressed="true"[^>]*><b class="text-base font-bold">لما توقف أو تفوت<\/b>/);
  });

  it("the bar: the draft in one sentence and the one primary key «اعتمد المهمة»", () => {
    const out = render(h(NewJob, { people }));
    expect(out).toContain("اعتمد المهمة");
    expect(out).toContain("مين؟ · كل يوم 09:30 · 0 خطوات · بخبّرك لما توقف أو تفوت");
    expect(count(out, /اعتمد المهمة/g)).toBe(1);
  });

  it("the name box and the kind of job (إعلانات · فريق وتشغيل)", () => {
    const out = render(h(NewJob, { people }));
    expect(out).toContain("اسم المهمة");
    expect(out).toContain("فريق وتشغيل");
    expect(out).toContain('aria-label="نوع المهمة"');
  });

  it("a team with nobody in it says where to add somebody", () => {
    expect(render(h(NewJob, { people: [] }))).toContain("الإعدادات ← الفريق");
  });

  it("no tool's name and no jargon in what the screen says", () => {
    const out = render(h(NewJob, { people }));
    for (const w of ["push_", "log_run", "cron", "MCP", "workflow", "ورك فلو", "handoff", "طابور", "Coolify", "_TOKEN"]) expect(out, w).not.toContain(w);
  });
});

describe("who is offered it, and where it lives", () => {
  it("«مهمة جديدة» is the first thing in the «＋», for the roles that hold `work.create` — and it points at a screen that exists", () => {
    const item = PLUS_ITEMS[0];
    expect(item).toMatchObject({ key: "new_job", href: "/tasks/new", label: "مهمة جديدة", cap: "work.create" });
    expect(existsSync(path.join(process.cwd(), "src", "app", "(app)", "tasks", "new", "page.tsx"))).toBe(true);
    expect(existsSync(path.join(process.cwd(), "src", "app", "(app)", "tasks", "[key]", "edit", "page.tsx"))).toBe(true);
    // the other two offers are the ones that were there (a person's task, a campaign launch)
    expect(PLUS_ITEMS.map((i) => i.key)).toEqual(["new_job", "person_task", "launch"]);
  });

  it("the address is the owner's and the manager's alone: nobody else opens it, even though they may read the jobs", () => {
    for (const role of ROLES) {
      expect(canOpenPath(role, "/tasks/new"), role).toBe(role === "OWNER" || role === "MANAGER");
      expect(can(role, "work.create"), role).toBe(role === "OWNER" || role === "MANAGER");
    }
    // the rest of «المهام» is as it was
    for (const role of ["OWNER", "MANAGER", "ADS_MANAGER", "OPS_MANAGER", "TEAM_LEAD", "ANALYST"] as const) expect(canOpenPath(role, "/tasks/day"), role).toBe(true);
    // a job whose key looks like «new-something» is still a job
    expect(canOpenPath("ADS_MANAGER", "/tasks/new-year-round")).toBe(true);
    expect(canOpenPath("OWNER", "/tasks/wf-a1b2c3/edit")).toBe(true);
  });

  it("the page guide of «المهام» points at the parts of the new screen", () => {
    const targets = PAGE_GUIDE.tasks.tour.map((s) => s.target);
    for (const t of ["who", "when", "steps", "tell", "save"]) expect(targets).toContain(t);
  });
});

describe("the edit screen", () => {
  const night = SEED_WORKFLOWS.find((s) => s.key === "night-round")!;
  const screen = () => render(h(EditSteps, { jobKey: "night-round", jobName: night.name, version: 1, graph: night.graph, executor: "claude_mcp", demo: true }));

  it("the drawing the job has, as pieces in the order they run, each with its words; nothing changed yet, so there is nothing to save", () => {
    const out = screen();
    expect(out).toContain("تعديل الخطوات");
    // the six steps of the drawing, each an old step shown as a free-text piece with its words in a chip
    expect(count(out, /role="group"[^>]*data-state=/g)).toBe(6);
    expect(out).toContain(">قراءة آخر 3 أيام كاملة<");
    expect(out).toContain(">فوق نقطة التعادل؟ تحت الهدف؟<");
    expect(out).toContain("ما تغيّر شي لسا");
    expect(out).toMatch(/<button[^>]*disabled=""[^>]*>احفظ<\/button>/);
  });

  it("no tool's name and no jargon", () => {
    const out = screen();
    for (const w of ["push_", "log_run", "cron", "MCP", "workflow", "ورك فلو", "handoff", "طابور"]) expect(out, w).not.toContain(w);
  });
});
