/**
 * T6 · D154 — the Drive register file and the studio's download hosts are written on the «الربط» screen (Drive card). The register id is a plain Drive id; the hosts are the same strict
 * list as the web list (D148). Saved wins, then the server value. The test only READS (GET); a host that is not on the list is refused before any call. The global fetch is a trap.
 */
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({ conn: new Map<string, Row>(), audits: [] as Row[] }));
vi.mock("@/server/db", () => ({
  db: {
    connectionSetting: {
      findMany: async (a?: { where?: { name?: { in?: string[] } } }) => {
        const names = a?.where?.name?.in;
        return [...h.conn.values()].filter((r) => !names || names.includes(String(r.name)));
      },
      upsert: async ({ where, create, update }: { where: { name: string }; create: Row; update: Row }) => void h.conn.set(where.name, { ...(h.conn.get(where.name) ?? create), ...update, updatedAt: new Date("2026-12-02T10:00:00Z") }),
      deleteMany: async ({ where }: { where: { name: string | { in: string[] } } }) => {
        for (const n of typeof where.name === "string" ? [where.name] : where.name.in) h.conn.delete(n);
      },
    },
    user: { findMany: async () => [] },
  },
}));
vi.mock("@/server/audit", () => ({ audit: async (actor: Row, action: string, target: Row, change: Row) => void h.audits.push({ actor, action, target, change }) }));
vi.mock("@/server/connection-status", () => ({ connectionStatuses: async () => ({}) }));
vi.mock("@/server/oms-beat", () => ({ loadOmsBeat: async () => undefined }));

import { checkValue, fieldOf, isSecretField, rowOf } from "@/core/connections";
import { clearField, reloadOverlay, saveField } from "@/server/connections";
import { testRow } from "@/server/connection-tests";
import { allowListFrom, checkOutbound, OutboundRefused } from "@/server/safe-fetch";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
const EMAIL = "reader@demo-project.iam.gserviceaccount.com";
const file = JSON.stringify({ type: "service_account", project_id: "demo-project", private_key_id: "kid-demo", private_key: privateKey, client_email: EMAIL, client_id: "1", token_uri: "https://oauth2.googleapis.com/token" });
const REG = "1AbCdEfGhIjKlMnOpQrStUvWxYz012345";

const outbound = vi.fn(async () => {
  throw new Error("OUTBOUND CALL — nothing may leave in a test");
});
const saved = { ...process.env };

beforeEach(() => {
  vi.stubGlobal("fetch", outbound);
  outbound.mockClear();
  h.conn.clear();
  h.audits.length = 0;
  process.env.SECRETS_MASTER_KEY = randomBytes(32).toString("base64");
  for (const n of ["DRIVE_REGISTER_FILE_ID", "STUDIO_URL_ALLOW", "GOOGLE_SERVICE_ACCOUNT_JSON", "DRIVE_PRODUCTS_FOLDER_ID", "DRIVE_PRODUCTION_FOLDER_ID", "DRIVE_STUDIO_FOLDER_ID"]) delete process.env[n];
});
afterEach(async () => {
  vi.unstubAllGlobals();
  h.conn.clear();
  await reloadOverlay();
  process.env = { ...saved };
});

describe("what the owner may write", () => {
  it("both are fields of the Drive card, plain (not secret)", () => {
    const names = rowOf("drive")!.fields.map((f) => f.name);
    expect(names).toContain("DRIVE_REGISTER_FILE_ID");
    expect(names).toContain("STUDIO_URL_ALLOW");
    expect(isSecretField(fieldOf("DRIVE_REGISTER_FILE_ID")!)).toBe(false);
    expect(isSecretField(fieldOf("STUDIO_URL_ALLOW")!)).toBe(false);
    expect(fieldOf("STUDIO_URL_ALLOW")!.kind).toBe("hosts");
  });
  it("register id: a Drive id only (letters, digits, - and _), not a link, not a path", () => {
    expect(checkValue(fieldOf("DRIVE_REGISTER_FILE_ID")!, ` ${REG} `)).toEqual({ ok: true, value: REG });
    for (const bad of ["short", "https://docs.google.com/spreadsheets/d/" + REG, "../" + REG, REG + "/edit", "a b c d e f g h i j k", ""]) expect(checkValue(fieldOf("DRIVE_REGISTER_FILE_ID")!, bad).ok, bad).toBe(false);
  });
  it("studio hosts: exact https names only — no star, no IP, nothing internal, no path or port; one clean line comes back", () => {
    const f = fieldOf("STUDIO_URL_ALLOW")!;
    expect(checkValue(f, "cdn.example.com\nfiles.example.org")).toEqual({ ok: true, value: "cdn.example.com,files.example.org" });
    for (const bad of ["*.example.com", "http://cdn.example.com", "10.0.0.1", "localhost", "cdn.example.com/x", "cdn.example.com:8443", "db.internal"]) expect(checkValue(f, bad).ok, bad).toBe(false);
  });
});

describe("saved from the site, read where it was always read", () => {
  it("the register id: saved wins over the server value; «امسح» gives it back", async () => {
    process.env.DRIVE_REGISTER_FILE_ID = "OLDserverFileId1234567890";
    await expect(saveField("DRIVE_REGISTER_FILE_ID", "x", "u-owner")).rejects.toThrow();
    expect(h.conn.size).toBe(0);
    await saveField("DRIVE_REGISTER_FILE_ID", REG, "u-owner");
    expect(h.conn.get("DRIVE_REGISTER_FILE_ID")).toMatchObject({ secret: false, valuePlain: REG });
    expect(process.env.DRIVE_REGISTER_FILE_ID).toBe(REG);
    expect(h.audits[0]).toMatchObject({ action: "connection.save", target: { id: "DRIVE_REGISTER_FILE_ID" } });
    await clearField("DRIVE_REGISTER_FILE_ID", "u-owner");
    expect(process.env.DRIVE_REGISTER_FILE_ID).toBe("OLDserverFileId1234567890");
  });
  it("the studio list is what the download check reads: an unlisted host is refused before any call; empty keeps «any public host, never an internal one»", async () => {
    const resolve = async () => ["93.184.216.34"];
    // nothing saved, nothing in the server: any public https host (as before)
    expect((await checkOutbound("https://anything.example.net/v.mp4", allowListFrom(process.env.STUDIO_URL_ALLOW), { resolve })).hostname).toBe("anything.example.net");
    await saveField("STUDIO_URL_ALLOW", "cdn.example.com\nfiles.example.org", "u-owner");
    expect(h.conn.get("STUDIO_URL_ALLOW")).toMatchObject({ secret: false, valuePlain: "cdn.example.com,files.example.org" });
    const allow = allowListFrom(process.env.STUDIO_URL_ALLOW);
    expect(allow).toEqual(["cdn.example.com", "files.example.org"]);
    expect((await checkOutbound("https://cdn.example.com/v.mp4", allow, { resolve })).hostname).toBe("cdn.example.com");
    for (const u of ["https://evil.cdn.example.com/v.mp4", "https://cdn.example.com.evil.org/v.mp4", "https://anything.example.net/v.mp4"]) await expect(checkOutbound(u, allow, { resolve }), u).rejects.toThrow(OutboundRefused);
    // a listed name that points inside is still refused
    await expect(checkOutbound("https://cdn.example.com/v.mp4", allow, { resolve: async () => ["10.0.0.5"] })).rejects.toThrow(/داخلي/);
    await clearField("STUDIO_URL_ALLOW", "u-owner");
    expect(allowListFrom(process.env.STUDIO_URL_ALLOW)).toEqual([]);
    expect(outbound).not.toHaveBeenCalled();
  });
});

describe("«اختبر الربط» of the Drive card also reads the register file — GET only", () => {
  it("the register is one more read; nothing is written", async () => {
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON = file;
    await saveField("DRIVE_REGISTER_FILE_ID", REG, "u-owner");
    const calls: { url: string; method: string }[] = [];
    const google = (async (u: string | URL, init?: RequestInit) => {
      const url = String(u);
      calls.push({ url, method: init?.method ?? "GET" });
      if (url === "https://oauth2.googleapis.com/token") return new Response(JSON.stringify({ access_token: "tok-demo", expires_in: 3600 }));
      if (url.includes(`/files/${REG}`)) return new Response(JSON.stringify({ id: REG, name: "سجل الفيديوهات", mimeType: "text/csv" }));
      return new Response("{}", { status: 404 });
    }) as typeof fetch;
    const r = await testRow("drive", "u", google);
    expect(r.ok).toBe(true);
    expect(r.message).toContain("ملف السجل: «سجل الفيديوهات»");
    expect(calls.filter((c) => c.url.includes("/drive/v3/")).every((c) => c.method === "GET")).toBe(true);
    expect(calls.some((c) => c.url.includes(`/files/${REG}`))).toBe(true);
    expect(outbound).not.toHaveBeenCalled();
  });
  it("a register the account cannot see is said plainly", async () => {
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON = file;
    process.env.DRIVE_REGISTER_FILE_ID = REG;
    const google = (async (u: string | URL) => (String(u) === "https://oauth2.googleapis.com/token" ? new Response(JSON.stringify({ access_token: "t", expires_in: 3600 })) : new Response("{}", { status: 404 }))) as typeof fetch;
    expect(await testRow("drive", "u", google)).toMatchObject({ ok: false, message: expect.stringContaining("ملف السجل") });
  });
});
