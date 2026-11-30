/**
 * AUDIT FIX A2 + A3 (D118). Production: the replies row read «مربوط» while its own test said the key was rejected, and the Meta row's test sent the owner to
 * the server panel. Here: a row whose last test or pull failed is «مفصول» with the reason, only a newly saved value wipes that, the OMS test asks exactly what
 * the pull asks, and a missing key is pointed at its own box.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/db", () => ({ db: { auditLog: { create: async () => ({}) } } }));
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));

import { connStatus, jobReason, withoutCoolify } from "@/core/connection-status";
import { missingText, INTEGRATIONS } from "@/core/readiness";
import { ROWS } from "@/core/connections";
import { testRow } from "@/server/connection-tests";

const at = (h: number) => new Date(`2026-11-30T${String(h).padStart(2, "0")}:00:00Z`);

describe("is a row really connected", () => {
  it("a rejected key reads «failed» with its reason, even with the values saved and older pulls that went well", () => {
    const st = connStatus(true, [{ ok: false, at: at(12), reason: "نظام الردود رفض المفتاح" }, { ok: true, at: at(13) }], at(8));
    expect(st).toMatchObject({ state: "failed", reason: "نظام الردود رفض المفتاح" });
  });

  it("only a newly saved value wipes the old failure — and then it is «untested», not «ok»", () => {
    const failed = { ok: false, at: at(9), reason: "r" };
    expect(connStatus(true, [failed], at(10)).state).toBe("untested");
    expect(connStatus(true, [failed], at(8)).state).toBe("failed");
  });

  it("a pull that came without a part is «partial»; missing values are «missing» whatever happened before", () => {
    expect(connStatus(true, [{ ok: true, partial: true, at: at(9), reason: "ناقص" }]).state).toBe("partial");
    expect(connStatus(false, [{ ok: true, at: at(9) }]).state).toBe("missing");
    expect(connStatus(true, []).state).toBe("untested");
    expect(connStatus(true, [{ ok: true, at: at(9) }]).state).toBe("ok");
  });

  it("a stored failure is read in Arabic: a status becomes words, and an old sentence no longer sends anyone to the server panel", () => {
    expect(jobReason("replies", "Replies /capacity answered 401", "نظام الردود")).toContain("رفض المفتاح");
    expect(jobReason("meta", "ميتا (قراءة) مش مربوط — ناقص: META_SYSTEM_USER_TOKEN. ضيفه بـ Coolify.", "ميتا")).not.toContain("Coolify");
    expect(jobReason("drive", "socket hang up", "درايف")).not.toContain("socket");
    expect(withoutCoolify("ضيفه بـ Coolify.")).not.toContain("Coolify");
  });
});

describe("a missing key is pointed at its own box (A3)", () => {
  it("Meta: the box and the row, never the server panel", () => {
    expect(missingText("meta", {})).toBe("ميتا (قراءة) مش مربوط — ناقص: «توكن المستخدم النظامي». الصقه بالإعدادات ← الربط ← سطر «ميتا (System User)».");
  });

  it("no link's sentence names Coolify, and a link with boxes names no variable", () => {
    const boxed = new Set(ROWS.flatMap((r) => r.fields.map((f) => f.name)));
    for (const i of INTEGRATIONS) {
      const t = missingText(i.key, {})!;
      expect(t, i.key).not.toContain("Coolify");
      if (i.needs.every((g) => g.some((n) => boxed.has(n)))) expect(t, i.key).not.toMatch(/[A-Z]{3,}_[A-Z_]+/);
    }
  });
});

describe("the OMS test asks what the pull asks", () => {
  const env = { OMS_BASE_URL: "https://oms.example", OMS_TOKEN: "key-example" };
  const run = async (answer: (url: URL) => Response) => {
    const before = { ...process.env };
    Object.assign(process.env, env);
    const asked: URL[] = [];
    try {
      const r = await testRow("oms", "u", (async (u: string) => {
        const url = new URL(u);
        asked.push(url);
        return answer(url);
      }) as unknown as typeof fetch);
      return { r, asked };
    } finally {
      process.env = before;
    }
  };
  const ok = () => new Response(JSON.stringify({ items: [] }));

  it("passes only when the cost fields AND the orders door both answer", async () => {
    const { r, asked } = await run(ok);
    expect(r.ok).toBe(true);
    expect(asked.map((u) => u.pathname)).toEqual(["/api/v1/products", "/api/v1/orders/attribution"]);
    expect(asked[0]!.searchParams.get("fields")).toContain("unit_cost_usd");
  });

  it("the production case — products answer without costs only — is a failed test that names the permission", async () => {
    const { r } = await run((url) => (url.searchParams.get("fields")?.includes("unit_cost_usd") ? new Response("{}", { status: 403 }) : ok()));
    expect(r.ok).toBe(false);
    expect(r.message).toContain("قراءة تكلفة المنتج");
    expect(r.message).not.toContain("key-example");
  });

  it("a closed orders door fails the test even when the products answer", async () => {
    const { r } = await run((url) => (url.pathname.endsWith("attribution") ? new Response("{}", { status: 403 }) : ok()));
    expect(r.ok).toBe(false);
    expect(r.message).toContain("باب الطلبات");
  });
});
