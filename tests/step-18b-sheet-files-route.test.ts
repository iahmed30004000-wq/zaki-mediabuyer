/** Step 18-b · the door of the sheet list: only the owner writes, only the owner reads the links, the demo writes nothing. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ role: "OWNER" as string, demo: false, saved: [] as unknown[] }));
vi.mock("@/server/auth", async () => {
  const actual = await vi.importActual<typeof import("@/server/auth")>("@/server/auth");
  return {
    ...actual,
    requireCapability: async (cap: string) => {
      const { can } = await import("@/core/roles");
      if (!can(h.role as never, cap as never)) throw new actual.HttpError(403, "ممنوع");
      return { id: "u1", role: h.role, demo: h.demo };
    },
  };
});
vi.mock("@/server/sheet-files", async () => {
  const actual = await vi.importActual<typeof import("@/server/sheet-files")>("@/server/sheet-files");
  return {
    ...actual,
    loadSheetFiles: async () => [{ key: "SY", label: "شغل سوريا", url: "https://docs.google.com/spreadsheets/d/1" }],
    saveSheetFiles: async (files: unknown) => (h.saved.push(files), files),
  };
});

import { GET, PUT } from "@/app/api/sheets/files/route";

const put = (body: unknown) => PUT(new Request("http://x/api/sheets/files", { method: "PUT", body: JSON.stringify(body) }));
beforeEach(() => {
  h.role = "OWNER";
  h.demo = false;
  h.saved = [];
});

describe("/api/sheets/files", () => {
  it("the owner reads the links; somebody else reads the names only", async () => {
    expect(((await (await GET()).json()) as { files: { url: string | null }[] }).files[0]!.url).toContain("docs.google.com");
    h.role = "MEMBER";
    const j = (await (await GET()).json()) as { files: { label: string; url: string | null }[] };
    expect(j.files[0]).toMatchObject({ label: "شغل سوريا", url: null });
  });
  it("only the owner writes", async () => {
    h.role = "MANAGER";
    expect((await put({ files: [] })).status).toBe(403);
    expect(h.saved).toHaveLength(0);
    h.role = "OWNER";
    expect((await put({ files: [{ key: "SY", label: "سوريا", url: null }] })).status).toBe(200);
    expect(h.saved).toHaveLength(1);
  });
  it("the demo saves nothing and says so; a body that is not the list is refused", async () => {
    h.demo = true;
    const r = await put({ files: [] });
    expect(await r.json()).toMatchObject({ demo: true });
    expect(h.saved).toHaveLength(0);
    h.demo = false;
    expect((await put({ files: "x" })).status).toBe(400);
    expect((await put({ files: [{ label: "x".repeat(61) }] })).status).toBe(400);
  });
});
