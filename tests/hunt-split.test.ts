/** D305 · «صيد المنتجات» is two hunts: each its own type, its own sources, its own «شفناه» log; the old single type stays, marked. */
import { describe, expect, it } from "vitest";
import { TASK_TYPES, taskType, typeDraft } from "@/core/task-types";

const NOW = new Date("2026-12-16T10:00:00.000Z");
const d = taskType("product_hunt_digital")!;
const m = taskType("product_hunt_manufacturing")!;

describe("the two hunts", () => {
  it("are two separate types next to the old one, which stays and says so", () => {
    expect(d.title).toBe("صيد المنتجات الرقمية");
    expect(m.title).toBe("صيد المنتجات التصنيعية");
    expect(taskType("product_hunt")!.hint).toMatch(/قديم/);
    expect(taskType("product_hunt")!.title).toMatch(/قديم/);
    expect(TASK_TYPES.map((t) => t.key)).toEqual(expect.arrayContaining(["product_hunt", "product_hunt_digital", "product_hunt_manufacturing"]));
  });
  it("each has its own sources and its own «شفناه» log in what the owner fills", () => {
    expect(d.needs.join(" ")).toMatch(/مصادر الصيد الرقمي/);
    expect(d.needs.join(" ")).toMatch(/شفناه.*الرقمي/);
    expect(m.needs.join(" ")).toMatch(/مصادر الصيد التصنيعي/);
    expect(m.needs.join(" ")).toMatch(/شفناه.*التصنيعي/);
    expect(m.needs.join(" ")).toMatch(/دورة الصيد/);
    expect(d.needs.join(" ")).not.toMatch(/دورة الصيد/);
  });
  it("the manufacturing result is the product, the suggested formulation, the platform of the idea and the link; its lines are the owner's own work lines, not names in the type", () => {
    const text = m.steps.map((s) => s.text).join(" ");
    for (const w of ["المنتج", "التركيبة", "منصة", "الرابط", "خطوط الصيد"]) expect(text).toContain(w);
    expect(d.steps.map((s) => s.text).join(" ")).not.toMatch(/التركيبة/);
  });
  it("each is a sound draft, and no number or name of the owner's is written in the types", () => {
    for (const t of [d, m]) {
      expect(typeDraft(t.key, NOW)).not.toBeNull();
      expect([t.title, t.hint, ...t.needs, ...t.steps.map((s) => s.text)].join(" ")).not.toMatch(/\d/);
    }
  });
});
