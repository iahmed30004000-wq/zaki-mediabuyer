/** المهام (D340): the owner's drawing — the chips with their counts, every family a coloured section with ALL its cards (name · when · state), the hunt in two columns, and the views as a small list. Invented tasks. */
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }), usePathname: () => "/tasks", useSearchParams: () => new URLSearchParams() }));

import { SlotsStrip } from "@/components/tasks/slots-strip";
import { TASK_SLOTS, viewsOf, type SlotTask } from "@/core/task-slots";
import { ViewBar } from "@/lego/tasks/views/view-bar";
import { VIEWS, DEFAULT_VIEW } from "@/lego/tasks/views/model";

const tasks: SlotTask[] = [
  { key: "digital-hunt", name: "x", number: 92, enabled: false, when: "لحالو، بكبسة منك" },
  { key: "evening-post", name: "y", number: 44, enabled: true, when: "كل يوم، 20:00" },
];
const views = viewsOf(TASK_SLOTS, tasks);
const html = (family: string | null = null) => render(h(SlotsStrip, { views, family, role: "OWNER" }));
const text = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("the tasks page as the owner drew it", () => {
  it("shows all 17 cards at once, no fold: the chips say how many each family has (الكل 17)", () => {
    const out = html();
    expect(out).not.toContain("<details");
    expect((out.match(/<li><a |<li><div /g) ?? []).length).toBe(17);
    expect(text(out)).toMatch(/الكل 17 مهمة/);
    for (const [f, n] of [["الصيد", 3], ["الصفحات والمؤثرين", 3], ["البنات والفريق", 4], ["التشغيل", 3], ["التقارير والفحص", 4]] as const) expect(text(out), f).toContain(`${f} ${n} مهمة`);
  });
  it("each family is a section with its own colour, its name and its count", () => {
    const out = html();
    for (const c of ["bg-cat-1", "bg-cat-2", "bg-cat-3", "bg-cat-4", "bg-cat-5"]) expect(out).toContain(c);
    expect((out.match(/<h2 /g) ?? []).length).toBe(5);
  });
  it("each card says its name, when it runs (when the task is there) and its state in a word; a slot with no task says so", () => {
    const out = text(html());
    expect(out).toContain("صيد المنتجات الرقمية");
    expect(out).toContain("لحالو، بكبسة منك");
    expect(out).toContain("مطفية");
    expect(out).toContain("كل يوم، 20:00");
    expect(out).toContain("شغّالة");
    expect(out).toContain("ما إلها مهمة لسا");
  });
  it("the hunt is two columns: digital on one side, manufacturing (with the China pricing) on the other", () => {
    const out = html("hunt");
    const t = text(out);
    expect(t.indexOf("رقمية")).toBeGreaterThan(-1);
    expect(t.indexOf("صيد المنتجات الرقمية")).toBeGreaterThan(t.indexOf("رقمية"));
    expect(t.indexOf("صيد المنتجات التصنيعية")).toBeGreaterThan(t.indexOf("تصنيعية"));
    expect(t.indexOf("تسعير منتجات الصين")).toBeGreaterThan(t.indexOf("صيد المنتجات التصنيعية"));
    expect((out.match(/<li><a |<li><div /g) ?? []).length).toBe(3);
  });
  it("the family in the address narrows to that family", () => {
    expect((html("team").match(/<li><a |<li><div /g) ?? []).length).toBe(4);
  });
});

describe("the ways to look at the tasks", () => {
  it("the cards are the default and the others are a small list under one line, not a row of buttons", () => {
    expect(DEFAULT_VIEW).toBe("cards");
    const out = render(h(ViewBar, { view: "cards", onView: () => undefined, q: "", onQ: () => undefined }));
    expect(out).toContain("<details");
    expect(text(out)).toContain("طريقة العرض: بطاقات");
    for (const v of VIEWS) expect(out).toContain(`data-view="${v.id}"`);
    expect(out).not.toContain('class="days tkv-sw"');
  });
  it("the page no longer hides the cards behind «خانات المهام»", () => {
    expect(readFileSync("src/components/tasks/slots-strip.tsx", "utf8")).not.toContain("<details");
  });
});

describe("when a task runs, in words", async () => {
  const { withWhen } = await import("../src/app/(app)/tasks/slot-when");
  const NOW = new Date("2026-12-16T10:00:00Z");
  const task = (start: SlotTask["start"]): SlotTask => ({ key: "k", name: "n", number: 44, enabled: true, start });
  const when = (start: SlotTask["start"]) => withWhen(viewsOf(TASK_SLOTS, [task(start)]), NOW).find((v) => v.slot.id === "t44")!.task!.when;
  it("a cron, a one-time start, a manual one and the task's own words", () => {
    expect(when({ schedule: "0 20 * * *", scheduleText: null, kind: "recurring", runsAt: null })).toBe("كل يوم، 20:00");
    expect(when({ schedule: null, scheduleText: null, kind: "manual", runsAt: null })).toBe("بكبسة منك");
    expect(when({ schedule: "0 9 */9 * *", scheduleText: "كل 9 أيام", kind: "recurring", runsAt: null })).toBe("كل 9 أيام");
    expect(when({ schedule: null, scheduleText: null, kind: "once", runsAt: "2026-12-17T07:00:00.000Z" })).toContain("مرة وحدة");
  });
  it("a slot with no task has no «when» and the others are untouched", () => {
    const out = withWhen(viewsOf(TASK_SLOTS, [task({ schedule: "0 20 * * *", scheduleText: null, kind: "recurring", runsAt: null })]), NOW);
    expect(out.filter((v) => v.task?.when).map((v) => v.slot.id)).toEqual(["t44"]);
  });
});

describe("a slot the owner moved into the hunt", () => {
  it("is not lost: it has a third list", () => {
    const moved = TASK_SLOTS.map((s) => (s.id === "t44" ? { ...s, family: "hunt" as const } : s));
    const out = render(h(SlotsStrip, { views: viewsOf(moved, []), family: "hunt", role: "OWNER" }));
    expect((out.match(/<li><a |<li><div /g) ?? []).length).toBe(4);
    expect(text(out)).toContain("تانية");
  });
  it("a family with no slot says so", () => {
    const none = TASK_SLOTS.filter((s) => s.family !== "ops");
    expect(text(render(h(SlotsStrip, { views: viewsOf(none, []), family: "ops", role: "OWNER" })))).toContain("ما في مهام بهالعيلة");
  });
});
