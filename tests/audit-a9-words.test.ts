/**
 * AUDIT FIX A9 (D121, in part). Production: a screen told the owner to set «META_SYSTEM_USER_TOKEN», and the waiting page promised a Telegram alert. Here: a setting is said in words,
 * and the stale lines are gone from the screens. D158 CANCELS the part of D121 that removed Hermes: the owner confirmed Hermes runs on his server since 30/11, so its card, its readiness
 * row and its channel line on the videos page are back (and this file now guards THAT, not its removal).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { keyWords } from "@/core/key-words";
import { INTEGRATIONS, metaWriteGate, missingText } from "@/core/readiness";
import { ROWS } from "@/core/connections";
import { REQUEST_STATUS_AR } from "@/core/video-board";

const RAW = /\b[A-Z][A-Z0-9]+_[A-Z0-9_]+\b|\b[a-z]+(?:\.[a-z_]+)*\.(?:read|write|send)\b/;

describe("no raw English key reaches the owner", () => {
  it("every setting any link needs is said in words", () => {
    for (const i of INTEGRATIONS) for (const group of i.needs) expect(keyWords(group.join(" أو ")), group.join()).not.toMatch(RAW);
    expect(keyWords("SOMETHING_NEW")).toBe("إعداد بالخادم");
  });

  it("the sentences of the links, of the Meta lock and of the connection rows name none", () => {
    for (const i of INTEGRATIONS) {
      expect(missingText(i.key, {}) ?? "", i.key).not.toMatch(RAW);
      expect(i.why, i.key).not.toMatch(RAW);
    }
    expect(metaWriteGate({ mode: "live", confirmedAt: "2026-12-02T10:00:00.000Z", by: "u1" }, false).error).not.toMatch(RAW);
    for (const r of ROWS) for (const t of [r.title, r.note ?? "", ...r.fields.flatMap((f) => [f.label, f.hint ?? ""])]) expect(t, r.key).not.toMatch(RAW);
  });
});

describe("stale lines", () => {
  const text = (path: string) => readFileSync(path, "utf8");

  it("the waiting page promises no Telegram alert (D121 stands for that)", () => {
    expect(text("src/app/(app)/inbox/page.tsx")).not.toContain("تيليجرام");
    expect(REQUEST_STATUS_AR.with_hermes).toBe("قيد الشغل");
  });

  it("D158 (cancels D121 for Hermes): Hermes has its card, its readiness row and its channel line on the videos page; its words reach the owner by what they are, not as variable names", () => {
    expect(ROWS.map((r) => r.key)).toContain("hermes");
    expect(INTEGRATIONS.map((i) => i.key)).toContain("hermes");
    const board = text("src/components/videos/board-view.tsx").replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
    expect(board).toContain("هيرمز");
    expect(text("src/lib/readiness-view.ts")).not.toContain("GONE");
    for (const n of ["HERMES_BASE_URL", "HERMES_TOKEN", "TELEGRAM_HERMES_CHAT_ID"]) expect(keyWords(n), n).not.toMatch(RAW);
  });
});
