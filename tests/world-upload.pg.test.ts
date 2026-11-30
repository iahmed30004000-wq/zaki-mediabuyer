/**
 * The real round trip against a real Postgres: upload through the route handler, read it back through the GET handler, with NO disk folder at all.
 * Runs only when `WORLD_PG_TEST=1` and `DATABASE_URL` points at a throwaway database that has had `prisma migrate deploy` (CI has none, so it is skipped there).
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/auth", async () => {
  const actual = await vi.importActual<typeof import("@/server/auth")>("@/server/auth");
  return { ...actual, requireCapability: async () => ({ id: "u1", role: "OWNER", demo: false }) };
});

import { POST } from "@/app/api/world/upload/route";
import { GET } from "@/app/api/world/files/[id]/route";
import { db } from "@/server/db";

const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("real-round-trip-picture")]);
const form = (bytes: Buffer, name = "image.png") => {
  const f = new FormData();
  f.append("file", new Blob([new Uint8Array(bytes)]), name);
  return new Request("http://localhost/api/world/upload", { method: "POST", body: f });
};

describe.skipIf(process.env.WORLD_PG_TEST !== "1")("upload → database → read back (real Postgres, no disk)", () => {
  it("round-trips the same bytes, is idempotent, refuses a non-picture", async () => {
    process.env.STORAGE_DIR = "/nonexistent/never-created";
    await db.worldImage.deleteMany({});
    const res = await POST(form(png));
    expect(res.status).toBe(200);
    const { url } = (await res.json()) as { url: string };
    expect(url).toMatch(/^\/api\/world\/files\/[0-9a-f]{16}\.png$/);
    const again = (await (await POST(form(png))).json()) as { url: string };
    expect(again.url).toBe(url);
    expect(await db.worldImage.count()).toBe(1);

    const got = await GET(new Request("http://localhost" + url), { params: Promise.resolve({ id: url.split("/").pop()! }) });
    expect(got.status).toBe(200);
    expect(got.headers.get("content-type")).toBe("image/png");
    expect(got.headers.get("x-content-type-options")).toBe("nosniff");
    expect(Buffer.from(await got.arrayBuffer())).toEqual(png);

    expect((await POST(form(Buffer.from("GIF89a-not-allowed")))).status).toBe(415);
    const miss = await GET(new Request("http://localhost/x"), { params: Promise.resolve({ id: "0000000000000000.png" }) });
    expect(miss.status).toBe(404);
    await db.worldImage.deleteMany({});
  });
});
