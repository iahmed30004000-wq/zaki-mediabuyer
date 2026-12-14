/**
 * «النتائج» part 2 (D279): «اضغط هنا» (https only, never this site, no sign-in inside, host as label) and the decision buttons a card offers a reader (disabled with a reason, none once decided), and one press through `call.ts`.
 * Every name and address is invented.
 */
import { describe, expect, it, vi } from "vitest";
import { offerButtons, sourceLink, type ButtonData } from "@/core/result-actions";
import { ownPath, pressCard } from "@/lib/card-press";

const OWN = ["app.example.com"];

describe("«اضغط هنا»", () => {
  it("is the first https link of somewhere else, labelled by its host without www", () => {
    expect(sourceLink(["https://www.shop.example.org/p/1"], OWN)).toEqual({ href: "https://www.shop.example.org/p/1", host: "shop.example.org" });
    expect(sourceLink(["https://app.example.com/x", "https://other.example.net/a"], OWN)?.host).toBe("other.example.net");
  });
  it("is nothing for http, other schemes, this site (with www or a port), an address with a sign-in inside, or a broken one", () => {
    for (const bad of ["http://shop.example.org/", "javascript:alert(1)", "data:text/html,x", "ftp://shop.example.org/", "https://www.app.example.com/p", "https://app.example.com./p", "https://APP.Example.com/p", "https://user:pw@shop.example.org/", "https://u@shop.example.org/", "not a url", ""]) expect(sourceLink([bad], OWN), bad).toBeNull();
    expect(sourceLink(["https://app.example.com:8443/p"], ["app.example.com:3140"])).toBeNull();
    expect(sourceLink(undefined, OWN)).toBeNull();
    expect(sourceLink([], OWN)).toBeNull();
  });
});

const B = (key: string, effect: string, over: Partial<ButtonData> = {}): ButtonData => ({ key, typeKey: "supplier", words: `زر ${key}`, effect, hidden: false, sortOrder: 0, ...over });
const rows = [B("a", "answer_task"), B("b", "open_job"), B("c", "close_card"), B("d", "close_card", { typeKey: "other" }), B("e", "close_card", { hidden: true }), B("f", "fly_away"), B("g", "close_card")];
const card = (over: Partial<{ typeKey: string; filterState: string; buttons: string[] }> = {}) => ({ typeKey: "supplier", filterState: "waiting", buttons: ["a", "b", "c"], ...over });

describe("a link that carries a figure", () => {
  it("is offered to who may read the money, and kept from who may not", () => {
    const link = "https://shop.example.org/p?cost=12.5&spend=300";
    expect(sourceLink([link], OWN)?.host).toBe("shop.example.org");
    expect(sourceLink([link], OWN, false)).toBeNull();
    expect(sourceLink([link, "https://shop.example.org/p/1"], OWN, false)?.href).toBe("https://shop.example.org/p/1");
  });
});

describe("the buttons of a card", () => {
  it("are the card's own keys in its own order, with the owner's words and the effect, at most three", () => {
    const out = offerButtons(card({ buttons: ["c", "a", "g", "b"] }), rows, "OWNER", "doer1");
    expect(out.map((b) => b.key)).toEqual(["c", "a", "g"]);
    expect(out[1]).toEqual({ key: "a", words: "زر a", effect: "answer_task", why: null });
  });
  it("leave out a key of another type, a hidden button, an unknown effect and a key that is no button", () => {
    expect(offerButtons(card({ buttons: ["d", "e", "f", "zz", "c"] }), rows, "OWNER", null).map((b) => b.key)).toEqual(["c"]);
  });
  it("are offered in exactly the states the press accepts (waiting, problem, other), never decided or while one runs", () => {
    for (const s of ["waiting", "problem", "other"]) expect(offerButtons(card({ filterState: s }), rows, "OWNER", "d"), s).toHaveLength(3);
    for (const s of ["decided", "deciding"]) expect(offerButtons(card({ filterState: s }), rows, "OWNER", "d"), s).toEqual([]);
  });
  it("are none once the card is decided or a press is running, or when it has no type", () => {
    for (const s of ["decided", "deciding"]) expect(offerButtons(card({ filterState: s }), rows, "OWNER", "d")).toEqual([]);
    expect(offerButtons(card({ typeKey: "" }), rows, "OWNER", "d")).toEqual([]);
    expect(offerButtons(card({ filterState: "problem" }), rows, "OWNER", "d")).toHaveLength(3);
  });
  it("are none for a role that may not decide anywhere, and shown disabled WITH the reason for the card's own case: a job of a task with no doer", () => {
    expect(offerButtons(card(), rows, "VIEWER", "d")).toEqual([]);
    const noDoer = offerButtons(card(), rows, "OWNER", null);
    expect(noDoer.find((b) => b.key === "b")?.why).toBe("المهمة بلا منفّذ معروف");
    expect(noDoer.find((b) => b.key === "a")?.why).toBeNull();
  });
});

describe("a press", () => {
  const reply = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })) as unknown as typeof fetch;
  it("goes to the one door with the card and the button, and gives back what was done", async () => {
    const f = reply(200, { ok: true, did: "فتحنا مهمة", href: "/tasks/x" });
    expect(await pressCard("c1", "a", f)).toEqual({ ok: true, did: "فتحنا مهمة", href: "/tasks/x" });
    const [url, init] = (f as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0]!;
    expect(url).toBe("/api/results/press");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ cardId: "c1", button: "a" });
  });
  it("follows only a plain page of this site (a browser reads a backslash or a tab after the slash as another address)", () => {
    for (const bad of ["//evil.example.net/", "/\\evil.example.net", "/\t/evil.example.net", "/ /x", "https://evil.example.net/", "javascript:1", "", null, 5]) expect(ownPath(bad), String(bad)).toBeNull();
    expect(ownPath("/tasks/abc-1")).toBe("/tasks/abc-1");
  });
  it("keeps the sentence of a refusal (a second press is told «اتقرر»), and follows no address that is not a page of this site", async () => {
    expect(await pressCard("c1", "a", reply(400, { error: "اتقرر على هالبطاقة قبل" }))).toEqual({ ok: false, error: "اتقرر على هالبطاقة قبل", offline: false });
    for (const href of ["https://evil.example.net/", "//evil.example.net/", "javascript:1", null]) expect(await pressCard("c1", "a", reply(200, { ok: true, did: "تمّ", href }))).toEqual({ ok: true, did: "تمّ", href: null });
  });
});
