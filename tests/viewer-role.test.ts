import { beforeEach, describe, expect, it, vi } from "vitest";

const caller = vi.fn();
vi.mock("@/server/auth", () => ({ currentCaller: () => caller() }));

import { forViewer, viewerRole } from "@/server/redact";

const data = () => ({ profit: 120, text: "الربح 120 دولار اليوم" });

describe("the viewer of a screen", () => {
  beforeEach(() => {
    caller.mockReset();
  });

  it("outside a request (a job, a test) there is no caller and nothing is stripped", async () => {
    caller.mockImplementation(async () => { throw new Error("`cookies` was called outside a request scope"); });
    expect(await viewerRole()).toBeNull();
    expect(await forViewer(data())).toEqual(data());
  });

  it("a failure to read the session inside a request answers the least role and strips the money", async () => {
    caller.mockImplementation(async () => { throw new Error("db down"); });
    expect(await viewerRole()).toBe("MEMBER");
    const out = await forViewer(data());
    expect(out.profit).not.toBe(120);
    expect(JSON.stringify(out)).not.toContain("120");
  });

  it("nobody signed in is the least role; a role with money.view reads everything", async () => {
    caller.mockResolvedValue(null);
    expect(await viewerRole()).toBe("MEMBER");
    caller.mockResolvedValue({ role: "OWNER" });
    expect(await viewerRole()).toBe("OWNER");
    expect(await forViewer(data())).toEqual(data());
  });
});
