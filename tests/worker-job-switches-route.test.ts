import { beforeEach, describe, expect, it, vi } from "vitest";

let owner = true;
vi.mock("@/server/auth", async () => {
  class HttpError extends Error {
    constructor(public status: number, message: string) {
      super(message);
    }
  }
  return {
    HttpError,
    requireCapability: async () => {
      if (!owner) throw new HttpError(403, "للمالك بس");
      return { id: "u1" };
    },
    errorResponse: (e: unknown) => Response.json({ error: (e as Error).message }, { status: (e as { status?: number }).status ?? 500 }),
  };
});
const setWorkerJob = vi.fn(async () => []);
vi.mock("@/server/worker-jobs", () => ({ workerJobsView: async () => [], setWorkerJob: (...a: unknown[]) => (setWorkerJob as (...x: unknown[]) => unknown)(...a) }));

import { GET, POST } from "@/app/api/worker-jobs/route";

const post = (body: unknown) => POST(new Request("http://x/api/worker-jobs", { method: "POST", body: JSON.stringify(body) }));
beforeEach(() => {
  owner = true;
  setWorkerJob.mockClear();
});

describe("/api/worker-jobs", () => {
  it("is the owner's alone", async () => {
    owner = false;
    expect((await GET()).status).toBe(403);
    expect((await post({ key: "bank.table", on: false })).status).toBe(403);
    expect(setWorkerJob).not.toHaveBeenCalled();
  });
  it("a bad body is a plain 400; a good one switches", async () => {
    expect((await post({ key: "bank.table" })).status).toBe(400);
    expect((await post({ key: "bank.table", on: false })).status).toBe(200);
    expect(setWorkerJob).toHaveBeenCalledWith("bank.table", false, "u1");
  });
});
