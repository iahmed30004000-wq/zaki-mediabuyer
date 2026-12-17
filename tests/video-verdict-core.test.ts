/** The video verdict rules (core): the owner's default rules, the first holding rule decides, an unknown fact never holds, an empty number holds for nobody, the keep-min, and a safe reading of what is stored. */
import { describe, expect, it, vi } from "vitest";
import { startingVideoDoc } from "./support/starting-values";

import { videoDocSchema, FIELDS, judgeVideo, parseVideoDoc, ruleGaps, ruleSentence, settleVerdict, stopsAllowed, groupStateOf, VERDICT_TONE, GROUP_TONE, type VideoFacts, type VideoRule } from "@/core/video-verdict";

const facts = (o: Partial<VideoFacts> = {}): VideoFacts => ({ groupState: "success", sharePct: 40, days: 10, cpo: 5, orders: 10, spend: 50, wrongedTimes: 0, ...o });
const rules = startingVideoDoc().rules as VideoRule[];

describe("the owner's default rules", () => {
  it("a stopped group: a small share = wronged; spent and sold nothing = failed", () => {
    expect(judgeVideo(facts({ groupState: "failed", sharePct: 4, orders: 0, spend: 3 }), rules)).toMatchObject({ verdict: "wronged", stop: false });
    expect(judgeVideo(facts({ groupState: "failed", sharePct: 30, orders: 0, spend: 20 }), rules)).toMatchObject({ verdict: "failed", stop: true });
  });
  it("a running group: a small share only counts after the days of grace (7), then wronged and stopped", () => {
    expect(judgeVideo(facts({ sharePct: 5, days: 6 }), rules)).toBeNull();
    expect(judgeVideo(facts({ sharePct: 5, days: 7 }), rules)).toMatchObject({ verdict: "wronged", stop: true });
    expect(judgeVideo(facts({ sharePct: 10, days: 9 }), rules)).toBeNull(); // «less than» the share, never at it
  });
  it("«sells at the limit» holds for nobody until the owner types the limit; then it keeps the video", () => {
    expect(judgeVideo(facts(), rules)).toBeNull();
    const typed = rules.map((r) => (r.id === "success-group-sells-at-limit" ? { ...r, when: r.when.map((c) => (c.field === "cpo" ? { ...c, value: 6 } : c)) } : r));
    expect(judgeVideo(facts({ cpo: 5 }), typed)).toMatchObject({ verdict: "success", stop: false });
    expect(judgeVideo(facts({ cpo: 7 }), typed)).toBeNull();
  });
  it("the suggested rule (cost over the limit after 3 days = failed) is OFF (it starts with the owner's fail limit, and an empty number holds for nobody)", () => {
    const sug = rules.find((r) => r.id === "success-group-cost-over-limit")!;
    expect(sug.enabled).toBe(false);
    expect(ruleGaps(sug)).toEqual([]);
    expect(ruleGaps({ ...sug, when: sug.when.map((c) => (c.field === "cpo" ? { ...c, value: null } : c)) })).toEqual(["اكتب رقم «تكلفة طلبه الحقيقي»"]);
    const on = rules.map((r) => (r.id === sug.id ? { ...r, enabled: true, when: r.when.map((c) => (c.field === "cpo" ? { ...c, value: 8 } : c)) } : r));
    expect(judgeVideo(facts({ cpo: 12, days: 3 }), on)).toMatchObject({ verdict: "failed", stop: true });
    expect(judgeVideo(facts({ cpo: 12, days: 2 }), on)).toBeNull();
  });
});

describe("judging", () => {
  it("the first rule that holds decides, in the owner's order", () => {
    const a: VideoRule = { id: "a", name: "a", enabled: true, when: [{ field: "days", op: "gte", value: 1 }], result: "success", stop: false, mode: "show" };
    const b: VideoRule = { id: "b", name: "b", enabled: true, when: [{ field: "days", op: "gte", value: 1 }], result: "failed", stop: true, mode: "show" };
    expect(judgeVideo(facts(), [a, b])?.ruleId).toBe("a");
    expect(judgeVideo(facts(), [b, a])?.ruleId).toBe("b");
  });
  it("an unknown fact never holds (never zero), an off rule and a rule with no condition decide nothing", () => {
    const r: VideoRule = { id: "x", name: "x", enabled: true, when: [{ field: "cpo", op: "lt", value: 100 }], result: "success", stop: false, mode: "show" };
    expect(judgeVideo(facts({ cpo: null }), [r])).toBeNull();
    expect(judgeVideo(facts(), [{ ...r, enabled: false }])).toBeNull();
    expect(judgeVideo(facts(), [{ ...r, when: [] }])).toBeNull();
  });
  it("the three outcomes carry the owner's colours; a group has two", () => {
    expect([VERDICT_TONE.success, VERDICT_TONE.wronged, VERDICT_TONE.failed]).toEqual(["ok", "wronged", "bad"]);
    expect([GROUP_TONE.success, GROUP_TONE.failed]).toEqual(["ok", "bad"]);
    expect(groupStateOf("ACTIVE")).toBe("success");
    expect(groupStateOf("PAUSED")).toBe("failed");
    expect(groupStateOf("CAMPAIGN_PAUSED")).toBe("failed");
  });
  it("wronged again after the allowed times = failed for good (the bank's own rule)", () => {
    const w = { verdict: "wronged" as const, stop: false, ruleId: "x", ruleName: "x", mode: "show" as const };
    expect(settleVerdict(w, 0, 1).verdict).toBe("wronged");
    expect(settleVerdict(w, 1, 1)).toMatchObject({ verdict: "failed", stop: true });
    expect(settleVerdict({ ...w, verdict: "success" }, 5, 1).verdict).toBe("success");
  });
  it("every piece of the editor is a real field and the sentence says the rule in words", () => {
    expect(FIELDS.map((f) => f.key)).toEqual(["groupState", "sharePct", "days", "cpo", "orders", "spend", "wrongedTimes"]);
    expect(ruleSentence(rules[2]!)).toBe("لو حالة المجموعة ناجحة وحصة الفيديو من صرف المجموعة أقل من 10 % وأيام تشغيل الفيديو أكتر من أو يساوي 7 يوم ← مظلوم · وقّف إعلانو (عارض)");
  });
});

describe("the last videos of a running group are never stopped", () => {
  const w = (n: number) => Array.from({ length: n }, (_, i) => ({ adId: `a${i}`, stop: true, sharePct: i + 1 }));
  it("keeps at least keepMin live, the lowest share going first", () => {
    expect(stopsAllowed(5, w(5), 2).map((x) => x.adId)).toEqual(["a0", "a1", "a2"]);
    expect(stopsAllowed(2, w(2), 2)).toEqual([]);
    expect(stopsAllowed(3, w(3), 2).map((x) => x.adId)).toEqual(["a0"]);
    expect(stopsAllowed(1, w(1), 0)).toEqual([]); // never all of them, even with a keep-min of 0
    expect(stopsAllowed(3, w(3), 0).map((x) => x.adId)).toEqual(["a0", "a1"]);
  });
});

describe("what is stored", () => {
  it("nothing readable stored = NO rule (none is written in the code); the starting rules are the setting's own value, every one in «عارض» (nothing is carried out)", () => {
    expect(parseVideoDoc(null).rules).toEqual([]);
    expect(parseVideoDoc("x").rules).toEqual([]);
    expect(startingVideoDoc().rules).toHaveLength(5);
    expect(startingVideoDoc().rules.every((r) => r.mode === "show")).toBe(true);
  });
  it("a stored list is what the owner wrote (even empty); a bad rule drops only itself; bad numbers become «not typed»", () => {
    const doc = parseVideoDoc({
      rules: [
        { id: "ok", name: "n", enabled: true, when: [{ field: "sharePct", op: "lt", value: 12 }, { field: "days", op: "gte", value: -3 }], result: "failed", stop: true },
        // a rule with a condition nobody can read goes whole (never a broader rule)
        { id: "unreadable", name: "u", enabled: true, when: [{ field: "sharePct", op: "lt", value: 12 }, { field: "bogus", op: "lt", value: 1 }], result: "failed", stop: true },
        { id: "unreadable2", name: "u", enabled: true, when: [{ field: "groupState", op: "gt", value: "failed" }], result: "failed", stop: true },
        { id: "bad", when: [], result: "nonsense" },
        "junk",
      ],
      keepMin: 3,
    });
    expect(doc.rules).toHaveLength(1);
    expect(doc.rules[0]!.when).toEqual([{ field: "sharePct", op: "lt", value: 12 }, { field: "days", op: "gte", value: null }]);
    expect(doc).toMatchObject({ keepMin: 3 });
    expect(parseVideoDoc({ rules: [] }).rules).toEqual([]);
    expect(parseVideoDoc({ rules: [], keepMin: 99 }).keepMin).toBe(2);
    // a rule with no mode, or a word that is not a mode, is «عارض»; a real mode is kept
    const modes = parseVideoDoc({ rules: [1, 2, 3].map((n) => ({ id: `m${n}`, name: "m", enabled: true, when: [], result: "failed", stop: true, mode: [undefined, "banana", "confirm"][n - 1] })) });
    expect(modes.rules.map((r) => r.mode)).toEqual(["show", "show", "confirm"]);
  });
  it("duplicate ids are made unique and the list is capped", () => {
    const r = { id: "same", name: "a", enabled: true, when: [], result: "success" };
    const doc = parseVideoDoc({ rules: [r, r] });
    expect(new Set(doc.rules.map((x) => x.id)).size).toBe(2);
    expect(parseVideoDoc({ rules: Array.from({ length: 80 }, (_, i) => ({ ...r, id: `r${i}` })) }).rules).toHaveLength(30);
  });
});

describe("the settings door", () => {
  it("takes the default rules and null (back to the defaults); refuses a key it does not know, a wrong number, a duplicate id and a state that is «more than»", () => {
    expect(videoDocSchema.safeParse(startingVideoDoc()).success).toBe(true);
    expect(videoDocSchema.safeParse(null).success).toBe(true);
    const r = rules[0]!;
    const bad = (o: object) => videoDocSchema.safeParse({ rules: [r], keepMin: 2, ...o }).success;
    expect(bad({ rules: [{ ...r, mode: "banana" }] })).toBe(false);
    expect(bad({})).toBe(true);
    expect(bad({ extra: 1 })).toBe(false);
    expect(bad({ keepMin: -1 })).toBe(false);
    expect(bad({ run: true })).toBe(false); // the old global switch is gone: the mode is on each rule
    expect(bad({ rules: [r, r] })).toBe(false);
    expect(bad({ rules: [{ ...r, when: [{ field: "sharePct", op: "lt", value: 120 }] }] })).toBe(false);
    expect(bad({ rules: [{ ...r, when: [{ field: "groupState", op: "gt", value: "failed" }] }] })).toBe(false);
    expect(bad({ rules: [{ ...r, when: [{ field: "sharePct", op: "lt", value: null }] }] })).toBe(true);
    expect(bad({ rules: [{ ...r, surprise: 1 }] })).toBe(false);
  });
});
