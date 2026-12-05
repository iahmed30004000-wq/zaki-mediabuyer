/**
 * LEGO · L18 — Google Sheets as pieces the site runs itself: «اقرا … من الشيت» and «سجّل … على الشيت» with the service account the owner linked; without the connection the piece says «ناقصها ربط» and goes to its fallback.
 */
import { SPRITE_URL } from "@/lego/sprite-url";
import { generateKeyPairSync } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { appendRows, parseRef, readRows, SheetsError } from "@/adapters/sheets";
import { dryRun, planPiece } from "@/core/piece-run";

const key = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } }).privateKey;
const calls: { url: string; method: string; body?: string }[] = [];
let sheet: unknown[][] | null = [["اسم", "تقييم", "سعر"], ["أ", "9", "3"], ["ب", "4", "8"], [], ["ج", "", "1"]];
let status = 200;
const fakeFetch = (async (url: string | URL, init?: RequestInit) => {
  const u = String(url);
  calls.push({ url: u, method: init?.method ?? "GET", ...(init?.body ? { body: String(init.body) } : {}) });
  if (u.includes("oauth2.googleapis.com")) return new Response(JSON.stringify({ access_token: "t", expires_in: 3600 }));
  if (status !== 200) return new Response("{}", { status });
  return new Response(JSON.stringify(u.includes(":append") ? { updates: {} } : { values: sheet }));
}) as typeof fetch;

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, linked: true }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/notify", () => ({ createNotification: async () => ({ created: true, id: "n" }) }));
vi.mock("@/lib/numbers-view", () => ({ loadNumbers: async () => ({ demo: false, totals: { current: {}, prev: {}, avg7: {} }, products: [] }) }));
vi.mock("@/adapters/drive", async (orig) => ({ ...(await orig<typeof import("@/adapters/drive")>()), driveFromEnv: () => (h.linked ? { account: { client_email: "sa@x.test", private_key: key }, fetch: fakeFetch } : null) }));

import { ADAPTERS, adapterMissing, adapterSupports } from "@/server/piece-adapters";
import { readFileSync } from "node:fs";
import { createElement as el } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ASSETS, CHAR_PRESETS as SITE_CHARS } from "@/components/ui/world/assets";
import * as W5char from "@/components/tasks/char-picker";
import * as W5logo from "@/components/tasks/logo-picker";
import type { WorldDeskView, WorldSystemView } from "@/core/world";
import { mapShared, PHOSPHOR_OF, systemIcon } from "@/lego/adapter-shared";
import { AxFx, AxIcon, axOf, FX, ICA, motionOf } from "@/lego/motion";
import { LegoCharPicker, LegoLogoPicker, LegoPickSheet, LegoSheet, LegoToastHost, useLegoToast } from "@/lego/sheets";
import { followsSiteLink } from "@/lego/sheets/sheet";
import { CHAR_PRESETS, charTiles, logoErrorSentence, logoFileProblem, logoPlan, ownPicture, pickErrorSentence } from "@/lego/sheets/pick-helpers";
import { createSheetHistory, DRAG_CLOSE_PX, dragCloses, dragOffset, dragStarts, trapTarget, type HistoryEnv } from "@/lego/sheets/sheet-logic";
import { toastMs } from "@/lego/sheets/toast";
import { ICON_NAMES } from "@/lego/sprite";

const SA = { account: { client_email: "sa@x.test", private_key: key }, fetch: fakeFetch };
const SID = "1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms";

beforeEach(() => {
  calls.length = 0;
  status = 200;
  sheet = [["اسم", "تقييم", "سعر"], ["أ", "9", "3"], ["ب", "4", "8"], [], ["ج", "", "1"]];
  h.linked = true;
});

describe("the Sheets adapter", () => {
  it("reads a ref as the id alone or with a tab; anything else is not one", () => {
    expect(parseRef(SID)).toEqual({ id: SID, range: "" });
    expect(parseRef(`${SID}!الورقة1`)).toEqual({ id: SID, range: "الورقة1" });
    expect(parseRef("x")).toBeNull();
    expect(parseRef("a b c d e f g h i j k")).toBeNull();
  });
  it("the first row is the header; empty rows and empty cells are left out", async () => {
    const r = await readRows(SA, SID);
    expect(r.headers).toEqual(["اسم", "تقييم", "سعر"]);
    expect(r.rows).toEqual([{ اسم: "أ", تقييم: "9", سعر: "3" }, { اسم: "ب", تقييم: "4", سعر: "8" }, { اسم: "ج", سعر: "1" }]);
    expect(calls.some((c) => c.url.includes("/v4/spreadsheets/") && c.url.includes("/values/"))).toBe(true);
    expect(calls.find((c) => c.url.includes("/values/"))!.url).toContain("A1%3AL201");
  });
  it("says in words what went wrong", async () => {
    status = 403;
    await expect(readRows(SA, SID)).rejects.toThrow("الشيت مش مشارَك مع الحساب المربوط");
    status = 404;
    await expect(readRows(SA, SID)).rejects.toBeInstanceOf(SheetsError);
    await expect(readRows(SA, "x")).rejects.toThrow("معرّف الشيت مش صح");
  });
  it("adds rows at the end, typed as text (nothing evaluated)", async () => {
    expect(await appendRows(SA, `${SID}!Sheet1`, [["a", 1]])).toBe(1);
    const c = calls.find((x) => x.method === "POST" && x.url.includes(":append"))!;
    expect(c.url).toContain("valueInputOption=RAW");
    expect(c.url).toContain("insertDataOption=INSERT_ROWS");
    expect(JSON.parse(c.body!)).toEqual({ majorDimension: "ROWS", values: [["a", 1]] });
    expect(await appendRows(SA, SID, [])).toBe(0);
  });
});

const ctx = (slots: Record<string, string>, bag: object = {}) => ({ workflow: "job", workflowId: "w1", workflowName: "job", runRef: "r1", node: { id: "a", type: "step", label: "x", slots } as never, prev: null, bag, now: new Date("2026-11-30T10:00:00Z") });

describe("the pieces", () => {
  beforeEach(async () => {
    for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
    await h.db.systemObject.create({ data: { system: "sheets", capability: "read", label: "المنتجات", ref: SID, active: true } });
    await h.db.systemObject.create({ data: { system: "sheets", capability: "rows", label: "السجل", ref: `${SID}!Sheet1`, active: true } });
  });
  it("only a sheet is the site's to read and write", () => {
    expect(adapterSupports("read", { sys: "sheets", what: "المنتجات" })).toBe(true);
    expect(adapterSupports("read", { sys: "email", what: "x" })).toBe(false);
    expect(adapterSupports("rows", { sys: "sheets", what: "السجل" })).toBe(true);
    expect(adapterSupports("rows", { sys: "sheets" })).toBe(false);
  });
  it("read: the rows become items (numbers as numbers) and a list under the sheet's name", async () => {
    const r = await ADAPTERS.read!.run(ctx({ sys: "sheets", what: "المنتجات" }) as never);
    expect(r).toMatchObject({ ok: true, note: "قرينا 3 صف من «المنتجات»" });
    const bag = (r as { bag: { items: object[]; lists: Record<string, object[]> } }).bag;
    expect(bag.items[0]).toEqual({ اسم: "أ", تقييم: 9, سعر: 3 });
    expect(Object.keys(bag.lists).sort()).toEqual(["الشيت", "المنتجات"]);
  });
  it("read after a list is there keeps that list and stores the sheet as a list to compare against", async () => {
    const r = await ADAPTERS.read!.run(ctx({ sys: "sheets", what: "المنتجات" }, { items: [{ id: "x" }] }) as never);
    expect((r as { bag: { items: object[] } }).bag.items).toEqual([{ id: "x" }]);
  });
  it("read refuses a sheet with a customer's data in it, and a name with no link", async () => {
    sheet = [["اسم", "جوال"], ["أ", "0791234567"]];
    expect(await ADAPTERS.read!.run(ctx({ sys: "sheets", what: "المنتجات" }) as never)).toMatchObject({ ok: false, error: expect.stringContaining("بيانات زبون") });
    expect(await ADAPTERS.read!.run(ctx({ sys: "sheets", what: "مجهول" }) as never)).toMatchObject({ ok: false, error: expect.stringContaining("ناقص: رابط") });
  });
  it("rows: follows the sheet's own header row; with no list it fails in words", async () => {
    const r = await ADAPTERS.rows!.run(ctx({ sys: "sheets", what: "السجل" }, { items: [{ سعر: 5, اسم: "د" }] }) as never);
    expect(r).toMatchObject({ ok: true, note: "سجّلنا 1 صف بـ«السجل»" });
    expect(JSON.parse(calls.find((c) => c.url.includes(":append"))!.body!).values).toEqual([["د", "", 5]]);
    expect(await ADAPTERS.rows!.run(ctx({ sys: "sheets", what: "السجل" }) as never)).toMatchObject({ ok: false });
  });
  it("without the connection: «ناقصها ربط» — at the plan, in «جرّبها», and if it runs anyway", async () => {
    h.linked = false;
    const prev = { ...process.env };
    delete process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
    expect(adapterMissing("read", { sys: "sheets", what: "x" })).toBe("ناقص مفتاح: ملف حساب جوجل — حطّه من الربط ← جوجل درايف (Service Account)");
    expect(adapterMissing("read", { sys: "email" })).toBeNull();
    const node = { id: "a", type: "step", label: "x", permission: "green", piece: "read", slots: { sys: "sheets", what: "المنتجات" }, executor: "system", assignee: "site" } as never;
    const plan = planPiece(node, { adapters: adapterSupports, missing: adapterMissing, jobAssignee: "gem" });
    expect(plan).toMatchObject({ mode: "handoff", assignee: "owner", reason: "ناقص مفتاح: ملف حساب جوجل — حطّه من الربط ← جوجل درايف (Service Account)" }); // T4 · D144: it STOPS for the owner
    expect(dryRun([node], { adapters: adapterSupports, missing: adapterMissing }, { names: {}, systems: [{ key: "sheets", name: "الشيت", active: true }], rules: [], workflowKey: "j" })[0]!.missing).toContain("ناقص مفتاح: ملف حساب جوجل — حطّه من الربط ← جوجل درايف (Service Account)");
    expect(await ADAPTERS.read!.run(ctx({ sys: "sheets", what: "المنتجات" }) as never)).toMatchObject({ ok: false, error: "ناقص مفتاح: ملف حساب جوجل — حطّه من الربط ← جوجل درايف (Service Account)" });
    process.env = prev;
  });
});


// ───────────────────────── LEGO PARITY P3-4 · the sheets, the pickers, the icon motion, the toast ─────────────────────────
const APP_JS = readFileSync("docs/lego/world-pack/mockup/src/app.js", "utf8");
const LEGO_CSS = readFileSync("src/lego/lego.css", "utf8");
/** the mockup's `I(n)`, as markup */
const I = (n: string) => `<svg class="i" aria-hidden="true"><use href="${SPRITE_URL}#i-${n}"/></svg>`;
/** React writes `<use …></use>`; the mockup `<use …/>` — the same markup */
const norm = (html: string) => html.replace(/<use href="([^"]+)"><\/use>/g, '<use href="$1"/>');

describe("parity P3-4 · the sheet's behaviour (pure parts)", () => {
  it("drag: follows the finger only downwards, closes strictly past 90 px", () => {
    expect(DRAG_CLOSE_PX).toBe(90);
    expect(dragOffset(100, 160)).toBe(60);
    expect(dragOffset(100, 40)).toBe(0);
    expect(dragCloses(90)).toBe(false);
    expect(dragCloses(91)).toBe(true);
  });
  it("drag starts on the grab bar / title, or in a body scrolled to the top that is not a field", () => {
    expect(dragStarts({ onHandle: true, bodyScrollTop: 300, onField: true })).toBe(true);
    expect(dragStarts({ onHandle: false, bodyScrollTop: 0, onField: false })).toBe(true);
    expect(dragStarts({ onHandle: false, bodyScrollTop: 12, onField: false })).toBe(false);
    expect(dragStarts({ onHandle: false, bodyScrollTop: 0, onField: true })).toBe(false);
    expect(dragStarts({ onHandle: false, bodyScrollTop: null, onField: false })).toBe(false);
  });
  const fakeEnv = () => {
    const log: string[] = [];
    const later: (() => void)[] = [];
    let entry = false;
    const env: HistoryEnv = {
      hasEntry: () => entry,
      push: () => {
        entry = true;
        log.push("push");
      },
      back: () => {
        entry = false;
        log.push("back");
      },
      release: () => {
        entry = false;
        log.push("release");
      },
      later: (fn) => void later.push(fn),
    };
    return { env, log, flush: () => later.splice(0).forEach((f) => f()), popped: () => void (entry = false) };
  };
  it("history: a sheet pushes one entry, and goes back over it when it closes any other way", () => {
    const t = fakeEnv();
    const hs = createSheetHistory(t.env);
    hs.opened();
    expect(t.log).toEqual(["push"]);
    hs.closed();
    t.flush();
    expect(t.log).toEqual(["push", "back"]);
  });
  it("history: a link followed inside the sheet keeps the entry (released, never gone back over), so the page can change", () => {
    const t = fakeEnv();
    const hs = createSheetHistory(t.env);
    hs.opened();
    hs.leave();
    hs.closed();
    t.flush();
    expect(t.log).toEqual(["push", "release"]);
  });
  it("history: after a followed link the next sheet closes the normal way again", () => {
    const t = fakeEnv();
    const hs = createSheetHistory(t.env);
    hs.opened();
    hs.leave();
    hs.closed();
    t.flush();
    hs.opened();
    hs.closed();
    t.flush();
    expect(t.log).toEqual(["push", "release", "push", "back"]);
  });
  it("followsSiteLink: a plain tap on a link of the site, in this tab, is a navigation; a button, an outside link, a new tab and a modified click are not", () => {
    const origin = "https://site.test";
    const a = (href: string, extra: Record<string, unknown> = {}) => ({ href, target: "", hasAttribute: () => false, ...extra });
    const click = (anchor: unknown, over: Record<string, unknown> = {}) => ({ target: { closest: () => anchor }, button: 0, ...over });
    expect(followsSiteLink(click(a("https://site.test/settings")), origin)).toBe(true);
    expect(followsSiteLink(click(a("https://other.test/x")), origin)).toBe(false);
    expect(followsSiteLink(click(a("https://site.test/x", { target: "_blank" })), origin)).toBe(false);
    expect(followsSiteLink(click(null), origin)).toBe(false);
    expect(followsSiteLink(click(a("https://site.test/x"), { ctrlKey: true }), origin)).toBe(false);
    expect(followsSiteLink(click(a("https://site.test/x"), { defaultPrevented: true }), origin)).toBe(false);
  });
  it("history: the phone's Back already popped the entry, so the close does not go back again", () => {
    const t = fakeEnv();
    const hs = createSheetHistory(t.env);
    hs.opened();
    t.popped();
    hs.closed();
    t.flush();
    expect(t.log).toEqual(["push"]);
  });
  it("history: a pick that opens the next sheet in the same task keeps the one entry", () => {
    const t = fakeEnv();
    const hs = createSheetHistory(t.env);
    hs.opened();
    hs.closed();
    hs.opened();
    t.flush();
    expect(t.log).toEqual(["push"]);
    hs.closed();
    t.flush();
    expect(t.log).toEqual(["push", "back"]);
    expect(hs.openCount).toBe(0);
  });
  it("Tab trap: wraps at both ends, lets the browser move inside, keeps focus on the sheet when nothing can take it", () => {
    expect(trapTarget(3, 2, false)).toBe(0);
    expect(trapTarget(3, 0, true)).toBe(2);
    expect(trapTarget(3, -1, true)).toBe(2);
    expect(trapTarget(3, -1, false)).toBe(0);
    expect(trapTarget(3, 1, false)).toBeNull();
    expect(trapTarget(3, 1, true)).toBeNull();
    expect(trapTarget(0, -1, false)).toBe("self");
  });
});

describe("parity P3-4 · the sheet, the pick sheet and the toast markup", () => {
  it("LegoSheet is the mockup's #scrim + #sheet (.grab .sh-h .sh-b), nothing when closed", () => {
    expect(renderToStaticMarkup(el(LegoSheet, { open: false, title: "x", onClose: () => {}, children: "y" }))).toBe("");
    const out = renderToStaticMarkup(el(LegoSheet, { open: true, title: "خيارات المهمة", onClose: () => {}, children: el("p", null, "جسم") }));
    expect(out).toMatch(/<div id="scrim"[^>]*><\/div>/);
    expect(out).toMatch(/<section id="sheet"[^>]*role="dialog"[^>]*aria-modal="true"/);
    expect(out).toContain('<div class="grab" aria-hidden="true"');
    expect(out).toMatch(/<div class="sh-h"[^>]*><h2[^>]*>خيارات المهمة<\/h2><button type="button" class="ib" aria-label="سكّر">/);
    expect(out).toContain(`<use href="${SPRITE_URL}#i-x"></use>`);
    expect(out).toMatch(/<div class="sh-b"[^>]*><p>جسم<\/p><\/div><\/section>/);
  });
  it("LegoPickSheet is the mockup's pickSheet: note, .opts > .opt (.on + check, .dis, .red, .oi / small), «أو اكتب غيرها»", () => {
    const pick = { title: "كل قديش؟", note: "ملاحظة", cur: "ساعة", custom: true as const, onPick: () => {}, opts: [{ v: "نص ساعة", l: "نص ساعة" }, { v: "ساعة", l: "ساعة", sub: "كل ساعة", ic: "clock" }, { v: "x", l: "ما بيشتغل", dis: true }, { v: "d", l: "احذف", red: true }] };
    const out = norm(renderToStaticMarkup(el(LegoPickSheet, { pick, onClose: () => {} })));
    expect(out).toContain("<p>ملاحظة</p>");
    expect(out).toContain('<div class="opts">');
    expect(out).toContain('<button type="button" class="opt">');
    expect(out).toContain(`<button type="button" class="opt on"><span class="oi">${I("clock")}</span><span>ساعة<small>كل ساعة</small></span>${I("check")}</button>`);
    expect(out).toMatch(/class="opt dis"/);
    expect(out).toMatch(/class="opt red"/);
    expect(out).toContain('<div class="field"><input id="cus" type="text" placeholder="أو اكتب غيرها" autoComplete="off"/><button type="button" class="btn">تم</button></div>');
    expect(renderToStaticMarkup(el(LegoPickSheet, { pick: null, onClose: () => {} }))).toBe("");
  });
  it("the mockup's pickSheet template has these same classes (so the test above is the mockup's markup)", () => {
    const t = /function pickSheet\(o\)\{[\s\S]*?\n\n/.exec(APP_JS)![0];
    for (const c of ['class="opts"', "opt${x.v===o.cur?' on':''}${x.dis?' dis':''}${x.red?' red':''}", 'class="oi"', "<small>", 'class="field"', 'id="cus"', "أو اكتب غيرها", ">تم<"]) expect(t).toContain(c);
  });
  it("the toast: 5.2 s with an undo, 2.4 s without; always in the page (hidden), a polite live region", () => {
    expect(toastMs(true)).toBe(5200);
    expect(toastMs(false)).toBe(2400);
    const out = renderToStaticMarkup(el(LegoToastHost, null, el("i", null)));
    expect(out).toMatch(/^<i><\/i><div id="toast" role="status" aria-live="polite" hidden=""[^>]*><\/div>$/);
    expect(typeof useLegoToast).toBe("function");
  });
});

describe("parity P3-4 · the pickers", () => {
  const withQuery = (child: ReturnType<typeof el>) => el(QueryClientProvider, { client: new QueryClient() }, child);
  it("the character picker: the sheet, 17 .chop pictures in the mockup's order, .chop.up «صورة من عندك», «بدون صورة (3D)» only when he has one", () => {
    const some = norm(renderToStaticMarkup(withQuery(el(LegoCharPicker, { deskKey: "muse", current: "/world/chars/grok.webp", onClose: () => {} }))));
    expect(some).toContain("<h2");
    expect(some).toContain("اختار شخصية");
    expect(some).toContain('<div class="chgrid"');
    expect(some.match(/class="chop( on)?"/g)).toHaveLength(17);
    expect(some).toContain('class="chop on"');
    expect(some.indexOf("/world/chars/muse.webp")).toBeLessThan(some.indexOf("/world/chars/claude.webp"));
    expect(some.indexOf("/world/chars/girl.webp")).toBeLessThan(some.indexOf("/world/chars/dot0.webp"));
    expect(some).toContain(`class="chop up"`);
    expect(some).toContain(`${I("upload-simple")}<span>صورة من عندك</span>`);
    expect(some).toContain("بدون صورة (3D)");
    const none = renderToStaticMarkup(withQuery(el(LegoCharPicker, { deskKey: "muse", current: null, onClose: () => {} })));
    expect(none).not.toContain("بدون صورة (3D)");
    expect(none).not.toContain('class="chop on"');
    const own = renderToStaticMarkup(withQuery(el(LegoCharPicker, { deskKey: "muse", current: "/api/world/files/abc.png", onClose: () => {} })));
    expect(own.match(/class="chop( on)?"/g)).toHaveLength(18);
  });
  it("the logo picker: «حط شعار» with no logo; «غيّر الشعار» + the picture + «شيله» with one", () => {
    const none = norm(renderToStaticMarkup(withQuery(el(LegoLogoPicker, { kind: "system", keyOf: "orders", current: null, onClose: () => {} }))));
    expect(none).toContain("حط شعار");
    expect(none).toContain(`<div class="logo-row">`);
    expect(none).toContain(`${I("image")}حط شعار`);
    expect(none).not.toContain("شيله");
    const has = norm(renderToStaticMarkup(withQuery(el(LegoLogoPicker, { kind: "desk", keyOf: "muse", current: "/api/world/files/logo1.png", onClose: () => {} }))));
    expect(has).toContain('<img src="/api/world/files/logo1.png" alt=""/>');
    expect(has).toContain(`${I("image")}غيّر الشعار`);
    expect(has).toContain(`${I("trash")}شيله`);
  });
  it("the preset list is the site's: same files, same order as ASSETS.chars (and the mockup's CHOPT)", () => {
    expect(CHAR_PRESETS).toEqual(SITE_CHARS);
    const chopt = /const CHOPT=\[([^\]]*)\]\.concat\(Array\.from\(\{length:(\d+)\}/.exec(APP_JS)!;
    const first = [...chopt[1]!.matchAll(/chars\/([a-z0-9]+)\.webp/g)].map((m) => m[1]);
    expect(CHAR_PRESETS.map((p) => p.key)).toEqual([...first, ...Array.from({ length: Number(chopt[2]) }, (_, i) => "dot" + i)]);
    expect(CHAR_PRESETS.map((p) => p.url)).toEqual(Object.values(ASSETS.chars));
  });
  it("the ported helpers behave like the W5 ones they come from", () => {
    for (const cur of [null, "/world/chars/grok.webp", "/api/world/files/x.png"]) {
      expect(charTiles(CHAR_PRESETS, cur)).toEqual(W5char.charTiles(CHAR_PRESETS, cur));
      expect(ownPicture(CHAR_PRESETS, cur)).toEqual(W5char.ownPicture(CHAR_PRESETS, cur));
      for (const f of [{ file: null, clear: true }, { file: { type: "image/png", size: 5 } as unknown as File, clear: false }, { file: null, clear: false }]) expect(logoPlan(f, cur)).toEqual(W5logo.logoPlan(f, cur));
    }
    for (const step of ["resize", "upload", "save"] as const) for (const said of [null, "", "صار خطأ (500)", "جملة الموقع"]) expect(pickErrorSentence(step, said)).toBe(W5char.pickErrorSentence(step, said));
    for (const f of [{ type: "image/png", size: 10 }, { type: "image/gif", size: 10 }, { type: "image/png", size: 0 }, { type: "image/png", size: 11 * 1024 * 1024 }]) expect(logoFileProblem(f)).toBe(W5logo.logoFileProblem(f));
    for (const r of [{ error: null, offline: true }, { error: "x", offline: false }, { error: null, offline: false }]) expect(logoErrorSentence(r)).toBe(W5logo.logoErrorSentence(r));
  });
});

describe("parity P3-4 · the icon motion", () => {
  const mockupICA = new Function("return " + /const ICA=(\{[^}]*\});/.exec(APP_JS)![1]!)() as Record<string, string>;
  const fxSrc = /function fxH\([\s\S]*?\n(?=function axOf)/.exec(APP_JS)![0];
  const mockupFx = new Function("I", fxSrc + "; return fxH;")(I) as (g: string, ic: string) => string;
  const sprite = new Set(ICON_NAMES);
  it("ICA is the mockup's table, entry for entry", () => {
    expect(ICA).toEqual(mockupICA);
    expect(Object.keys(ICA).length).toBeGreaterThan(40);
  });
  it("every ICA key names an icon that is in the sprite", () => {
    expect(Object.keys(ICA).filter((k) => !sprite.has(k))).toEqual([]);
  });
  it("every motion has its CSS: a `.ax-<motion>` rule, or (split · type · dup) its effect classes", () => {
    const hasRule = (sel: string) => LEGO_CSS.includes(sel);
    const noRule = [...new Set(Object.values(ICA))].filter((g) => !hasRule(`.lego .ax-${g}>.i{`));
    expect(noRule.sort()).toEqual(["dup", "split", "type"]);
    for (const g of noRule) expect(mockupFx(g, "x")).not.toBe("");
    // every class an effect uses has a rule
    const classes = new Set<string>();
    for (const g of new Set(Object.values(ICA))) for (const m of mockupFx(g, "x").matchAll(/class="fx ?([^"]*)"/g)) m[1]!.split(" ").filter(Boolean).forEach((c) => classes.add(c));
    expect([...classes].filter((c) => !new RegExp(`\\.lego \\.${c}[ ,.{:>]`).test(LEGO_CSS) && !new RegExp(`\\.lego \\.[a-z0-9 .]*\\.${c}[ ,.{:>]`).test(LEGO_CSS))).toEqual([]);
  });
  it("the effect children are the mockup's fxH, byte for byte (markup of the same icon)", () => {
    for (const g of new Set(Object.values(ICA))) {
      const ic = Object.keys(ICA).find((k) => ICA[k] === g)!;
      expect(norm(renderToStaticMarkup(el(AxFx, { g, n: ic })))).toBe(mockupFx(g, ic));
    }
    expect(Object.keys(FX).filter((g) => !Object.values(ICA).includes(g) && !["dup"].includes(g))).toEqual([]);
  });
  it("axOf: the classes only while `on` and only when the icon has a motion", () => {
    expect(axOf("cursor-click", true)).toEqual({ c: " ax ax-click", g: "click" });
    expect(axOf("cursor-click", false)).toEqual({ c: "", g: null });
    expect(axOf("rocket", true)).toEqual({ c: "", g: null });
    expect(motionOf("toString")).toBeNull();
  });
  it("AxIcon: the plain icon when !on or no motion; the mockup's wrapper and effect children when on", () => {
    expect(norm(renderToStaticMarkup(el(AxIcon, { n: "calculator" })))).toBe(I("calculator"));
    expect(norm(renderToStaticMarkup(el(AxIcon, { n: "rocket", on: true })))).toBe(I("rocket"));
    const on = norm(renderToStaticMarkup(el(AxIcon, { n: "calculator", on: true })));
    expect(on).toMatch(/^<span class="ax ax-calc"[^>]*>/);
    expect(on).toContain(I("calculator") + mockupFx("calc", "calculator"));
  });
});

describe("parity P3-4 · mapShared", () => {
  const sys = (o: Partial<WorldSystemView> & { key: string }): WorldSystemView => ({ name: o.key, icon: "Plug", color: "#000", logoUrl: null, ...o });
  const desk = (o: Partial<WorldDeskView> & { key: string }) => ({ name: o.key, kind: "agent", tone: 1, preset: null, avatarUrl: null, logoUrl: null, fem: false, ...o }) as WorldDeskView;
  it("S, CHOPT, ICA, logos and pictures from the real snapshot", () => {
    const r = mapShared({
      systems: [sys({ key: "orders", name: "نظام الطلبات", icon: "ShoppingCart", logoUrl: "/api/world/files/a1.png" }), sys({ key: "custom1", name: "نظام تاني", icon: "SomethingNew" }), sys({ key: "noname", name: "  " })],
      actors: [desk({ key: "muse", avatarUrl: "/world/chars/muse.webp", logoUrl: "/api/world/files/b2.webp" }), desk({ key: "sara", avatarUrl: "data:image/png;base64,AAAA", logoUrl: "http://evil/x.png" })],
    });
    expect(r.S).toEqual({ orders: { n: "نظام الطلبات", ic: "shopping-cart", ob: {} }, custom1: { n: "نظام تاني", ic: "plugs-connected", ob: {} } });
    expect(r.CHOPT).toHaveLength(17);
    expect(r.CHOPT[0]).toBe("/world/chars/muse.webp");
    expect(r.ICA).toEqual(ICA);
    expect(r.logo).toEqual({ orders: "/api/world/files/a1.png", muse: "/api/world/files/b2.webp" });
    expect(r.cimg).toEqual({ muse: "/world/chars/muse.webp" });
  });
  it("nothing known gives empty maps, never a guess", () => {
    const r = mapShared({ systems: [], actors: [] });
    expect(r.S).toEqual({});
    expect(r.logo).toEqual({});
    expect(r.cimg).toEqual({});
  });
  it("every icon the map gives exists in the sprite", () => {
    for (const v of [...Object.values(PHOSPHOR_OF), systemIcon("whatever"), systemIcon(null)]) expect(ICON_NAMES).toContain(v);
    expect(systemIcon("rocket")).toBe("rocket");
  });
});
