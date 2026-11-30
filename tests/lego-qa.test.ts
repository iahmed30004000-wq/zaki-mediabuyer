/**
 * LEGO QA — the owner changed a desk's logo or character and «ما بتظهر»: the pickers opened from a desk sheet sat BEHIND it (the office sheet's wrapper was a stacking context at z-index 70,
 * the picker's own sheet at 41), and the tasks screens never drew the picture at all. These keep both fixed, and the upload says in words when it cannot write.
 */
import { createElement as createEl, type ReactElement } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/auth", async () => {
  const actual = await vi.importActual<typeof import("@/server/auth")>("@/server/auth");
  return { ...actual, requireCapability: async () => ({ id: "u1", role: "OWNER", demo: false }) };
});

// a database that cannot be written (the one thing that can still make a save fail)
vi.mock("@/server/db", () => {
  const down = async () => {
    throw new Error("db down");
  };
  return { db: { worldImage: { findUnique: down, count: down, create: down, findMany: down } } };
});

import { OfficeSheet } from "@/lego/office/layer";
import { buildActors } from "@/lego/tasks/actors";
import { POST as upload } from "@/app/api/world/upload/route";
import type { DirEntry } from "@/core/directory";

const h_ = createEl as unknown as (type: unknown, props?: object | null, ...children: unknown[]) => ReactElement;
const entry = (over: Partial<DirEntry>): DirEntry => ({ key: "hermes", name: "هيرمس", kind: "agent", team: null, userId: null, hasTelegram: false, active: true, ...over });

describe("the office sheet does not trap what opens from inside it", () => {
  it("draws the scrim and the sheet directly (no wrapper that makes a stacking context above the pickers and the toast)", () => {
    const html = render(h_(OfficeSheet, { open: true, title: "t", onClose: () => undefined }, h_("p", null, "x")));
    expect(html.startsWith('<div id="scrim"')).toBe(true);
    expect(html).not.toContain("z-index:70");
    expect(render(h_(OfficeSheet, { open: false, title: "t", onClose: () => undefined }, null))).toBe("");
  });
  it("the layer file keeps no z-index of its own", () => {
    expect(fs.readFileSync(path.join(process.cwd(), "src/lego/office/layer.tsx"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "")).not.toMatch(/zIndex/);
  });
});

describe("the tasks screens draw the picture a desk was given", () => {
  it("an own picture (a preset or an upload) becomes the actor's img", () => {
    const A = buildActors([entry({ avatarUrl: "/api/world/files/0123abcd.png" }), entry({ key: "muse", name: "ميوز", avatarUrl: "/world/chars/muse.webp" })]);
    expect(A.hermes?.img).toBe("/api/world/files/0123abcd.png");
    expect(A.muse?.img).toBe("/world/chars/muse.webp");
  });
  it("nothing, or an address from outside, stays the drawn character", () => {
    const A = buildActors([entry({}), entry({ key: "claude", name: "Claude", avatarUrl: "https://evil.example/x.png" })]);
    expect(A.hermes?.img).toBeUndefined();
    expect(A.claude?.img).toBeUndefined();
  });
});

describe("the upload says it in words when the picture cannot be kept", () => {
  it("answers 500 with a plain Arabic sentence (no mention of a disk), never the generic one", async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
    const body = Buffer.concat([Buffer.from('--zz\r\ncontent-disposition: form-data; name="file"; filename="a.png"\r\ncontent-type: image/png\r\n\r\n'), png, Buffer.from("\r\n--zz--\r\n")]);
    const res = await upload(new Request("http://localhost/api/world/upload", { method: "POST", headers: { "content-type": "multipart/form-data; boundary=zz" }, body }));
    expect(res.status).toBe(500);
    const out = (await res.json()) as { error: string };
    expect(out.error).toContain("ما قدرت أحفظ الصورة");
    expect(out.error).not.toMatch(/مجلد|تخزين|سيرفر/);
    expect(out.error).not.toContain("صار خطأ، جرّب");
  });
});

describe("the audit's small fixes stay fixed (source guards)", () => {
  const read = (f: string) => fs.readFileSync(path.join(process.cwd(), f), "utf8");
  it("the «بانتظارك» strip sits in the page column's flow, never fixed over a page's title bar", () => {
    const ringer = read("src/components/approvals/approval-ringer.tsx");
    expect(ringer).not.toMatch(/className="fixed[^"]*top-\[4\.75rem\]/);
    const layout = read("src/app/(app)/layout.tsx");
    expect(layout.indexOf("<ApprovalRinger />")).toBeGreaterThan(layout.indexOf("banner={"));
    expect(layout.indexOf("<ApprovalRinger />")).toBeLessThan(layout.indexOf("</LegoShell>"));
    // a role without an inbox is not polled for decisions (it would only get a 403 on every page)
    expect(layout).toMatch(/can\(me\.role, "inbox\.view"\) \? <ApprovalRinger \/>/);
  });
  it("a sheet that sends the person to another page does not close first (its Back cancelled the push)", () => {
    const sheets = read("src/lego/tasks/task-sheets.tsx");
    expect(sheets).toMatch(/if \(after\) return after\(\);\s*onClose\(\);/);
    const nt = read("src/lego/tasks/new-task.tsx");
    expect(nt).not.toMatch(/onClose\(\);\s*router\.push/);
    expect(nt).not.toMatch(/onClick=\{\(\) => \{ onClose\(\); router\.push/);
  });
  it("the task page opens on the builder (its title bar), the old settings come after it", () => {
    const page = read("src/app/(app)/tasks/[key]/page.tsx");
    expect(page.indexOf("<LegoRoot>")).toBeLessThan(page.indexOf("<DoerPick"));
    expect(page.indexOf("<LegoRoot>")).toBeLessThan(page.indexOf("<WeekStrip"));
  });
  it("the boards of the team's tasks wrap on a phone instead of scrolling the page sideways", () => {
    expect(read("src/components/tasks/tasks-board.tsx")).toMatch(/<Segmented className="max-w-full flex-wrap" label="اللوحات"/);
  });
});

describe("two sheets open at once (a picker over a desk sheet)", () => {
  it("Escape and Tab belong to the sheet on top only, so Back is asked once, not twice", () => {
    const src = fs.readFileSync(path.join(process.cwd(), "src/lego/sheets/sheet.tsx"), "utf8");
    expect(src).toContain("openStack.push(id)");
    expect(src).toContain("openStack.splice(at, 1)");
    expect(src).toMatch(/openStack\[openStack\.length - 1\] !== me\.current/);
  });
});
