/** The paged reader of the bank table (D270): pages of 200, the first row is the header, a cap per run, a timeout per page, a page that fails ends the read, a ref that is not a tab is refused. Read only. */
import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { PAGE_ROWS, SheetsError, readRowsPaged } from "@/adapters/sheets";

const key = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } }).privateKey;
function sheetOf(total: number, failAt: number | null = null, gap: [number, number] | null = null) {
  const urls: string[] = [];
  const f = (async (url: string | URL, init?: RequestInit) => {
    const u = String(url);
    if (u.includes("oauth2.googleapis.com")) return new Response(JSON.stringify({ access_token: "t", expires_in: 3600 }));
    urls.push(decodeURIComponent(u));
    expect(init?.method ?? "GET").toBe("GET"); // read only
    const m = /!A(\d+):L(\d+)/.exec(decodeURIComponent(u))!;
    const from = Number(m[1]);
    const to = Number(m[2]);
    if (failAt !== null && from >= failAt) return new Response("{}", { status: 429 });
    const rows: string[][] = [];
    for (let r = from; r <= Math.min(to, total + 1); r++) if (!gap || r < gap[0] || r > gap[1]) rows.push(r === 1 ? ["الرقم", "المنتج", "الحالة"] : [`AA_V${r - 1}`, "AA", "جديد"]);
    return new Response(JSON.stringify({ values: rows }));
  }) as typeof fetch;
  return { urls, o: { account: { client_email: "sa@x.test", private_key: key }, fetch: f } as never };
}
const ID = "abcdefghij1234567890";

describe("the paged reader", () => {
  it("reads a tab larger than one page, header from the first row", async () => {
    const s = sheetOf(450);
    const r = await readRowsPaged(s.o, `${ID}!بنك`, 5000);
    expect(r.rows).toHaveLength(450);
    expect(r.rows[0]).toEqual({ الرقم: "AA_V1", المنتج: "AA", الحالة: "جديد" });
    expect(r.truncated).toBe(false);
    expect(s.urls).toHaveLength(6); // three pages with rows, then three empty ones in a row: that is how the end is known
    expect(s.urls[1]).toContain(`!A${PAGE_ROWS + 1}:L${PAGE_ROWS * 2}`);
  });
  it("stops at the cap and says so", async () => {
    const r = await readRowsPaged(sheetOf(450).o, `${ID}!بنك`, 300);
    expect(r.rows).toHaveLength(300);
    expect(r.truncated).toBe(true);
  });
  it("a tab of exactly the cap is read whole (not «too big»); one more real row is", async () => {
    expect((await readRowsPaged(sheetOf(300).o, `${ID}!بنك`, 300)).truncated).toBe(false);
    expect((await readRowsPaged(sheetOf(301).o, `${ID}!بنك`, 300)).truncated).toBe(true);
  });
  it("a page that fails ends the read with the error", async () => {
    await expect(readRowsPaged(sheetOf(450, 201).o, `${ID}!بنك`, 5000)).rejects.toBeInstanceOf(SheetsError);
  });
  it("an empty tab is empty", async () => {
    expect(await readRowsPaged(sheetOf(0).o, `${ID}!بنك`, 100)).toMatchObject({ rows: [] });
  });
  it("blank rows in the middle do not end the read (the API leaves them out of a short page)", async () => {
    const r = await readRowsPaged(sheetOf(450, null, [150, 230]).o, `${ID}!بنك`, 5000);
    expect(r.rows).toHaveLength(450 - 81);
    expect(r.rows.at(-1)).toMatchObject({ الرقم: "AA_V450" });
  });
  it("a blank stretch of more than a page inside the tab does not lose the rows after it", async () => {
    const r = await readRowsPaged(sheetOf(900, null, [101, 560]).o, `${ID}!بنك`, 5000);
    expect(r.rows).toHaveLength(900 - 460);
    expect(r.rows.at(-1)).toMatchObject({ الرقم: "AA_V900" });
  });
  it("a tab name typed already quoted is not quoted twice", async () => {
    const s = sheetOf(3);
    await readRowsPaged(s.o, `${ID}!'بنك الفيديوهات'`, 100);
    expect(s.urls[0]).toContain("'بنك الفيديوهات'!A1:L200");
    expect(s.urls[0]).not.toContain("''");
  });
  it("a tab name with a space is quoted in the range", async () => {
    const s = sheetOf(3);
    await readRowsPaged(s.o, `${ID}!بنك الفيديوهات`, 100);
    expect(s.urls[0]).toContain("'بنك الفيديوهات'!A1:L200");
  });
  it("a ref with no tab, or with a range, is refused", async () => {
    await expect(readRowsPaged(sheetOf(1).o, ID, 10)).rejects.toBeInstanceOf(SheetsError);
    await expect(readRowsPaged(sheetOf(1).o, `${ID}!A1:L9`, 10)).rejects.toBeInstanceOf(SheetsError);
  });
});
