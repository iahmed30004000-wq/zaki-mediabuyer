/**
 * v7 · step 6 (D260) — the registration of ready videos, the half that does not wait for «المشهد»'s door: three clock times the owner types (none = no registration), a registration that is incremental and capped, every
 * piece counted under its own kind, only the FINAL video entering the site's bank, the door's absence said in words, and the owner-only door of the three times.
 */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, settings: {} as Record<string, unknown>, allowed: true, demo: false }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb, addUsers } = await import("./helpers/fake-db");
  h.db = addUsers(makeFakeDb(new Date()));
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/settings", () => ({ getSetting: async (k: string) => (k in h.settings ? h.settings[k] : null), setSetting: async (k: string, v: unknown) => void (h.settings[k] = v) }));
vi.mock("@/server/auth", async (orig) => ({
  ...(await orig<typeof import("@/server/auth")>()),
  requireCapability: async () => {
    if (!h.allowed) throw new (await import("@/server/auth")).HttpError(403, "للمالك بس");
    return { id: "owner", role: "OWNER", demo: h.demo };
  },
}));

import { JOB_RETRIES } from "@/core/job-slot";
import { DEFAULT_PULL, MAX_PER_RUN, dueDoers, planRegistration, pullSettingsOf } from "@/core/video-pull";
import { READY_DOOR_OPEN, registerReady } from "@/jobs/video-pull";
import { GET, PUT } from "@/app/api/video-pull/route";

type Rows = Record<string, any>[];
const bank = (): Rows => (h.db.videoBankItem as unknown as { rows: Rows }).rows;
const NOW = new Date(Date.UTC(2026, 10, 22, 16, 0)); // 19:00 in Amman
const products = (): Rows => (h.db.productEconomics as unknown as { rows: Rows }).rows;
const P = (number: string, kind = "video", productCode = "A1") => ({ number, kind, productCode });

describe("pure: the times", () => {
  it("only plain HH:MM per known doer is kept; the rest is dropped", () => {
    expect(pullSettingsOf(null)).toEqual(DEFAULT_PULL);
    expect(pullSettingsOf({ times: { muse: "18:30", hermes: "25:00", claude: " 07:05 ", other: "10:00" } })).toEqual({ times: { muse: "18:30", claude: "07:05" } });
    expect(pullSettingsOf({ times: [] })).toEqual({ times: {} });
  });
  it("a doer is due once its time has passed (Amman), and never when no time is typed", () => {
    const s = pullSettingsOf({ times: { muse: "18:30", hermes: "21:00" } });
    expect(dueDoers(s, "2026-11-22", NOW)).toEqual(["muse"]);
    expect(dueDoers(s, "2026-11-22", new Date(Date.UTC(2026, 10, 22, 18, 30)))).toEqual(["muse", "hermes"]);
    expect(dueDoers(DEFAULT_PULL, "2026-11-22", NOW)).toEqual([]);
  });
});

describe("pure: the plan", () => {
  it("counts every piece by kind, registers only new FINAL videos, and never a number already in the bank", () => {
    const plan = planRegistration([P("V1"), P("V2"), P("C1", "clip"), P("H1", "hook"), P("S1", "scenario"), P("A1", "voice")], new Set(["V1"]));
    expect(plan.register.map((p) => p.number)).toEqual(["V2"]);
    expect(plan.known).toBe(1);
    expect(plan.pieces).toEqual({ clip: 1, hook: 1, voice: 1, scenario: 1, video: 2 });
  });
  it("junk is dropped and counted: a number or product that is not plain, a kind of nobody's, a repeat", () => {
    const plan = planRegistration([P("V 1"), P("V2", "video", "A 1"), P("V3", "banner"), P("V4"), P("V4"), null, "x", { number: 5 }], new Set());
    expect(plan.register.map((p) => p.number)).toEqual(["V4"]);
    expect(plan.dropped).toBe(7);
  });
  it("one run takes at most the cap; the rest wait for the next registration", () => {
    const many = Array.from({ length: MAX_PER_RUN + 5 }, (_, i) => P(`V${i}`));
    const plan = planRegistration(many, new Set());
    expect(plan.register).toHaveLength(MAX_PER_RUN);
    expect(plan.waiting).toBe(5);
  });
});

describe("the job", () => {
  beforeEach(() => {
    bank().splice(0);
    products().splice(0);
    products().push({ productCode: "A1" });
  });
  it("with no door nothing is registered and the run says why", async () => {
    const r = await registerReady("muse", NOW);
    expect(r).toEqual({ skipped: expect.stringContaining("باب «المشهد» لسا مش موجود") });
    expect(bank()).toHaveLength(0);
  });
  it("registers the final videos as ready in the site's bank, once; the other pieces only count", async () => {
    const reading = async () => [P("V1"), P("V2"), P("C1", "clip")];
    expect(await registerReady("hermes", NOW, reading)).toMatchObject({ registered: 2, known: 0, pieces: { clip: 1, video: 2 } });
    expect(bank().map((b) => [b.vName, b.status, b.productCode, b.job, b.source])).toEqual([["V1", "ready", "A1", "mashhad", "mashhad"], ["V2", "ready", "A1", "mashhad", "mashhad"]]);
    // a second registration (another doer's, or a retry) touches nothing already there
    bank()[0]!.status = "uploaded";
    expect(await registerReady("claude", NOW, reading)).toMatchObject({ registered: 0, known: 2 });
    expect(bank()).toHaveLength(2);
    expect(bank()[0]!.status).toBe("uploaded");
  });
});

describe("the job: what the door says is checked against the site", () => {
  beforeEach(() => {
    bank().splice(0);
    products().splice(0);
    products().push({ productCode: "A1" });
  });
  it("a final video already in the bank under ANOTHER job is known, not a second ready row", async () => {
    bank().push({ job: "drive", vName: "V1", productCode: "A1", status: "uploaded", source: "drive" });
    expect(await registerReady("muse", NOW, async () => [P("V1"), P("V2")])).toMatchObject({ registered: 1, known: 1 });
    expect(bank().map((b) => b.vName).sort()).toEqual(["V1", "V2"]);
  });
  it("a product code the site does not know is dropped and counted", async () => {
    expect(await registerReady("muse", NOW, async () => [P("V1", "video", "ZZ9"), P("V2")])).toMatchObject({ registered: 1, dropped: 1 });
    expect(bank().map((b) => b.vName)).toEqual(["V2"]);
  });
  it("many pieces of other kinds never push a known final video out of the lookup", async () => {
    bank().push({ job: "mashhad", vName: "VX", productCode: "A1", status: "ready", source: "mashhad" });
    const noise = Array.from({ length: 2000 }, (_, i) => P(`C${i}`, "clip"));
    expect(await registerReady("muse", NOW, async () => [...noise, P("VX")])).toMatchObject({ registered: 0, known: 1 });
  });
  it("the door does not exist yet: the worker does not take the day's slot for it", () => {
    expect(READY_DOOR_OPEN).toBe(false);
    const line = readFileSync("worker/index.ts", "utf8").split("\n").find((l) => l.includes('runOnce("video.pull"'))!;
    expect(line).toContain("READY_DOOR_OPEN");
  });
});

describe("the door of the three times", () => {
  beforeEach(() => {
    for (const k of Object.keys(h.settings)) delete h.settings[k];
    h.allowed = true;
    h.demo = false;
  });
  const put = (b: unknown) => PUT(new Request("http://x.test", { method: "PUT", body: JSON.stringify(b) }));
  it("owner only (both ways); nothing written in the demo", async () => {
    h.allowed = false;
    expect((await GET()).status).toBe(403);
    expect((await put({ times: { muse: "18:30" } })).status).toBe(403);
    h.allowed = true;
    h.demo = true;
    expect((await put({ times: { muse: "18:30" } })).status).toBe(409);
    expect(h.settings).toEqual({});
  });
  it("saves the times typed, an empty one removes that doer, junk is refused", async () => {
    expect((await put({ times: { muse: "18:30", hermes: "20:15", claude: null } })).status).toBe(200);
    expect(h.settings["video.pull"]).toEqual({ times: { muse: "18:30", hermes: "20:15" } });
    expect((await put({ times: { muse: "6pm" } })).status).toBe(400);
    expect((await put({ times: { muse: "18:30", boss: "10:00" } })).status).toBe(400);
    expect((await put({ times: {}, extra: 1 })).status).toBe(400);
  });
});

describe("the worker slot (source guard)", () => {
  const worker = readFileSync("worker/index.ts", "utf8");
  it("runs a doer's registration once a day per doer, only for the doers whose time is typed, with retries", () => {
    const lines = worker.split("\n");
    const loop = lines.find((l) => l.includes("dueDoers(pullSettingsOf("))!;
    const line = lines.find((l) => l.includes('runOnce("video.pull"'))!;
    expect(loop).toContain("for (const doer of");
    expect(line).toContain("READY_DOOR_OPEN");
    expect(line).toContain("`${t.date}:${doer}`");
    expect(line).toContain('JOB_RETRIES["video.pull"]');
    expect(JOB_RETRIES["video.pull"]).toBeGreaterThan(0);
  });
  it("the work-log entry is written for the same doers, door or no door, after the registration", () => {
    const lines = worker.split("\n");
    const log = lines.find((l) => l.includes('runOnce("work.log"'))!;
    expect(log).toContain("`${t.date}:${doer}`");
    expect(lines.indexOf(log)).toBeGreaterThan(lines.findIndex((l) => l.includes('runOnce("video.pull"')));
    expect(log).not.toContain("if (READY_DOOR_OPEN)"); // the door only decides whether it waits for the registration
    expect(lines.find((l) => l.includes("pullSettled("))).toContain('runOnce("work.log"'); // only once the registration is settled
  });
});
