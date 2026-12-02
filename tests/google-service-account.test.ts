/**
 * T5 · D149 — the Google service-account file is a sealed secret entered on the Drive card: pasted or uploaded, validated as a service-account file, stored sealed,
 * never echoed back (only the account's email is shown), and tested with READS only. A fetch trap fails the test if anything but Google's sign-in and Drive reads is called.
 */
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({ conn: new Map<string, Row>(), audits: [] as Row[] }));
vi.mock("@/server/db", () => ({
  db: {
    connectionSetting: {
      findMany: async () => [...h.conn.values()],
      upsert: async ({ where, create, update }: { where: { name: string }; create: Row; update: Row }) => void h.conn.set(where.name, { ...(h.conn.get(where.name) ?? create), ...update, updatedAt: new Date("2026-12-02T10:00:00Z") }),
      deleteMany: async ({ where }: { where: { name: string } }) => void h.conn.delete(where.name),
    },
    user: { findMany: async () => [] },
  },
}));
vi.mock("@/server/audit", () => ({ audit: async (actor: Row, action: string, target: Row, change: Row) => void h.audits.push({ actor, action, target, change }) }));
vi.mock("@/server/connection-status", () => ({ connectionStatuses: async () => ({}) }));
vi.mock("@/server/oms-beat", () => ({ loadOmsBeat: async () => undefined }));

import { checkValue, fieldOf, isSecretField, last4Of } from "@/core/connections";
import { inspectServiceAccount, serviceAccountEmail } from "@/core/service-account";
import { clearField, connectionsView, reloadOverlay, saveField } from "@/server/connections";
import { testRow } from "@/server/connection-tests";
import { openSecret } from "@/server/secrets";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
const EMAIL = "reader@demo-project.iam.gserviceaccount.com";
const file = (over: Row = {}) => JSON.stringify({ type: "service_account", project_id: "demo-project", private_key_id: "kid-demo", private_key: privateKey, client_email: EMAIL, client_id: "1", token_uri: "https://oauth2.googleapis.com/token", ...over });
const NAME = "GOOGLE_SERVICE_ACCOUNT_JSON";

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
  delete process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  delete process.env.DRIVE_PRODUCTS_FOLDER_ID;
  delete process.env.DRIVE_PRODUCTION_FOLDER_ID;
  delete process.env.DRIVE_STUDIO_FOLDER_ID;
});
afterEach(async () => {
  vi.unstubAllGlobals();
  h.conn.clear();
  await reloadOverlay();
  process.env = { ...saved };
});

describe("is it a service-account file", () => {
  it("accepts the real shape and says the email; refuses everything else without repeating any of it", () => {
    expect(inspectServiceAccount(file())).toEqual({ ok: true, info: { email: EMAIL, projectId: "demo-project" } });
    expect(serviceAccountEmail(file())).toBe(EMAIL);
    const bads = ["", "not json", "[]", "{}", file({ type: "authorized_user" }), file({ client_email: "nope" }), file({ client_email: undefined }), file({ private_key: "abc" }), file({ private_key: undefined }), file({ token_uri: "https://evil.example.org/token" }), "x".repeat(25_000)];
    for (const b of bads) {
      const r = inspectServiceAccount(b);
      expect(r.ok, b.slice(0, 40)).toBe(false);
      if (!r.ok) {
        expect(r.error).not.toContain("PRIVATE KEY");
        expect(r.error).not.toContain(EMAIL);
        expect(r.error).not.toContain("kid-demo");
      }
    }
    expect(serviceAccountEmail(file({ type: "other" }))).toBeNull();
    expect(serviceAccountEmail(undefined)).toBeNull();
  });
  it("the Drive field is a sealed secret that shows no last characters, and its check is the same function", () => {
    const f = fieldOf(NAME)!;
    expect(isSecretField(f)).toBe(true);
    expect(last4Of(f, file())).toBeNull();
    expect(checkValue(f, file())).toEqual({ ok: true, value: file() });
    expect(checkValue(f, "{}")).toMatchObject({ ok: false });
    expect(checkValue(f, file({ private_key: "x" }))).toMatchObject({ ok: false });
  });
});

describe("saved sealed, never echoed", () => {
  it("is stored encrypted (not readable in the row), opens only with the master key, and the view carries the email only", async () => {
    const r = await saveField(NAME, file(), "u-owner");
    expect(r).toEqual({ last4: null });
    const row = h.conn.get(NAME)!;
    expect(row).toMatchObject({ secret: true, valuePlain: null, last4: null });
    expect(String(row.valueEnc)).not.toContain("PRIVATE KEY");
    expect(String(row.valueEnc)).not.toContain(EMAIL);
    expect(openSecret(NAME, row.valueEnc as string)).toBe(file());
    expect(openSecret("OTHER_NAME", row.valueEnc as string)).toBeNull();
    // the audit says a sealed value was saved, never the value
    expect(JSON.stringify(h.audits)).not.toContain("PRIVATE KEY");
    expect(JSON.stringify(h.audits)).not.toContain(EMAIL);
    expect(h.audits[0]).toMatchObject({ action: "connection.save", change: { after: { kind: "file", sealed: true } } });

    const view = await connectionsView();
    const f = view.rows.find((x) => x.key === "drive")!.fields.find((x) => x.name === NAME)!;
    expect(f).toMatchObject({ source: "app", account: EMAIL });
    expect(f.value).toBeUndefined();
    expect(JSON.stringify(view)).not.toContain("PRIVATE KEY");
    expect(JSON.stringify(view)).not.toContain("kid-demo");
  });
  it("a bad paste saves nothing; without the master key nothing is stored; «امسح» removes it", async () => {
    await expect(saveField(NAME, "{}", "u-owner")).rejects.toThrow();
    await expect(saveField(NAME, file({ type: "x" }), "u-owner")).rejects.toThrow(/Service Account/);
    expect(h.conn.size).toBe(0);
    delete process.env.SECRETS_MASTER_KEY;
    await expect(saveField(NAME, file(), "u-owner")).rejects.toThrow();
    expect(h.conn.size).toBe(0);
    process.env.SECRETS_MASTER_KEY = randomBytes(32).toString("base64");
    await saveField(NAME, file(), "u-owner");
    await clearField(NAME, "u-owner");
    expect(h.conn.size).toBe(0);
    expect(process.env.GOOGLE_SERVICE_ACCOUNT_JSON).toBeUndefined();
  });
});

describe("«اختبر الربط» reads only", () => {
  const calls: { url: string; method: string }[] = [];
  const google = (async (u: string | URL, init?: RequestInit) => {
    const url = String(u);
    calls.push({ url, method: init?.method ?? "GET" });
    if (url === "https://oauth2.googleapis.com/token") return new Response(JSON.stringify({ access_token: "tok-demo", expires_in: 3600 }));
    if (url.startsWith("https://www.googleapis.com/drive/v3/files/")) return new Response(JSON.stringify({ id: "root", name: "My Drive", mimeType: "application/vnd.google-apps.folder" }));
    return new Response("{}", { status: 404 });
  }) as typeof fetch;

  it("nothing saved: says so; a file with a wrong shape: says what is wrong; no call is made for either", async () => {
    calls.length = 0;
    expect(await testRow("drive", "u", google)).toMatchObject({ ok: false, message: expect.stringContaining("ناقص") });
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON = file({ type: "x" });
    const r = await testRow("drive", "u", google);
    expect(r).toMatchObject({ ok: false, message: expect.stringContaining("Service Account") });
    expect(r.message).not.toContain("PRIVATE KEY");
    expect(calls).toHaveLength(0);
  });

  it("a good file: one sign-in with Google and GETs on Drive only — never a write — and the answer names the account, not the key", async () => {
    await saveField(NAME, file(), "u-owner");
    process.env.DRIVE_PRODUCTS_FOLDER_ID = "FOLDER1";
    calls.length = 0;
    const r = await testRow("drive", "u-owner", google);
    expect(r).toMatchObject({ ok: true, message: expect.stringContaining(EMAIL) });
    expect(r.message).not.toContain("PRIVATE KEY");
    expect(calls.filter((c) => c.url.includes("oauth2.googleapis.com"))).toHaveLength(1);
    const drive = calls.filter((c) => !c.url.includes("oauth2.googleapis.com"));
    expect(drive.length).toBeGreaterThan(0);
    for (const c of drive) {
      expect(c.method).toBe("GET");
      expect(c.url.startsWith("https://www.googleapis.com/drive/v3/")).toBe(true);
    }
    expect(outbound).not.toHaveBeenCalled();
    const audited = h.audits.find((a) => a.action === "connection.test")!;
    expect(JSON.stringify(audited)).not.toContain("PRIVATE KEY");
  });

  it("Google refusing the file is said in words (never the body)", async () => {
    await saveField(NAME, file(), "u-owner");
    const refuse = (async (u: string | URL) => (String(u).includes("oauth2") ? new Response("invalid_grant secret-detail", { status: 400 }) : new Response("{}"))) as typeof fetch;
    const r = await testRow("drive", "u-owner", refuse);
    expect(r.ok).toBe(false);
    expect(r.message).not.toContain("secret-detail");
  });
});
