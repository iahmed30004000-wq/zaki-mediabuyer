/**
 * v7 · step 6 (D257) — the team's evening message, sent directly at 22:30 (owner decision 7): per-girl numbers and a note each, codes only, «مكرر ×N» for a repeated mistake, the supervisor outside the girls' message with a
 * note of their own; a text that names a customer detail, an amount or an ad action is NOT sent directly; no reading (the replies system's door does not exist yet) sends nothing and says why.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

const noted: string[] = [];
vi.mock("@/server/db", () => ({ db: {} }));
const notices: { key?: string; body?: string }[] = [];
vi.mock("@/server/notify", () => ({ createNotification: async (n: { key?: string; body?: string }) => (notices.push(n), { id: "n", created: true }) }));
vi.mock("@/server/topics", () => ({ sendToTopic: async () => ({ ok: false, error: "x", missing: true, retryable: false }), noteMissingTopic: async (t: string) => void noted.push(t) }));

import { JOB_RETRIES } from "@/core/job-slot";
import { MAX_MESSAGE, directSendRefusal, girlsMessage, mistakeText, staffBlock, supervisorMessage, type TeamEveningReading } from "@/core/team-evening";
import { TOPIC } from "@/core/telegram-topics";
import { readTeamEvening, sendGirlsEvening, sendSupervisorEvening, type TeamSender } from "@/jobs/team-evening";

const reading: TeamEveningReading = {
  staff: [
    { code: "موظفة 2", facts: [{ label: "ردود", value: 40 }, { label: "مؤكد", value: null }], note: "الرد الأول أسرع من أمس", mistakes: [{ what: "نسيان سؤال المحافظة", times: 3 }, { what: "ردّ متأخر", times: 1 }] },
    { code: "موظفة 5", facts: [{ label: "ردود", value: 0 }], note: null, mistakes: [] },
  ],
  supervisorNote: "ركّزي على أول ردّ بعد التسعة",
};
const NOW = new Date(Date.UTC(2026, 10, 21, 19, 30)); // 22:30 in Amman

describe("pure: the text", () => {
  it("a repeated mistake is marked «مكرر» with its count; once is just the mistake", () => {
    expect(mistakeText({ what: "غلط", times: 3 })).toBe("مكرر ×3: غلط");
    expect(mistakeText({ what: "غلط", times: 2 })).toBe("مكرر ×2: غلط");
    expect(mistakeText({ what: "غلط", times: 1 })).toBe("غلط");
  });
  it("a girl's block: code, her numbers («—» for an unknown, a real zero stays 0), her note, her mistakes", () => {
    expect(staffBlock(reading.staff[0]!)).toBe("موظفة 2: ردود 40 · مؤكد —\nالرد الأول أسرع من أمس\nمكرر ×3: نسيان سؤال المحافظة\nردّ متأخر");
    expect(staffBlock(reading.staff[1]!)).toBe("موظفة 5: ردود 0");
  });
  it("the girls' message holds only the girls; the supervisor's note is apart and never in it", () => {
    const g = girlsMessage(reading, "الأحد");
    expect(g.text).toContain("موظفة 2");
    expect(g.text).not.toContain("ركّزي");
    expect(supervisorMessage(reading, "الأحد").text).toContain("ركّزي على أول ردّ");
    expect(girlsMessage({ staff: [], supervisorNote: "x" }, "الأحد").empty).toBe(true);
    expect(supervisorMessage({ staff: [], supervisorNote: "  " }, "الأحد").empty).toBe(true);
  });
});

describe("what is not sent directly", () => {
  it("clean text goes", () => expect(directSendRefusal("موظفة 2: ردود 40 · مؤكد 25")).toBeNull());
  it("a customer phone is refused", () => expect(directSendRefusal("كلمي 0791234567")).toContain("رقم هاتف"));
  it("an amount of money waits for a person — however it is written", () => {
    for (const t of ["الصرف اليوم 40$", "تكلفة 12 دينار", "٥٠ دولار", "٤٠$", "$٥٠", "دينار ٥٠", "50 JD", "USD 40", "12 دنانير", "3 ألف", "40\u200f $", "5\u200b0 دولار", "۵۰ دينار", "100 ل.س", "10 د.ا", "€20", "ألف دينار", "خمسين دولار", "مية JD"]) expect(directSendRefusal(t), t).toContain("مبلغ");
    expect(directSendRefusal("ردّت على 40 محادثة")).toBeNull();
    expect(directSendRefusal("ردّت على 40 الفرق")).toBeNull();
  });
  it("an ad action waits for a person", () => {
    // conservative: a verb of an ad action next to ads is enough, whoever it is addressed to
    expect(directSendRefusal("الحملة ماشية منيح")).toBeNull();
    expect(directSendRefusal("وقّف الحملة هلأ")).toContain("إجراء على الإعلانات");
    for (const t of ["لازم نوقّف الحملة", "زيّد الميزانية", "وقّف هالحملة", "زيّد من الميزانية", "زيادة الميزانية", "اطفي الإعلان", "خفّض السعر", "وقـف الإعلان", "وقّف\u200b الإعلان", "وقّفي الحملة", "زيّدي الميزانية", "شغّلي الإعلان", "خفّضي الصرف", "وقفوا الحملة"]) expect(directSendRefusal(t), t).toContain("إجراء على الإعلانات");
    expect(directSendRefusal("مزيد من الهدوء بالردود")).toBeNull();
  });
});

describe("what must be a code, a label and one piece", () => {
  it("a staff code that is not a code, or a label that is not the site's, is held", () => {
    const bad = { ...reading, staff: [{ ...reading.staff[0]!, code: "ريم" }] };
    expect(directSendRefusal(girlsMessage(bad, "الأحد").text, bad)).toContain("بكودها");
    const lab = { ...reading, staff: [{ ...reading.staff[0]!, facts: [{ label: "صرف", value: 40 }] }] };
    expect(directSendRefusal(girlsMessage(lab, "الأحد").text, lab)).toContain("عناوين الموقع");
    expect(directSendRefusal(girlsMessage(reading, "الأحد").text, reading)).toBeNull();
  });
  it("a bad code among the girls holds the girls' message only, never the supervisor's note", async () => {
    const bad: TeamEveningReading = { ...reading, staff: [{ ...reading.staff[0]!, code: "ريم" }] };
    const sent: string[] = [];
    const ok: TeamSender = async (t) => (sent.push(t), { ok: true, topic: "T" });
    expect(await sendGirlsEvening(NOW, async () => bad, ok)).toEqual({ held: expect.stringContaining("بكودها") });
    expect(await sendSupervisorEvening(NOW, async () => bad, ok)).toEqual({ sent: true, topic: "T" });
    expect(sent).toEqual([TOPIC.teamSupervisor]);
  });
  it("a repeat count is a whole number (never ×2.5)", () => {
    expect(mistakeText({ what: "غلط", times: 2.9 })).toBe("مكرر ×2: غلط");
    expect(mistakeText({ what: "غلط", times: -3 })).toBe("غلط");
  });
  it("a text longer than one piece is held, never split", () => {
    expect(directSendRefusal("ا".repeat(MAX_MESSAGE + 1))).toContain("طويلة");
  });
});

describe("the job", () => {
  const sent: [string, string][] = [];
  const ok: TeamSender = async (t, text) => (sent.push([t, text]), { ok: true, topic: "T" });
  it("with no reading (the door does not exist yet) nothing is sent and the run says why", async () => {
    expect(await readTeamEvening("2026-11-21")).toBeNull();
    sent.length = 0;
    expect(await sendGirlsEvening(NOW, readTeamEvening, ok)).toEqual({ skipped: expect.stringContaining("ما في أرقام") });
    expect(sent).toHaveLength(0);
  });
  it("the girls' message goes to its topic and the supervisor's note to its own", async () => {
    sent.length = 0;
    const read = async () => reading;
    expect(await sendGirlsEvening(NOW, read, ok)).toEqual({ sent: true, topic: "T" });
    expect(await sendSupervisorEvening(NOW, read, ok)).toEqual({ sent: true, topic: "T" });
    expect(sent.map((s) => s[0])).toEqual([TOPIC.teamEvening, TOPIC.teamSupervisor]);
    expect(sent[0]![1]).toContain("مكرر ×3");
    expect(sent[1]![1]).not.toContain("موظفة");
  });
  it("a text that names an amount is held, not sent", async () => {
    sent.length = 0;
    notices.length = 0;
    const r = await sendGirlsEvening(NOW, async () => ({ ...reading, staff: [{ ...reading.staff[0]!, note: "صرفنا 30$ اليوم" }] }), ok);
    expect(r).toEqual({ held: expect.stringContaining("مبلغ") });
    expect(sent).toHaveLength(0);
    // not lost in silence: one notice for the owner, keyed by day and part
    expect(notices).toHaveLength(1);
    expect(notices[0]!.key).toBe("team.held:2026-11-21:girls");
  });
  it("a topic that is not set sends nothing, says so once, and the slot is not failed", async () => {
    noted.length = 0;
    const r = await sendGirlsEvening(NOW, async () => reading, async () => ({ ok: false, error: "ناقص: توبيك", missing: true, retryable: false }));
    expect(r).toEqual({ skipped: "ناقص: توبيك" });
    expect(noted).toEqual([TOPIC.teamEvening]);
  });
  it("a send that may work later fails the slot (so it is retried); a refusal for good is held", async () => {
    await expect(sendGirlsEvening(NOW, async () => reading, async () => ({ ok: false, error: "تيليجرام ما ردّ", missing: false, retryable: true }))).rejects.toThrow("تيليجرام");
    expect(await sendGirlsEvening(NOW, async () => reading, async () => ({ ok: false, error: "انرفض", missing: false, retryable: false }))).toEqual({ held: "انرفض" });
  });
});

describe("the worker slot (source guard)", () => {
  const worker = readFileSync("worker/index.ts", "utf8");
  it("runs from 22:30 each in its own slot with retries, and asks nobody", () => {
    expect(worker).toContain("(t.hour === 22 && t.minute >= 30) || t.hour === 23");
    for (const k of ["team.evening", "team.evening.supervisor"]) {
      expect(worker).toContain(`runOnce("${k}", t.date`);
      expect(worker).toContain(`JOB_RETRIES["${k}"]`);
      expect(JOB_RETRIES[k]).toBeGreaterThan(0);
    }
    const slot = worker.slice(worker.indexOf('runOnce("team.evening", t.date'), worker.indexOf('runOnce("team.evening.supervisor"'));
    expect(slot).not.toMatch(/approval|approve|createApproval/);
  });
});
