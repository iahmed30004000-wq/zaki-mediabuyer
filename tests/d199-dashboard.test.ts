/**
 * D199 — «لوحة التحكم» on a phone: the folds (which are open, what the bar's address does), the alerts (a shut account that spent nothing, a message campaign that «has no order»), and the width of the page.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AlertStrip } from "@/components/home/alert-strip";
import { isQuietAccountAlert } from "@/core/account-safety";
import { FOLDS, foldHref, openFolds } from "@/core/dash-folds";
import { isMessageCampaign, messageOrdersNotice } from "@/core/today";

const root = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

describe("which folds are open", () => {
  it("none at first: the first screen is short", () => {
    expect(openFolds({}).size).toBe(0);
  });
  it("`?open=` names them; an unknown name is ignored", () => {
    expect([...openFolds({ open: "goals,numbers,nope" })].sort()).toEqual(["goals", "numbers"]);
  });
  it("the older addresses still open what they opened: ?tab=ads · ?tab=numbers · a period · a chip of the table", () => {
    expect([...openFolds({ tab: "ads" })]).toEqual(["ads"]);
    expect([...openFolds({ tab: "numbers" })]).toEqual(["numbers"]);
    expect([...openFolds({ p: "30d" })]).toEqual(["numbers"]);
    expect([...openFolds({ from: "2026-11-01", to: "2026-11-07" })]).toEqual(["numbers"]);
    expect([...openFolds({ ts: "problems" })]).toEqual(["runs"]);
    // `tab` is not a chip of the table
    expect(openFolds({ tab: "ads" }).has("runs")).toBe(false);
  });
  it("a role is only given the folds it may have", () => {
    expect([...openFolds({ open: "numbers,ads,runs" }, ["runs"])]).toEqual(["runs"]);
  });
});

describe("the address of a fold's bar", () => {
  it("opens a shut one, keeps what else is open, and keeps the market and the period", () => {
    const href = foldHref({ open: "goals", market: "SY" }, "runs");
    expect(href).toContain("market=SY");
    expect(href).toMatch(/open=goals(%2C|,)runs/);
    expect(href.endsWith("#runs")).toBe(true);
  });
  it("closes an open one; with nothing else open there is no `open` at all", () => {
    expect(foldHref({ open: "goals" }, "goals")).toBe("/dashboard#goals");
  });
  it("closing a fold that an older address opened clears that address's key (else it would stay open)", () => {
    expect(foldHref({ tab: "ads" }, "ads")).toBe("/dashboard#ads");
    expect(foldHref({ p: "30d", market: "SY" }, "numbers")).toBe("/dashboard?market=SY#numbers");
    expect(foldHref({ ts: "problems", tr: "week" }, "runs")).toBe("/dashboard#runs");
  });
  it("every fold's address round-trips: opening it makes openFolds say so, closing it makes it say not", () => {
    for (const id of FOLDS) {
      const open = new URL(foldHref({}, id), "http://x");
      const search = Object.fromEntries(open.searchParams);
      expect(openFolds(search).has(id)).toBe(true);
      const shut = new URL(foldHref(search, id), "http://x");
      expect(openFolds(Object.fromEntries(shut.searchParams)).has(id)).toBe(false);
    }
  });
});

describe("alerts", () => {
  const quiet = [{ name: "كيوان 2" }, { name: "richy 5" }];
  it("an `account_restricted` alert for a shut account that spent nothing is not an alert (it is the grey line)", () => {
    expect(isQuietAccountAlert({ kind: "account_restricted", text: "كيوان 2: حالة الحساب عند ميتا: معطّل" }, quiet)).toBe(true);
    expect(isQuietAccountAlert({ kind: "account_restricted", text: "richy 5: دفعة متأخرة" }, quiet)).toBe(true);
  });
  it("an account that spent, another kind of alert, or a name that only starts the same are all kept", () => {
    expect(isQuietAccountAlert({ kind: "account_restricted", text: "كيوان 3: معطّل" }, quiet)).toBe(false);
    expect(isQuietAccountAlert({ kind: "rejections", text: "كيوان 2: 3 إعلانات انرفضت" }, quiet)).toBe(false);
    expect(isQuietAccountAlert({ kind: "account_restricted", text: "كيوان 22: معطّل" }, quiet)).toBe(false);
    expect(isQuietAccountAlert({ text: "كيوان 2: معطّل" }, quiet)).toBe(false);
  });
  it("a message campaign is told by its stored objective or by the _MSG_ in its name — never by a word inside another", () => {
    expect(isMessageCampaign({ name: "VitaPharma_KamaaEye_SY_MSG_SALES_CBO_011226_C01" })).toBe(true);
    expect(isMessageCampaign({ name: "x", parsedObjective: "MSG" })).toBe(true);
    expect(isMessageCampaign({ name: "VitaPharma_KamaaEye_SY_WEB_SALES_CBO_011226_C02" })).toBe(false);
    expect(isMessageCampaign({ name: "SY_TRF01_WEB_CRT_261026_C01_MSGX" })).toBe(false);
    expect(isMessageCampaign(undefined)).toBe(false);
  });
  it("the sentence that stands in for «spent and no order» for messages is informational (it asks nothing) and says the replies system is not linked yet", () => {
    expect(messageOrdersNotice(0)).toBeNull();
    const n = messageOrdersNotice(2)!;
    expect(n.tone).toBe("info");
    expect(n.text).toContain("طلبات الرسائل من نظام الردود — مش مربوط لسا");
    expect(n.text).toContain("2 حملات رسائل");
    expect(n.text).not.toContain("ما إلها ولا طلب");
  });
});

describe("the width of the page", () => {
  it("a name with no space in it can wrap: the alert's text box may shrink and breaks anywhere", () => {
    const long = "حملة «VitaPharma_KamaaEye_SY_MSG_SALES_CBO_011226_C01» صرفت 153.99$";
    const html = render(h(AlertStrip, { alerts: [{ key: "a", tone: "warn", text: long, href: "/ads" }] }));
    expect(html).toContain("min-w-0");
    expect(html).toContain("[overflow-wrap:anywhere]");
  });
  it("the base stylesheet makes every text box of a page and a sheet break anywhere (and so shrink), with zero specificity", () => {
    const css = read("src/app/globals.css");
    expect(css).toMatch(/:where\(main, \[role="dialog"\]\) :where\(span[^)]*\) \{\s*overflow-wrap: anywhere;/);
  });
  it("the phone check measures every page's width at 360 and 414 as it is and with a long campaign name in its text", () => {
    const src = read("scripts/mobile-check.mjs");
    expect(src).toContain("scrollWidth");
    expect(src).toContain("WIDTH_PAGES");
    expect(src).toContain("LONG_NAME");
    expect(src).toContain("[360, 414]");
    for (const page of ["/dashboard", "/office", "/tasks", "/rules", "/inbox", "/settings", "/numbers", "/ads"]) expect(src).toContain(`"${page}"`);
  });
});
