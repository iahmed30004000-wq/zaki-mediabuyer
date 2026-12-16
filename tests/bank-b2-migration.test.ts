/** B2 · the migration of the bank: additive only, every new column nullable or defaulted, an exact rollback, and the schema says the same. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const dir = "prisma/migrations/20270101090000_video_bank_flow";
const up = readFileSync(`${dir}/migration.sql`, "utf8");
const down = readFileSync(`${dir}/rollback.sql`, "utf8");
const schema = readFileSync("prisma/schema.prisma", "utf8");
const statements = (sql: string) =>
  sql
    .split("\n")
    .filter((l) => !l.trim().startsWith("--"))
    .join("\n")
    .split(";")
    .map((x) => x.trim())
    .filter(Boolean);
const added = [...up.matchAll(/ADD COLUMN "(\w+)" ([A-Z0-9()]+)([^;]*);/g)].map((m) => ({ name: m[1]!, type: m[2]!, rest: m[3]! }));

describe("the bank migration", () => {
  it("only adds: columns and indexes on VideoBankItem, no drop, update, delete, rename or type change", () => {
    for (const s of statements(up)) expect(s).toMatch(/^(ALTER TABLE "VideoBankItem" ADD COLUMN|CREATE (UNIQUE )?INDEX )/);
    expect(up).not.toMatch(/\b(DROP|UPDATE|DELETE|TRUNCATE|RENAME|SET NOT NULL|ALTER COLUMN)\b/i);
  });
  it("every new column is NULLABLE or has a default, so an existing row reads as before", () => {
    expect(added.length).toBe(11);
    for (const c of added) expect(c.rest.includes("NOT NULL") ? c.rest.includes("DEFAULT") : true).toBe(true);
    expect(added.filter((c) => c.rest.includes("NOT NULL")).map((c) => c.name)).toEqual(["wrongedTimes"]);
  });
  it("the unique name is made of product, number, day and maker; rows made before it hold NULLs there, which never collide", () => {
    expect(up).toContain('CREATE UNIQUE INDEX "VideoBankItem_productCode_videoNumber_dayTag_maker_key" ON "VideoBankItem"("productCode", "videoNumber", "dayTag", "maker")');
    for (const n of ["videoNumber", "dayTag", "maker"]) expect(added.find((c) => c.name === n)?.rest).not.toContain("NOT NULL");
  });
  it("the rollback undoes every column and index it made, and the schema declares them all", () => {
    for (const c of added) {
      expect(down).toContain(`DROP COLUMN "${c.name}"`);
      expect(schema).toMatch(new RegExp(`model VideoBankItem \\{[\\s\\S]*?\\n  ${c.name}\\s`));
    }
    expect(down).toContain('DROP INDEX "VideoBankItem_productCode_videoNumber_dayTag_maker_key"');
    expect(down).toContain('DROP INDEX "VideoBankItem_country_productCode_flowStatus_idx"');
    expect(schema).toContain("@@unique([productCode, videoNumber, dayTag, maker])");
    expect(schema).toContain("@@index([country, productCode, flowStatus])");
  });
  it("the old status is untouched and there is no place for pictures (text and a video link only)", () => {
    expect(up).not.toMatch(/"status"/);
    const model = schema.slice(schema.indexOf("model VideoBankItem"), schema.indexOf("model Workflow")).split("\n").filter((l) => !l.trim().startsWith("///")).join("\n");
    expect(up.replace(/^--.*$/gm, "") + model).not.toMatch(/picture|image/i);
    expect(schema).toMatch(/status\s+String\s+@default\("bank"\)/);
  });
});
