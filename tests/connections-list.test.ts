/**
 * The simple «الربط» list (D191): the count line, the filters and the one that opens first, the two groups and their order (the missing ones first), every existing card placed, the extras folded,
 * the Meta version that is outside what is accepted said beside the field (never changed), and the list drawn from data. No key, no token, no customer data in any row here.
 */
import { createElement as el } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: () => undefined }) }));
vi.mock("@/components/setup/telegram-hook", () => ({ TelegramHook: () => null }));
vi.mock("@/components/settings/meta-write-switch", () => ({ MetaWriteSwitch: () => null }));
vi.mock("@/components/settings/capi-send-switch", () => ({ CapiSendSwitch: () => null }));

import { ConnectionsList } from "@/components/settings/connections-panel";
import { SystemRow } from "@/components/settings/connections-panel-system";
import { ACTION_WORD, ESSENTIAL, changedNames, OPTIONAL, applyFilter, countLinked, defaultFilter, groupSystems, lastChange, linkedLine, metaVersionNotice, rowAction, splitFields, systemState, type ListRow } from "@/core/connections-list";
import { ROWS, SYSTEM_WORDS } from "@/core/connections";
import { SUPPORTED_VERSIONS, effectiveVersion } from "@/core/meta-versions";
import type { ConnectionsView, FieldView, RowView } from "@/server/connections";

const row = (key: string, over: Partial<ListRow> = {}): ListRow => ({ key, kind: "external", linked: true, testable: true, status: null, ...over });
const ok = (key: string) => row(key, { status: { state: "ok" } });
const missing = (key: string) => row(key, { linked: false });
const wrong = (key: string) => row(key, { status: { state: "failed" } });

describe("the count line", () => {
  it("is counted from the rows: only a system whose keys are there and nothing failed is «مربوط»", () => {
    const rows = [ok("meta"), ok("oms"), row("workspace") /* saved, never tested */, wrong("telegram"), missing("drive"), row("replies", { status: { state: "partial" } }), { ...row("assistant"), kind: "info" as const }];
    expect(countLinked(rows)).toEqual({ linked: 3, total: 6 }); // the «info» row is no system
    expect(linkedLine(rows)).toBe("3 من 6 مربوطين");
    expect(linkedLine([])).toBe("0 من 0 مربوطين");
  });
  it("one word per system: غلط only when the last test or pull really failed; a missing permission is ناقص", () => {
    expect(systemState(missing("meta"))).toBe("missing");
    expect(systemState(wrong("meta"))).toBe("error");
    expect(systemState(row("meta", { status: { state: "partial" } }))).toBe("missing");
    expect(systemState(row("web", { testable: false }))).toBe("ok");
    expect(systemState(missing("meta"))).not.toBe("error"); // a missing key is orange, never red
  });
});

describe("the filter that opens first", () => {
  it("«ناقص» when anything is missing or wrong, «الكل» when everything is linked", () => {
    expect(defaultFilter([ok("meta"), missing("oms")])).toBe("missing");
    expect(defaultFilter([ok("meta"), wrong("oms")])).toBe("missing");
    expect(defaultFilter([ok("meta"), ok("oms")])).toBe("all");
    expect(defaultFilter([])).toBe("all");
  });
  it("filters by state, and a row that is open stays even when it no longer fits", () => {
    const rows = [ok("meta"), missing("oms"), wrong("workspace")];
    expect(applyFilter(rows, "all").map((r) => r.key)).toEqual(["meta", "oms", "workspace"]);
    expect(applyFilter(rows, "missing").map((r) => r.key)).toEqual(["oms", "workspace"]);
    expect(applyFilter(rows, "linked").map((r) => r.key)).toEqual(["meta"]);
    expect(applyFilter(rows, "missing", new Set(["meta"])).map((r) => r.key)).toEqual(["meta", "oms", "workspace"]);
  });
});

describe("the groups", () => {
  it("«أساسي» is the six in the owner's order and «اختياري» the rest; the missing ones first in each, the owner's order inside", () => {
    expect(ESSENTIAL).toEqual(["meta", "oms", "workspace", "telegram", "drive", "replies"]);
    expect(OPTIONAL).toEqual(["firebase", "n8n", "routine", "model_internal", "model_external", "web", "hermes", "mashhad"]);
    const rows = [ok("meta"), ok("oms"), missing("workspace"), ok("telegram"), wrong("drive"), missing("replies"), ok("firebase"), missing("n8n"), ok("routine"), missing("web"), ok("hermes")];
    const g = groupSystems(rows);
    expect(g.essential.map((r) => r.key)).toEqual(["drive", "workspace", "replies", "meta", "oms", "telegram"]); // wrong, then missing, then linked
    expect(g.optional.map((r) => r.key)).toEqual(["n8n", "web", "firebase", "routine", "hermes"]);
  });
  it("a system that is in neither list is not dropped: it goes to the end of «اختياري»", () => {
    const g = groupSystems([ok("meta"), ok("firebase"), ok("brand_new")]);
    expect(g.optional.map((r) => r.key)).toEqual(["firebase", "brand_new"]);
  });
  it("every system of the page has a place and its words: the six and the seven, with a name, a sentence and short steps", () => {
    const keys = ROWS.filter((r) => r.kind !== "info").map((r) => r.key);
    expect([...ESSENTIAL, ...OPTIONAL].sort()).toEqual([...keys].sort());
    expect(new Set([...ESSENTIAL, ...OPTIONAL]).size).toBe(keys.length);
    for (const k of keys) {
      const w = SYSTEM_WORDS[k]!;
      expect(w.name.length, k).toBeGreaterThan(1);
      expect(w.says.length, k).toBeGreaterThan(10);
      expect(w.steps.length, k).toBeGreaterThanOrEqual(2);
      expect(w.steps.length, k).toBeLessThanOrEqual(4);
      for (const s of w.steps) expect(s.length, `${k}: ${s}`).toBeLessThan(120);
    }
  });
});

describe("the extras are folded", () => {
  it("every name in an `extra` list is a real field of that system, and the order of the fields is kept (an address before its key)", () => {
    for (const r of ROWS.filter((x) => x.kind !== "info")) {
      const names = r.fields.map((f) => f.name);
      for (const n of SYSTEM_WORDS[r.key]!.extra) expect(names, `${r.key}: ${n}`).toContain(n);
      const { main, extra } = splitFields(r.key, r.fields);
      expect(main.length + extra.length).toBe(r.fields.length);
      expect(main.length, `${r.key} keeps at least one box`).toBeGreaterThan(0);
    }
    const oms = ROWS.find((r) => r.key === "oms")!;
    expect(splitFields("oms", oms.fields).main.map((f) => f.name)).toEqual(["OMS_BASE_URL", "OMS_TOKEN"]);
    expect(splitFields("oms", oms.fields).extra.map((f) => f.name)).toEqual(["OMS_EVENT_SECRET"]);
    const meta = ROWS.find((r) => r.key === "meta")!;
    expect(splitFields("meta", meta.fields).main.map((f) => f.name)).toEqual(["META_SYSTEM_USER_TOKEN"]);
  });
  it("the button: «اربط» when it is not linked, «اختبر» when it is, «عدّل» when there is nothing to test", () => {
    expect(ACTION_WORD[rowAction(missing("meta"))]).toBe("اربط");
    expect(ACTION_WORD[rowAction(ok("meta"))]).toBe("اختبر");
    expect(ACTION_WORD[rowAction(row("web", { testable: false }))]).toBe("عدّل");
  });
  it("«آخر تغيير» is the newest of the values saved from the site", () => {
    expect(lastChange([{}, { updatedAt: "2026-12-01T10:00:00Z", updatedBy: "أحمد" }, { updatedAt: "2026-12-03T10:00:00Z", updatedBy: null }])).toEqual({ at: "2026-12-03T10:00:00Z", by: null });
    expect(lastChange([{}, {}])).toBeNull();
  });
});

describe("the one save of a system", () => {
  const fields = [{ name: "OMS_BASE_URL", kind: "url", value: "https://crm.example.com" }, { name: "OMS_TOKEN", kind: "secret" }, { name: "STEP_HTTP_ALLOW", kind: "hosts", value: "a.example.com,b.example.com" }];
  it("writes only the boxes that changed, in the order of the row — an address before its key", () => {
    expect(changedNames(fields, { OMS_TOKEN: "new-key-value", OMS_BASE_URL: "https://crm.other.com" })).toEqual(["OMS_BASE_URL", "OMS_TOKEN"]);
  });
  it("an untouched or empty box is not a save, a box typed back to what it was is not a save, and a secret with anything in it is", () => {
    expect(changedNames(fields, {})).toEqual([]);
    expect(changedNames(fields, { OMS_TOKEN: "   ", OMS_BASE_URL: "" })).toEqual([]);
    expect(changedNames(fields, { OMS_BASE_URL: " https://crm.example.com " })).toEqual([]);
    expect(changedNames(fields, { OMS_TOKEN: "x" })).toEqual(["OMS_TOKEN"]);
  });
  it("a list typed one per line is the same list as the one stored with commas", () => {
    expect(changedNames(fields, { STEP_HTTP_ALLOW: "a.example.com\nb.example.com" })).toEqual([]);
    expect(changedNames(fields, { STEP_HTTP_ALLOW: "a.example.com\nc.example.com" })).toEqual(["STEP_HTTP_ALLOW"]);
  });
});

describe("the Meta version that is outside what is accepted (D159)", () => {
  it("a saved v24.0 is shown as it is with one short warning: expired on its date, and what to do; the server's one says to change it there", () => {
    const saved = metaVersionNotice("v24.0", "app")!;
    expect(saved).toContain("المضبوط (v24.0) انتهى عند ميتا بتاريخ 6/10/2026، والموقع بيستعمل v27.0 بداله");
    expect(saved).toContain("محفوظ بالموقع");
    expect(saved).toContain("امسحه");
    expect(saved).toContain("v27.0");
    const server = metaVersionNotice("v24.0", "env")!;
    expect(server).toContain("إعدادات الخادم");
    expect(server).not.toContain("امسحه");
  });
  it("nothing to say for an accepted version, an empty box, or a value that is nowhere", () => {
    expect(metaVersionNotice("v27.0", "app")).toBeNull();
    expect(metaVersionNotice("v25.0", "env")).toBeNull();
    expect(metaVersionNotice("", "none")).toBeNull();
    expect(metaVersionNotice(undefined, "none")).toBeNull();
    expect(metaVersionNotice("v24.0", "none")).toBeNull();
  });
  it("a version that was never expired but is not in the list says so in other words", () => {
    expect(metaVersionNotice("v99.0", "app")).toContain("المضبوط (v99.0) مش من المقبولين، والموقع بيستعمل v27.0 بداله");
  });
  it("«والموقع بيستعمل …» is said exactly when the call falls back: never for an accepted version, and the version named is the one the fallback really uses", () => {
    for (const v of SUPPORTED_VERSIONS) for (const src of ["app", "env"] as const) expect(metaVersionNotice(v, src)).toBeNull();
    for (const bad of ["v24.0", "abc", "27", "v99.0"]) {
      const said = metaVersionNotice(bad, "app")!;
      expect(said).toContain(`والموقع بيستعمل ${effectiveVersion(bad).version} بداله`);
      expect(effectiveVersion(bad).bad).toBe(bad); // the client falls back for this value too
    }
  });
});

// ── the page drawn from data ──

const field = (name: string, over: Partial<FieldView> = {}): FieldView => ({ name, label: name, kind: "text", source: "none", ...over });
const view = (rows: RowView[], masterKey = true): ConnectionsView => ({ masterKey, rows });
const rowView = (key: string, over: Partial<RowView> = {}): RowView => {
  const def = ROWS.find((r) => r.key === key)!;
  return { key, title: def.title, kind: def.kind, note: def.note, linked: false, status: null, testable: def.testable, fields: def.fields.map((f) => field(f.name, { label: f.label, kind: f.kind, hint: f.hint })), ...over };
};
const props = (v: ConnectionsView, over: Partial<Parameters<typeof ConnectionsList>[0]> = {}) => ({ view: v, filter: "all" as const, onFilter: () => undefined, open: new Set<string>(), onToggle: () => undefined, optionalOpen: false, onOptional: () => undefined, onChanged: async () => undefined, ...over });

describe("the list drawn from data", () => {
  const rows = [rowView("meta", { linked: true, status: { state: "ok", reason: null, at: null } }), rowView("oms"), rowView("workspace"), rowView("telegram"), rowView("drive"), rowView("replies"), rowView("firebase"), rowView("n8n"), rowView("routine", { linked: true }), rowView("model_internal"), rowView("model_external"), rowView("web", { linked: true }), rowView("hermes")];
  const out = render(el(ConnectionsList, props(view(rows))));
  it("one line with the count, three filters, «أساسي» with its six rows — one column, nothing beside anything", () => {
    expect(out).toContain("3 من 13 مربوطين");
    for (const w of ["الكل", "ناقص", "مربوط"]) expect(out).toContain(`>${w}<`);
    expect(out).toContain("أساسي");
    for (const n of ["ميتا", "الـOMS", "Workspace", "تيليجرام", "جوجل درايف", "نظام الردود"]) expect(out).toContain(n);
    expect(out).not.toMatch(/md:grid-cols|sm:grid-cols|grid-cols-2/);
    expect(out).not.toContain("<table");
  });
  it("each row says its state, one sentence, and one button; the missing ones come first", () => {
    expect(out).toContain("بيجيب الطلبات الحقيقية");
    expect(out.match(/>مربوط</g)?.length).toBe(2); // the filter, and meta (web and routine are in the folded group)
    expect(out.match(/>ناقص</g)?.length).toBeGreaterThanOrEqual(5);
    expect(out.indexOf("الـOMS")).toBeLessThan(out.indexOf("ميتا")); // oms is missing, meta is linked
    expect(out).toContain(">اربط<");
    expect(out).toContain(">اختبر<");
  });
  it("«اختياري» is folded (its rows are not drawn until it is opened) and says how many; opened it holds the seven", () => {
    expect(out).toContain("اختياري (7)");
    expect(out).not.toContain("إشعارات الجوال");
    const opened = render(el(ConnectionsList, props(view(rows), { optionalOpen: true })));
    for (const n of ["إشعارات الجوال", "n8n", "منفّذ Claude", "النموذج الداخلي", "نموذج خارجي", "مواقع الويب", "هيرمز"]) expect(opened).toContain(n);
    expect(opened.indexOf("إشعارات الجوال")).toBeLessThan(opened.indexOf("مواقع الويب")); // missing first: firebase (missing) before web (linked)
  });
  it("the filter «مربوط» shows only the linked ones, and a missing encryption key is said once at the top", () => {
    const linked = render(el(ConnectionsList, props(view(rows, false), { filter: "linked" })));
    expect(linked).toContain("ميتا");
    expect(linked).not.toContain("الـOMS");
    expect(linked).toContain("مفتاح التشفير ناقص");
  });
  it("«ناقص» hides what is linked, and says so when nothing is left", () => {
    const allOk = rows.map((r) => ({ ...r, linked: true, status: { state: "ok" as const, reason: null, at: null } }));
    expect(render(el(ConnectionsList, props(view(allOk), { filter: "missing" })))).toContain("ما في شي هون بهالفلتر");
  });
});

describe("one system opened", () => {
  const saved = (name: string): Partial<FieldView> => {
    if (name === "META_SYSTEM_USER_TOKEN") return { source: "app", last4: "1234", updatedAt: "2026-12-03T10:00:00Z", updatedBy: "المالك" };
    if (name === "META_API_VERSION") return { source: "app", value: "v24.0", updatedAt: "2026-11-01T10:00:00Z" };
    return {};
  };
  const meta = rowView("meta", {
    linked: true,
    status: { state: "ok", reason: null, at: null },
    fields: ROWS.find((r) => r.key === "meta")!.fields.map((f) => field(f.name, { label: f.label, kind: f.kind, hint: f.hint, ...saved(f.name) })),
  });
  const html = (r: RowView, open = true) => render(el(SystemRow, { row: r, masterKey: true, open, onToggle: () => undefined, onChanged: async () => undefined }));
  it("closed: the name, the state, the sentence and one button — no box", () => {
    const out = html(meta, false);
    expect(out).toContain("ميتا");
    expect(out).toContain("مربوط");
    expect(out).toContain("بيسحب الصرف والنتائج");
    expect(out).not.toContain("<input");
    expect(out.match(/<button/g)?.length).toBe(2); // the row (to open it) and the one button
  });
  it("open: only the token box shows; the three extras, the switches and the steps are folded; ONE «احفظ»; «آخر تغيير» as one small line", () => {
    const out = html(meta);
    expect(out.match(/<input/g)?.length).toBe(1);
    expect(out).toContain('type="password"');
    expect(out.match(/>احفظ</g)?.length).toBe(1);
    expect(out).toContain("خيارات إضافية");
    expect(out).toContain("كيف بجيبه؟");
    expect(out).not.toContain("META_API_VERSION");
    expect(out).not.toContain("<ol"); // the steps are folded
    expect(out).toContain("آخر تغيير");
    expect(out).toContain("بواسطة المالك");
    expect(out).toContain("••••1234");
  });
  it("the saved v24.0 is not hidden: the row says it is outside what is accepted, in orange, and nothing was changed", () => {
    const out = html(meta, false);
    expect(out).toContain("المضبوط (v24.0) انتهى عند ميتا بتاريخ 6/10/2026، والموقع بيستعمل v27.0 بداله");
    expect(out).toContain("text-warn");
    expect(out).toContain("مربوط"); // the state is not made worse by it
    expect(html({ ...meta, fields: meta.fields.map((f) => (f.name === "META_API_VERSION" ? { ...f, value: "v27.0" } : f)) }, false)).not.toContain("والموقع بيستعمل");
  });
  it("a missing system says «اربط» and shows its boxes", () => {
    const oms = html(rowView("oms"), false);
    expect(oms).toContain(">اربط<");
    expect(oms).toContain("ناقص");
    const open = html(rowView("oms"));
    expect(open.match(/<input/g)?.length).toBe(2); // the address and the key; the event secret is an extra
    expect(open.match(/>احفظ</g)?.length).toBe(1);
  });
  it("a failed test is red and says why; a missing permission is orange", () => {
    const bad = html(rowView("oms", { linked: true, status: { state: "failed", reason: "الـOMS رفض المفتاح", at: null } }), false);
    expect(bad).toContain("غلط");
    expect(bad).toContain("text-danger");
    expect(bad).toContain("الـOMS رفض المفتاح");
    const part = html(rowView("oms", { linked: true, status: { state: "partial", reason: "ناقص صلاحية", at: null } }), false);
    expect(part).toContain("ناقص");
    expect(part).not.toContain("text-danger");
  });
});
