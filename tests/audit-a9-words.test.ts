/**
 * AUDIT FIX A9 (D121). Production: a screen told the owner to set «META_SYSTEM_USER_TOKEN», the videos page promised a channel of an agent that stopped, and the
 * waiting page promised a Telegram alert. Here: a setting is said in words, and the stale lines are gone from the screens.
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
    for (const env of [{ META_WRITE_MODE: "live" }, { META_WRITE_MODE: "live", META_LIVE_VERIFIED: "1" }]) expect(metaWriteGate(env).error).not.toMatch(RAW);
    for (const r of ROWS) for (const t of [r.title, r.note ?? "", ...r.fields.flatMap((f) => [f.label, f.hint ?? ""])]) expect(t, r.key).not.toMatch(RAW);
  });
});

describe("stale lines", () => {
  const text = (path: string) => readFileSync(path, "utf8");

  it("the waiting page promises no Telegram alert, and the videos page no channel of a stopped agent", () => {
    expect(text("src/app/(app)/inbox/page.tsx")).not.toContain("تيليجرام");
    const board = text("src/components/videos/board-view.tsx").replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
    expect(board).not.toContain("هيرمز");
    expect(REQUEST_STATUS_AR.with_hermes).toBe("قيد الشغل");
    expect(ROWS.map((r) => r.key)).not.toContain("hermes");
  });
});
