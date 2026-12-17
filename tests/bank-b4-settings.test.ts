/** B4 · the bank's settings: the door takes only what the readers understand, and the screen's model goes to the saved document and back without changing a number. */
import { STARTING_BANK_FLOW } from "@/core/starting-values";
import { beforeEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({ saved: [] as [string, unknown][] }));
vi.mock("@/server/auth", async (orig) => ({ ...(await orig<typeof import("@/server/auth")>()), requireCapability: async () => ({ id: "owner", role: "OWNER", demo: false }) }));
vi.mock("@/server/settings", () => ({ setSetting: async (key: string, value: unknown) => (s.saved.push([key, value]), 2), getSetting: async () => [] }));

import { POST } from "@/app/api/settings/[key]/route";
import { DEFAULT_FLOW, parseFlow } from "@/core/bank-flow";
import { docOfForm, flowDocSchema, formOfFlow, intakeDocSchema, type FlowForm } from "@/core/bank-flow-form";
import { DEFAULT_INTAKE, parseIntakeConfig } from "@/core/bank-intake";

const send = async (key: string, value: unknown) => {
  const r = await POST(new Request("http://x/api/settings/x", { method: "POST", body: JSON.stringify({ value }) }), { params: Promise.resolve({ key }) });
  return { status: r.status, body: (await r.json()) as { ok?: boolean; error?: string } };
};
beforeEach(() => {
  s.saved = [];
});

const GOOD = {
  slots: { SY: { KAMAAEYE: 200, ABC: 100 }, JO: { KAMAAEYE: 100 } },
  firstWaveShare: 0.5,
  wrongedSlots: 20,
  maxWrongedTimes: 1,
  countries: { SY: { firstWaveShare: 0.4 } },
  seasons: [{ name: "رمضان", from: "03-01", to: "04-05", firstWaveShare: 0.7, slots: { SY: { KAMAAEYE: 300 } }, countries: { JO: { wrongedSlots: 5 } } }],
};

describe("the door", () => {
  it("both keys are writable now, by the owner, and what is saved is exactly what was sent", async () => {
    expect((await send("bank.flow", GOOD)).body).toEqual({ ok: true, version: 2 });
    expect((await send("bank.intake", { tags: { muse: "MZ" }, maxPackBytes: 10_000_000 })).body).toEqual({ ok: true, version: 2 });
    expect(s.saved).toEqual([["bank.flow", GOOD], ["bank.intake", { tags: { muse: "MZ" }, maxPackBytes: 10_000_000 }]]);
    expect((await send("bank.flow", null)).body.ok).toBe(true);
  });
  it("what the reader would drop is refused with a reason, and nothing is saved", async () => {
    const bad: unknown[] = [
      { slots: { SYR: { A: 1 } } },
      { slots: { SY: { A: -1 } } },
      { slots: { SY: { A: 1.5 } } },
      { slots: { SY: { "../x": 1 } } },
      { slots: { sy: { A: 1 }, SY: { B: 1 } } },
      { firstWaveShare: 2 },
      { firstWaveShare: "0.5" },
      { maxWrongedTimes: 99 },
      { colour: "red" },
      { seasons: [{ name: "x", from: "13-01", to: "02-01" }] },
      { seasons: [{ name: "x", from: "02-30", to: "03-01" }] },
      { seasons: [{ name: " ", from: "01-01", to: "02-01" }] },
      { seasons: [{ name: "x", from: "01-01", to: "02-01", extra: 1 }] },
      { seasons: Array.from({ length: 25 }, (_, i) => ({ name: `s${i}`, from: "01-01", to: "02-01" })) },
      { countries: { SYR: {} } },
      [],
      "x",
    ];
    for (const v of bad) {
      const r = await send("bank.flow", v);
      expect(r.status, JSON.stringify(v)).toBe(400);
      expect(r.body.error).toBeTruthy();
    }
    for (const v of [{ tags: { muse: "A B" } }, { tags: { muse: "MZ", shabab: "mz" } }, { textExtensions: ["txt"] }, { maxEntries: 0 }, { maxPackBytes: 5 }, { other: 1 }]) expect((await send("bank.intake", v)).status, JSON.stringify(v)).toBe(400);
    expect(s.saved).toEqual([]);
  });
  it("what the door takes is read whole by the readers (nothing dropped quietly)", () => {
    expect(flowDocSchema.safeParse(GOOD).success).toBe(true);
    const p = parseFlow(GOOD);
    expect(p.base.slots).toEqual(GOOD.slots);
    expect(p.countries.SY!.firstWaveShare).toBe(0.4);
    expect(p.seasons[0]).toMatchObject({ name: "رمضان", from: "03-01", to: "04-05", firstWaveShare: 0.7, slots: { SY: { KAMAAEYE: 300 } }, countries: { JO: { wrongedSlots: 5 } } });
    expect(parseIntakeConfig({ tags: { muse: "MZ" } }).tags.muse).toBe("MZ");
    expect(intakeDocSchema.safeParse({ tags: { muse: "MZ" } }).success).toBe(true);
  });
});

describe("the screen's model", () => {
  it("the saved numbers go to fields and back unchanged (the same document)", () => {
    const flow = parseFlow(GOOD);
    const out = docOfForm(formOfFlow(flow));
    expect(out.ok).toBe(true);
    if (out.ok) expect(parseFlow(out.doc)).toEqual(flow);
  });
  it("the owner's starting numbers show as fields: half goes up first, one wronged chance, no slots, room for wronged not typed", () => {
    const f = formOfFlow(parseFlow(STARTING_BANK_FLOW));
    expect(f.base).toEqual({ share: "50", wronged: "", times: "1", sales: "200", slots: [] });
    const out = docOfForm(f);
    expect(out.ok).toBe(true);
    if (out.ok) expect(parseFlow(out.doc).base).toEqual(parseFlow(STARTING_BANK_FLOW).base);
  });
  it("on a layer an empty field is «unchanged» (left out); on the base it is «not typed» (null)", () => {
    const f: FlowForm = { base: { share: "", wronged: "", times: "1", slots: [] }, countries: [{ country: "sy", share: "", wronged: "7", times: "" }], seasons: [] };
    const out = docOfForm(f);
    expect(out).toEqual({ ok: true, doc: { slots: {}, firstWaveShare: null, wrongedSlots: null, maxWrongedTimes: 1, successMinSales: null, countries: { SY: { wrongedSlots: 7 } } } });
  });
  it("a percent becomes a share without float noise, and codes are upper-cased", () => {
    const f = formOfFlow(parseFlow(null));
    f.base.share = "29";
    f.base.slots = [{ country: "sy", product: "kamaaeye", n: "200" }, { country: "", product: "", n: "" }];
    const out = docOfForm(f);
    expect(out.ok && out.doc.firstWaveShare).toBe(0.29);
    expect(out.ok && out.doc.slots).toEqual({ SY: { KAMAAEYE: 200 } });
  });
  it("what does not hold says why in words and builds nothing", () => {
    const base = () => formOfFlow(parseFlow(null));
    const cases: [(f: FlowForm) => void, RegExp][] = [
      [(f) => (f.base.share = "150"), /الدفعة الأولى/],
      [(f) => (f.base.share = "abc"), /الدفعة الأولى/],
      [(f) => (f.base.wronged = "-1"), /المظلوم/],
      [(f) => (f.base.times = ""), /كم مرة/],
      [(f) => (f.base.slots = [{ country: "SYR", product: "A", n: "1" }]), /البلد/],
      [(f) => (f.base.slots = [{ country: "SY", product: "A", n: "1" }, { country: "sy", product: "a", n: "2" }]), /مكرر/],
      [(f) => (f.base.slots = [{ country: "SY", product: "A", n: "1.5" }]), /عدد صحيح/],
      [(f) => (f.countries = [{ country: "SY", share: "", wronged: "", times: "" }, { country: "sy", share: "10", wronged: "", times: "" }]), /مكرر/],
      [(f) => (f.seasons = [{ name: "", from: "01-01", to: "02-01", share: "", wronged: "", times: "", slots: [], countries: [] }]), /اسم/],
      [(f) => (f.seasons = [{ name: "x", from: "02-30", to: "02-01", share: "", wronged: "", times: "", slots: [], countries: [] }]), /شهر-يوم/],
    ];
    for (const [mut, re] of cases) {
      const f = base();
      mut(f);
      const out = docOfForm(f);
      expect(out.ok).toBe(false);
      if (!out.ok) expect(out.reason).toMatch(re);
    }
  });
  it("Arabic-Indic digits typed by the owner are read", () => {
    const f = formOfFlow(parseFlow(null));
    f.base.wronged = "٢٠";
    const out = docOfForm(f);
    expect(out.ok && out.doc.wrongedSlots).toBe(20);
  });
  it("the starting intake is still what the reader gives for «nothing saved»", () => {
    expect(parseIntakeConfig(null)).toEqual({ ...DEFAULT_INTAKE, tags: { ...DEFAULT_INTAKE.tags }, textExtensions: [...DEFAULT_INTAKE.textExtensions], videoExtensions: [...DEFAULT_INTAKE.videoExtensions] });
  });
});

describe("the review's fixes", () => {
  it("the intake door refuses what the reader would silently change", async () => {
    const bad: unknown[] = [
      { tags: { muse: "SHABAB" } },
      { textExtensions: [".txt", ".png"] },
      { textExtensions: [".docx"] },
      { textExtensions: [".mp4"] },
      { videoExtensions: [".png"] },
      { videoExtensions: [".zip"] },
      { videoExtensions: [".txt"] },
      { textExtensions: [".mov"], videoExtensions: [".mov"] },
      { maxTextBytes: 2_000_000, maxTotalTextBytes: 1_000_000 },
      { maxTextBytes: 3_000_000 },
    ];
    for (const v of bad) expect((await send("bank.intake", v)).status, JSON.stringify(v)).toBe(400);
    expect((await send("bank.intake", { textExtensions: [".csv", ".txt"], videoExtensions: [".mp4", ".m4v"] })).body.ok).toBe(true);
    expect(parseIntakeConfig({ videoExtensions: [".png"] }).videoExtensions).toEqual(DEFAULT_INTAKE.videoExtensions);
  });
  it("one cap on all the slot rows of the document, seasons included", () => {
    const wide = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`P${i}`, 1]));
    const season = (slots: unknown) => ({ name: "a", from: "01-01", to: "02-01", slots });
    expect(flowDocSchema.safeParse({ slots: { SY: wide(500), JO: wide(500) }, seasons: [season({ SY: wide(500), JO: wide(500) })] }).success).toBe(true);
    expect(flowDocSchema.safeParse({ slots: { SY: wide(500), JO: wide(500) }, seasons: [season({ SY: wide(500), JO: wide(500) }), season({ LB: wide(1) })] }).success).toBe(false);
  });
  it("a row with a product and no number is refused, not saved as zero", () => {
    const f = formOfFlow(parseFlow(null));
    f.base.slots = [{ country: "SY", product: "ABC", n: "" }];
    const out = docOfForm(f);
    expect(out.ok).toBe(false);
  });
  it("a «not typed here» on a country or a season survives the screen (shown as a dash)", () => {
    const flow = parseFlow({ countries: { SY: { wrongedSlots: null, firstWaveShare: null } }, seasons: [{ name: "x", from: "01-01", to: "02-01", countries: { JO: { wrongedSlots: null } } }] });
    const f = formOfFlow(flow);
    expect(f.countries[0]).toMatchObject({ share: "—", wronged: "—" });
    const out = docOfForm(f);
    expect(out.ok).toBe(true);
    if (out.ok) expect(parseFlow(out.doc)).toEqual(flow);
  });
  it("a share keeps its precision, and «٢٥٫٥» and «30%» are read", () => {
    const flow = parseFlow({ firstWaveShare: 0.123456 });
    const out = docOfForm(formOfFlow(flow));
    expect(out.ok && parseFlow(out.doc).base.firstWaveShare).toBe(0.123456);
    const f = formOfFlow(parseFlow(null));
    f.base.share = "٢٥٫٥";
    expect(docOfForm(f)).toMatchObject({ ok: true, doc: { firstWaveShare: 0.255 } });
    f.base.share = "30%";
    expect(docOfForm(f)).toMatchObject({ ok: true, doc: { firstWaveShare: 0.3 } });
  });
  it("a stranger learns nothing: the answer for an unknown key and a known one is the same until the owner is checked", async () => {
    expect((await send("not.a.key", 1)).status).toBe(404);
    expect((await send("constructor", 1)).status).toBe(404);
  });
  it("a whole-number field takes digits only: «1,000» and «5%» are refused, not read as 1 and 5", () => {
    for (const bad of ["1,000", "5%", "1.5", "1e3", "-1", "٢٠٫٥"]) {
      const f = formOfFlow(parseFlow(null));
      f.base.wronged = bad;
      expect(docOfForm(f).ok, bad).toBe(false);
    }
    const f = formOfFlow(parseFlow(null));
    f.base.share = "12.5%";
    expect(docOfForm(f)).toMatchObject({ ok: true, doc: { firstWaveShare: 0.125 } });
  });
  it("the folder and the country of the intake: typed, cleared with an empty text, refused when wrong", async () => {
    expect((await send("bank.intake", { folderId: "1AbCdEfGhIjKlMnOp", country: "sy", maxPerRun: 10 })).body.ok).toBe(true);
    expect((await send("bank.intake", { folderId: "", country: "" })).body.ok).toBe(true);
    for (const v of [{ folderId: "short" }, { folderId: "has space in it 123" }, { country: "SYR" }, { maxPerRun: 0 }, { maxPerRun: 101 }]) expect((await send("bank.intake", v)).status, JSON.stringify(v)).toBe(400);
    expect(parseIntakeConfig({ folderId: "1AbCdEfGhIjKlMnOp", country: "sy" })).toMatchObject({ folderId: "1AbCdEfGhIjKlMnOp", country: "SY", maxPerRun: 20 });
  });
});

