/** D347 · the owner's final-videos folders: what a name means, what is new, how the walk goes (fakes for Drive and the table), and the door. */
import { beforeEach, describe, expect, it } from "vitest";
import { parseFinalName, planFinals } from "@/core/bank-finals";
import { parseIntakeConfig } from "@/core/bank-intake";
import { runFinalsRead, type FinalsDrive, type FinalsStore } from "@/server/bank-finals";

const id = (n: number) => `FILE_ID_${String(n).padStart(6, "0")}`;

describe("a final video's name", () => {
  it("reads the owner's real shapes: plain, with a copy mark, with a prefix word", () => {
    expect(parseFinalName("YUVA-261208-M13.mp4")).toMatchObject({ key: "YUVA-261208-M13", product: "YUVA", day: "2026-12-08", maker: "muse", serial: 13 });
    expect(parseFinalName("YUVA-261206-L13.mp4")).toMatchObject({ key: "YUVA-261206-L13", maker: "shabab" });
    expect(parseFinalName("CLIARDEN-261210-M16 (26).mp4")).toMatchObject({ key: "CLIARDEN-261210-M16", product: "CLIARDEN" });
    expect(parseFinalName("تم ✅ CLIARDEN-261118-M01 (1).mp4")).toMatchObject({ key: "CLIARDEN-261118-M1", day: "2026-11-18", serial: 1 });
  });
  it("a letter that is not the owner's leaves the maker unknown, and a name of another shape is not read", () => {
    expect(parseFinalName("JUTHOOR-261213-X02.mp4")).toMatchObject({ maker: null });
    expect(parseFinalName("notes.txt")).toBeNull();
    expect(parseFinalName("random video.mp4")).toBeNull();
    expect(parseFinalName("YUVA-269999-M13.mp4")).toBeNull();
    // a day that is not on the calendar is not a day
    expect(parseFinalName("YUVA-260231-M13.mp4")).toBeNull();
  });
});

describe("what a listing adds", () => {
  it("adds each new key once, skips what the bank holds, and says what it could not read", () => {
    const p = planFinals(
      [
        { id: id(1), name: "YUVA-261208-M13.mp4" },
        { id: id(2), name: "YUVA-261208-M13 (1).mp4" },
        { id: id(3), name: "YUVA-261209-L14.mp4" },
        { id: id(4), name: "weird name.mp4" },
        { id: id(5), name: "readme.txt" },
      ],
      new Set(["YUVA-261209-L14"]),
    );
    expect(p.add.map((a) => a.vName)).toEqual(["YUVA-261208-M13"]);
    expect(p.add[0]).toMatchObject({ productCode: "YUVA", maker: "muse", dayTag: "2026-12-08", videoUrl: `https://drive.google.com/file/d/${id(1)}/view` });
    expect(p.alreadyIn).toBe(2);
    expect(p.left).toHaveLength(1);
  });
});

describe("the walk", () => {
  const tree: Record<string, { id: string; name: string; folder: boolean }[]> = {
    ROOT_FOLDER_1: [
      { id: "FOLDER_YUVA_01", name: "YUVA — هودي", folder: true },
      { id: "FOLDER_INBOX_1", name: "01_inbox", folder: true },
    ],
    FOLDER_YUVA_01: [
      { id: id(1), name: "YUVA-261208-M13.mp4", folder: false },
      { id: "FOLDER_EXCL_01", name: "excluded", folder: true },
    ],
    FOLDER_INBOX_1: [{ id: id(9), name: "YUVA-261201-M01.mp4", folder: false }],
    FOLDER_EXCL_01: [{ id: id(8), name: "YUVA-261202-M02.mp4", folder: false }],
  };
  const drive: FinalsDrive = { list: async (f) => tree[f] ?? [] };
  const added: string[] = [];
  const store: FinalsStore = { known: async () => new Set(), add: async (r) => (added.push(r.vName), true) };
  beforeEach(() => (added.length = 0));
  it("goes down the product folders, never into the inbox or the excluded one, and reads nothing but names", async () => {
    const r = await runFinalsRead(drive, store, ["ROOT_FOLDER_1"], "SY", new Date());
    expect(added).toEqual(["YUVA-261208-M13"]);
    expect(r).toMatchObject({ added: 1, more: false });
  });
  it("a second press adds nothing (the names are in), and a folder typed twice is walked once", async () => {
    const held = new Set<string>();
    const s2: FinalsStore = { known: async () => new Set(held), add: async (r) => (held.add(r.vName), true) };
    await runFinalsRead(drive, s2, ["ROOT_FOLDER_1", "ROOT_FOLDER_1"], null, new Date());
    const again = await runFinalsRead(drive, s2, ["ROOT_FOLDER_1"], null, new Date());
    expect(again.added).toBe(0);
    expect(again.alreadyIn).toBe(1);
  });
  it("a budget that ran out says «more» instead of reading half silently", async () => {
    const r = await runFinalsRead(drive, store, ["ROOT_FOLDER_1"], null, new Date(), -1);
    expect(r.more).toBe(true);
  });
});

describe("a big bank does not hide the new videos", () => {
  it("the cap counts NEW videos only: names already in are skipped while the folder is read", async () => {
    const many = Array.from({ length: 3200 }, (_, i) => ({ id: `FILE_ID_${String(i).padStart(6, "0")}`, name: `OLD-261201-M${i + 1}.mp4`, folder: false }));
    const fresh = { id: "FILE_ID_NEW0001", name: "NEW-261202-M1.mp4", folder: false };
    const drive: FinalsDrive = { list: async () => [...many, fresh] };
    const known = new Set(many.map((_, i) => `OLD-261201-M${i + 1}`));
    const added: string[] = [];
    const store: FinalsStore = { known: async () => known, add: async (r) => (added.push(r.vName), true) };
    const r = await runFinalsRead(drive, store, ["ROOT_FOLDER_1"], null, new Date());
    expect(added).toEqual(["NEW-261202-M1"]);
    expect(r.alreadyIn).toBe(3200);
  });
});

describe("the folders the owner types", () => {
  it("are kept as real ids only, at most six, once each", () => {
    const c = parseIntakeConfig({ finalsFolders: ["TESTFOLDER_aaaaaaaaaaaa", "TESTFOLDER_aaaaaaaaaaaa", "bad id", 5] });
    expect(c.finalsFolders).toEqual(["TESTFOLDER_aaaaaaaaaaaa"]);
    expect(parseIntakeConfig(null).finalsFolders).toEqual([]);
  });
});

import { driveVsBank } from "@/core/bank-finals";
describe("D353 · the Drive's count against the bank's, per product", () => {
  it("is the Drive's count minus the bank's, a product only one side knows is a line, and the biggest gap is first", () => {
    const l = driveVsBank({ YUVA: 40, CLIARDEN: 12, JUTHOOR: 5 }, { YUVA: 38, CLIARDEN: 12, OLD: 3 });
    expect(l.map((x) => x.product)).toEqual(["JUTHOOR", "OLD", "YUVA", "CLIARDEN"]);
    expect(l[0]).toMatchObject({ product: "JUTHOOR", diff: 5 });
    expect(l.find((x) => x.product === "OLD")).toMatchObject({ drive: 0, site: 3, diff: -3 });
    expect(l.find((x) => x.product === "CLIARDEN")?.diff).toBe(0);
  });
  it("matches a product word whatever its case", () => {
    expect(driveVsBank({ yuva: 4 }, { YUVA: 4 })).toEqual([{ product: "YUVA", drive: 4, site: 4, diff: 0 }]);
  });
  it("the walk counts every final video it saw per product (new or known), once per name", async () => {
    const tree: Record<string, { id: string; name: string; folder: boolean }[]> = {
      ROOT_FOLDER_1: [
        { id: "FILE_ID_000001", name: "YUVA-261208-M13.mp4", folder: false },
        { id: "FILE_ID_000002", name: "YUVA-261208-M13 (1).mp4", folder: false },
        { id: "FILE_ID_000003", name: "YUVA-261209-L14.mp4", folder: false },
        { id: "FILE_ID_000004", name: "CLIARDEN-261210-M16.mp4", folder: false },
      ],
    };
    const r = await runFinalsRead({ list: async (f) => tree[f] ?? [] }, { known: async () => new Set(["YUVA-261209-L14"]), add: async () => true }, ["ROOT_FOLDER_1"], null, new Date());
    expect(r.byProduct).toEqual({ YUVA: 2, CLIARDEN: 1 });
  });
});
