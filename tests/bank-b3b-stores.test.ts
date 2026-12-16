/** B3b · the two real doors behind the reader: the table (`dbStore`) and the Drive (`driveReader`), proven on a fake database and a fake network. */
import { generateKeyPairSync } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], created: [] as Record<string, unknown>[], failWith: null as unknown, refused: [] as { id: string; size: number; cfg: string }[], saved: [] as [string, unknown][] }));
vi.mock("@/server/db", () => ({
  db: {
    videoBankItem: {
      findMany: async () => s.rows,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        if (s.failWith) throw s.failWith;
        s.created.push(data);
        return data;
      },
    },
  },
}));
vi.mock("@/server/settings", () => ({
  getSetting: async () => s.refused,
  setSetting: async (k: string, v: unknown) => {
    s.saved.push([k, v]);
    s.refused = v as { id: string; size: number; cfg: string }[];
    return 1;
  },
}));

import { nameKey, parseVideoName } from "@/core/bank-intake";
import { dbStore, driveReader } from "@/server/bank-intake";
import type { DriveOptions } from "@/adapters/drive";

beforeEach(() => Object.assign(s, { rows: [], created: [], failWith: null, refused: [], saved: [] }));

describe("the table", () => {
  it("«known» gives exactly the keys the reader pairs by", async () => {
    s.rows = [{ productCode: "KAMAAEYE", videoNumber: "V183", dayTag: "2026-12-16", maker: "muse" }];
    const p = parseVideoName("kamaaeye_183_20261216_muse.zip");
    if (!p.ok) throw new Error(p.reason);
    expect((await dbStore.known()).has(nameKey(p.value))).toBe(true);
  });
  it("«add» saves a new video as «جديد» from Drive, and says false for a name that is already there; any other failure is thrown", async () => {
    const row = { vName: "A_V1_20261216_MUSE", productCode: "A", maker: "muse", videoNumber: "V1", dayTag: "2026-12-16", scriptText: "t", videoUrl: null, driveFileId: "d", country: null };
    const at = new Date("2026-12-16T10:00:00Z");
    expect(await dbStore.add(row, at)).toBe(true);
    expect(s.created[0]).toMatchObject({ job: "bank", status: "bank", source: "drive", flowStatus: "new", flowStatusAt: at, productCode: "A" });
    s.failWith = Object.assign(new Error("dup"), { code: "P2002" });
    expect(await dbStore.add(row, at)).toBe(false);
    s.failWith = Object.assign(new Error("down"), { code: "P1001" });
    await expect(dbStore.add(row, at)).rejects.toThrow("down");
  });
  it("the refused list is a list (the database does not keep an object's key order): the newest 300 last, one entry per package", async () => {
    for (let i = 0; i < 305; i++) await dbStore.refuse({ id: `id${i}`, size: i, cfg: "c" });
    expect(s.refused).toHaveLength(300);
    expect(s.refused.at(-1)!.id).toBe("id304");
    expect(s.refused.find((x) => x.id === "id0")).toBeUndefined();
    await dbStore.refuse({ id: "id304", size: 999, cfg: "c" });
    expect(s.refused.filter((x) => x.id === "id304")).toEqual([{ id: "id304", size: 999, cfg: "c" }]);
    s.refused = { junk: 1 } as never;
    expect(await dbStore.refused()).toEqual([]);
  });
});

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });

function drive(files: (url: string) => Response | Promise<Response>): { o: DriveOptions; urls: string[] } {
  const urls: string[] = [];
  const o: DriveOptions = {
    account: { client_email: `reader-${Math.random()}@x.iam.gserviceaccount.com`, private_key: privateKey },
    fetch: (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("oauth2.googleapis.com")) return Response.json({ access_token: "t", expires_in: 3600 });
      urls.push(url);
      return files(url);
    }) as typeof fetch,
  };
  return { o, urls };
}

describe("the Drive", () => {
  it("lists only files (folders and odd ids are dropped), with a link built from the id", async () => {
    const d = drive(() => Response.json({ files: [{ id: "abcde12345", name: "A.zip", mimeType: "application/zip", size: "10" }, { id: "fold123456", name: "sub", mimeType: "application/vnd.google-apps.folder" }, { id: "../..", name: "bad.zip", mimeType: "application/zip" }] }));
    const l = await driveReader(d.o).list("FOLDER_ID_12345");
    expect(l).toEqual([{ id: "abcde12345", name: "A.zip", size: 10, url: "https://drive.google.com/file/d/abcde12345/view" }]);
  });
  it("a download over the limit by its declared length, or by its real bytes with no length, or an odd id, or a refusal, gives nothing", async () => {
    const body = (n: number, headers: Record<string, string> = {}) => new Response(Buffer.alloc(n, 1), { headers });
    expect(await driveReader(drive(() => body(10, { "content-length": "5000" })).o).fetchPack("abcde12345", 100)).toBeNull();
    const noLength = new Response(new ReadableStream({ start(c) { c.enqueue(new Uint8Array(60)); c.enqueue(new Uint8Array(60)); c.close(); } }));
    expect(await driveReader(drive(() => noLength).o).fetchPack("abcde12345", 100)).toBeNull();
    const d = drive(() => body(10));
    expect(await driveReader(d.o).fetchPack("../x", 100)).toBeNull();
    expect(d.urls).toEqual([]);
    expect(await driveReader(drive(() => new Response("no", { status: 404 })).o).fetchPack("abcde12345", 100)).toBeNull();
  });
  it("a download inside the limit gives the bytes, with a GET only", async () => {
    const d = drive(() => new Response(Buffer.from("hello")));
    const got = await driveReader(d.o).fetchPack("abcde12345", 100);
    expect(got?.toString()).toBe("hello");
    expect(d.urls[0]).toContain("alt=media");
  });
});
