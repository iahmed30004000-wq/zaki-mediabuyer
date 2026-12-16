/** B3b · «اقرا هلق»: the reader on a fake Drive and a fake table, with real zip bytes. */
import { describe, expect, it } from "vitest";
import { parseIntakeConfig, nameKey, parseVideoName } from "@/core/bank-intake";
import { IntakeUnavailable, MAX_LEFT, runBankIntake, type BankDrive, type BankStore, type NewBankRow, type RefusedPack } from "@/server/bank-intake";
import { makeZip } from "./helpers-zip";

const cfg = (over: Record<string, unknown> = {}) => parseIntakeConfig({ folderId: "FOLDER_ID_12345", country: "sy", ...over });

function world(packs: Record<string, Buffer | null>, extraFiles: { id: string; name: string; size?: number }[] = []) {
  const files = [
    ...Object.keys(packs).flatMap((base) => [
      { id: `z-${base}`, name: `${base}.zip`, size: packs[base]?.length ?? 0, url: `https://drive.google.com/file/d/z-${base}/view` },
      { id: `v-${base}`, name: `${base}.mp4`, url: `https://drive.google.com/file/d/v-${base}/view` },
    ]),
    ...extraFiles,
  ];
  const calls = { fetched: [] as string[] };
  const drive: BankDrive = {
    list: async () => files,
    fetchPack: async (id) => {
      calls.fetched.push(id);
      const base = id.slice(2);
      if (base === "BOOM_V1_20261216_MUSE") throw new Error("network");
      return packs[base] ?? null;
    },
  };
  const rows: NewBankRow[] = [];
  const refusedMem: RefusedPack[] = [];
  const store: BankStore = {
    refused: async () => [...refusedMem],
    refuse: async (r) => void refusedMem.push(r),
    known: async () => new Set(rows.map((r) => nameKey({ product: r.productCode, number: r.videoNumber, dayTag: r.dayTag, maker: r.maker as never }))),
    add: async (r) => {
      if (rows.some((x) => x.vName === r.vName)) return false;
      rows.push(r);
      return true;
    },
  };
  return { drive, store, rows, calls, refusedMem };
}
const good = (text = "هوك: جرّب هالمنتج") => makeZip([{ name: "script.txt", data: text }, { name: "scenes.md", data: "لقطة 1" }, { name: "hook.png", data: "PNG" }]);
const NOW = new Date("2026-12-16T10:00:00Z");

describe("«اقرا هلق»", () => {
  it("keeps the text and the video link of a new pair, no picture, and tells which Shabab video has no card", async () => {
    const w = world({ KAMAAEYE_V1_20261216_MUSE: good(), KAMAAEYE_V2_20261216_SHABAB: good("هوك تاني") });
    const r = await runBankIntake(w.drive, w.store, cfg(), NOW);
    expect(r.added.sort()).toEqual(["KAMAAEYE_V1_20261216_MUSE", "KAMAAEYE_V2_20261216_SHABAB"]);
    expect(r.noCard).toEqual(["KAMAAEYE_V2_20261216_SHABAB"]);
    expect(r.left).toEqual([]);
    const row = w.rows.find((x) => x.maker === "muse")!;
    expect(row).toMatchObject({ productCode: "KAMAAEYE", videoNumber: "V1", dayTag: "2026-12-16", country: "SY", driveFileId: "v-KAMAAEYE_V1_20261216_MUSE", videoUrl: "https://drive.google.com/file/d/v-KAMAAEYE_V1_20261216_MUSE/view" });
    expect(row.scriptText).toContain("هوك: جرّب هالمنتج");
    expect(row.scriptText).toContain("لقطة 1");
    expect(row.scriptText).not.toContain("PNG");
  });
  it("a second press adds nothing and downloads nothing it already has", async () => {
    const w = world({ AAA_V1_20261216_MUSE: good() });
    await runBankIntake(w.drive, w.store, cfg(), NOW);
    const before = w.calls.fetched.length;
    const again = await runBankIntake(w.drive, w.store, cfg(), NOW);
    expect(again).toMatchObject({ tried: 0, added: [], more: false });
    expect(w.calls.fetched.length).toBe(before);
    expect(w.rows).toHaveLength(1);
  });
  it("a package that carries a customer, is a bomb, is broken or cannot be had goes to «left» with a reason and does not stop the others", async () => {
    const w = world({
      OKOK_V1_20261216_MUSE: good(),
      PHONE_V1_20261216_MUSE: good("كلمو على 0791234567"),
      BOMB_V1_20261216_MUSE: makeZip([{ name: "a.txt", data: Buffer.alloc(3_000_000, 65), lieSize: 5 }]),
      BROKEN_V1_20261216_MUSE: Buffer.from("this is not a zip, just some bytes of text"),
      GONE_V1_20261216_MUSE: null,
      BOOM_V1_20261216_MUSE: good(),
      PICS_V1_20261216_MUSE: makeZip([{ name: "a.png", data: "x" }]),
      TWICE_V1_20261216_MUSE: makeZip([{ name: "a.txt", data: "x" }, { name: "A.TXT", data: "y" }]),
    });
    const r = await runBankIntake(w.drive, w.store, cfg(), NOW);
    expect(r.added).toEqual(["OKOK_V1_20261216_MUSE"]);
    expect(r.left.map((l) => l.name).sort()).toEqual(["BOMB_V1_20261216_MUSE.zip", "BOOM_V1_20261216_MUSE.zip", "BROKEN_V1_20261216_MUSE.zip", "GONE_V1_20261216_MUSE.zip", "PHONE_V1_20261216_MUSE.zip", "PICS_V1_20261216_MUSE.zip", "TWICE_V1_20261216_MUSE.zip"]);
    expect(r.left.every((l) => l.reason.length > 3)).toBe(true);
    expect(JSON.stringify(r)).not.toContain("0791234567");
  });
  it("a name that does not fit, a lonely package and a lonely video are left with the reason", async () => {
    const w = world({ AAA_V1_20261216_MUSE: good() }, [{ id: "x1", name: "notes.pdf" }, { id: "x2", name: "LONELY_V9_20261216_MUSE.zip", size: 10 }, { id: "x3", name: "ALONE_V9_20261216_MUSE.mp4" }]);
    const r = await runBankIntake(w.drive, w.store, cfg(), NOW);
    expect(r.added).toEqual(["AAA_V1_20261216_MUSE"]);
    expect(r.left.map((l) => l.name).sort()).toEqual(["ALONE_V9_20261216_MUSE.mp4", "LONELY_V9_20261216_MUSE.zip", "notes.pdf"]);
  });
  it("at most `maxPerRun` packages a press, the rest wait and «more» says so", async () => {
    const w = world(Object.fromEntries(["A", "B", "C"].map((x) => [`PRO${x}_V1_20261216_MUSE`, good()])));
    const r = await runBankIntake(w.drive, w.store, cfg({ maxPerRun: 2 }), NOW);
    expect(r).toMatchObject({ tried: 2, more: true });
    expect(r.added).toHaveLength(2);
    const r2 = await runBankIntake(w.drive, w.store, cfg({ maxPerRun: 2 }), NOW);
    expect(r2).toMatchObject({ tried: 1, more: false });
    expect(w.rows).toHaveLength(3);
  });
  it("a package over the size limit is never downloaded; no country typed = no country on the row", async () => {
    const w = world({ BIGG_V1_20261216_MUSE: good(), SMALL_V1_20261216_MUSE: good() });
    const c = cfg({ maxPackBytes: 1_000_000 });
    const big = { ...w.drive, list: async () => (await w.drive.list("x")).map((f) => (f.name.startsWith("BIGG") && f.name.endsWith(".zip") ? { ...f, size: 5_000_000 } : f)) };
    const r = await runBankIntake(big, w.store, { ...c, country: "" }, NOW);
    expect(r.added).toEqual(["SMALL_V1_20261216_MUSE"]);
    expect(r.left.find((l) => l.name.startsWith("BIGG"))?.reason).toMatch(/أكبر/);
    expect(w.calls.fetched).toEqual(["z-SMALL_V1_20261216_MUSE"]);
    expect(w.rows[0]!.country).toBeNull();
  });
  it("the saved name is the parsed name", () => {
    expect(parseVideoName("KAMAAEYE_V1_20261216_MUSE.zip").ok).toBe(true);
  });
  it("a refused package is remembered and not downloaded again; a changed file (another size) is tried again", async () => {
    const bad = Buffer.from("this is not a zip, just some bytes of text");
    const w = world({ BADD_V1_20261216_MUSE: bad });
    const first = await runBankIntake(w.drive, w.store, cfg(), NOW);
    expect(first.left).toHaveLength(1);
    expect(w.calls.fetched).toHaveLength(1);
    const second = await runBankIntake(w.drive, w.store, cfg(), NOW);
    expect(second.left[0]!.reason).toMatch(/انرفض قبل/);
    expect(w.calls.fetched).toHaveLength(1);
    expect(second.tried).toBe(0);
    // the owner replaced the file: another size, tried again
    w.refusedMem[0]!.size = 1;
    await runBankIntake(w.drive, w.store, cfg(), NOW);
    expect(w.calls.fetched).toHaveLength(2);
    // the owner changed a limit the package is judged by: tried again too
    const again = await runBankIntake(w.drive, w.store, cfg({ maxTextBytes: 900_000 }), NOW);
    expect(again.tried).toBe(1);
  });
  it("a failure that is not about the file (it cannot be downloaded, the network) is never remembered as refused", async () => {
    const w = world({ GONE_V1_20261216_MUSE: null, BOOM_V1_20261216_MUSE: good() });
    const a = await runBankIntake(w.drive, w.store, cfg(), NOW);
    expect(a.left.map((l) => l.name).sort()).toEqual(["BOOM_V1_20261216_MUSE.zip", "GONE_V1_20261216_MUSE.zip"]);
    expect(w.refusedMem).toEqual([]);
    const b = await runBankIntake(w.drive, w.store, cfg(), NOW);
    expect(b.tried).toBe(2);
  });
  it("many bad packages do not keep the good ones out: the bad are remembered, the next press reaches the rest", async () => {
    const bad = Buffer.from("not a zip, only text bytes of some length");
    const packs: Record<string, Buffer> = {};
    for (let i = 1; i <= 3; i++) packs[`BAD${i}_V1_20261216_MUSE`] = bad;
    packs.GOOD_V1_20261216_MUSE = good();
    const w = world(packs);
    const c = cfg({ maxPerRun: 3 });
    const a = await runBankIntake(w.drive, w.store, c, NOW);
    expect(a.added).toEqual([]);
    expect(a.more).toBe(true);
    const b = await runBankIntake(w.drive, w.store, c, NOW);
    expect(b.added).toEqual(["GOOD_V1_20261216_MUSE"]);
  });
  it("the time budget stops the press and says there is more", async () => {
    const w = world({ AAA_V1_20261216_MUSE: good() });
    const r = await runBankIntake(w.drive, w.store, cfg(), NOW, -1);
    expect(r).toMatchObject({ tried: 0, more: true, added: [] });
    expect(w.calls.fetched).toEqual([]);
  });
  it("a video that cannot be saved is a line, not a silence; a table that fails on one video does not stop the others", async () => {
    const w = world({ AAA_V1_20261216_MUSE: good(), BBB_V1_20261216_MUSE: good(), CCC_V1_20261216_MUSE: good() });
    const real = w.store.add;
    w.store.add = async (r, n) => {
      if (r.productCode === "AAA") throw new Error("db down");
      if (r.productCode === "BBB") return false;
      return real(r, n);
    };
    const r = await runBankIntake(w.drive, w.store, cfg(), NOW);
    expect(r.added).toEqual(["CCC_V1_20261216_MUSE"]);
    expect(r.left.map((l) => l.name).sort()).toEqual(["AAA_V1_20261216_MUSE.zip", "BBB_V1_20261216_MUSE.zip"]);
    expect(JSON.stringify(r)).not.toContain("db down");
  });
  it("a folder that cannot be read is «unavailable», without its inside; a table that fails is not called the Drive's", async () => {
    const w = world({});
    await expect(runBankIntake({ ...w.drive, list: async () => Promise.reject(new Error("403 secret")) }, w.store, cfg(), NOW)).rejects.toBeInstanceOf(IntakeUnavailable);
    // a table that fails is the table's failure, never called the Drive's
    const e = await runBankIntake(w.drive, { ...w.store, known: async () => Promise.reject(new Error("x")) }, cfg(), NOW).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(Error);
    expect(e).not.toBeInstanceOf(IntakeUnavailable);
  });
  it("the list of not-read files is cut at the cap and the rest is counted", async () => {
    const extra = Array.from({ length: MAX_LEFT + 25 }, (_, i) => ({ id: `x${i}`, name: `junk${i}.pdf` }));
    const w = world({}, extra);
    const r = await runBankIntake(w.drive, w.store, cfg(), NOW);
    expect(r.left).toHaveLength(MAX_LEFT);
    expect(r.leftMore).toBe(25);
  });
});

