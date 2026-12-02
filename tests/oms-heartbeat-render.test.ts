/** T4 · D141 — the line on the OMS card: what it says in each state, and «ليش؟» only when it is not simply fine. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: () => undefined }) }));
vi.mock("@/components/setup/telegram-hook", () => ({ TelegramHook: () => null }));

import { OmsBeatLine } from "@/components/settings/connections-panel";
import type { OmsBeatView } from "@/server/oms-beat";

const beat = (over: Partial<OmsBeatView> = {}): OmsBeatView => ({ state: "ok", say: "آخر سحب من 24 دقيقة — الجاي 12:05", why: "بيسحب كل ساعة بالدقيقة 5.", lastSync: "2026-12-02T08:05:00Z", lastAttempt: "2026-12-02T08:05:00Z", next: "2026-12-02T09:05:00Z", failures: 0, ...over });
const html = (b: OmsBeatView) => renderToStaticMarkup(createElement(OmsBeatLine, { beat: b }));

describe("the OMS card's heartbeat line", () => {
  it("fine: the line, the last good pull and the next one — no «ليش؟»", () => {
    const out = html(beat());
    expect(out).toContain("آخر سحب من 24 دقيقة");
    expect(out).toContain("آخر سحب ناجح");
    expect(out).toContain("الجاي");
    expect(out).not.toContain("ليش؟");
  });
  it("stopped: red, with «ليش؟»; never pulled: «ولا مرة» and a dash for next", () => {
    const out = html(beat({ state: "stalled", say: "السحب واقف: آخر محاولة من 5 ساعة", lastSync: null, next: null }));
    expect(out).toContain("text-danger");
    expect(out).toContain("ليش؟");
    expect(out).toContain("ولا مرة");
    expect(out).toContain("الجاي: —");
  });
});
