/** The two layers on screen: a group row with its colour and word, its videos in the owner's three colours, each with its «why»; the owner's colours are tokens and never alone. */
import { readFileSync } from "node:fs";
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { VerdictLayers } from "@/components/videos/verdict-layers";
import { ToastProvider } from "@/components/ui/toast";
import { VerdictAnswerView, VerdictPanel, type VerdictAnswer } from "@/components/videos/verdict-panel";
import type { GroupVerdictRow, VideoRow } from "@/server/video-verdict-plan";

const video = (o: Partial<VideoRow>): VideoRow => ({ adId: "a", adName: "n", video: "KAMA_V001", live: true, spendUsd: 10, sharePct: 40, days: 9, orders: 3, cpo: 3.3, wrongedTimes: 0, verdict: null, tone: null, mode: null, stop: false, stopHeld: false, ruleName: null, why: "حصته 40% من صرف المجموعة · 9 يوم · 3 طلب بتكلفة $3.3", ...o });
const group = (o: Partial<GroupVerdictRow>): GroupVerdictRow => ({ adSetId: "S1", accountMetaId: "act", name: "مجموعة الحرير", country: "SY", productCode: "KAMA", state: "success", tone: "ok", spendUsd: 100, liveVideos: 3, liveAdsInSet: 3, liveSetsInCampaign: 2, heldWhy: null, videos: [], ...o });

describe("VerdictLayers", () => {
  it("a running group is green with its word; a stopped one is red with its word", () => {
    const html = render(h(VerdictLayers, { groups: [group({}), group({ adSetId: "S2", state: "failed", tone: "bad", name: "الموقّفة" })] }));
    expect(html).toContain("ناجحة (شغّالة)");
    expect(html).toContain("text-ok");
    expect(html).toContain("فاشلة (موقّفة)");
    expect(html).toContain("text-danger");
  });
  it("the first group opens with its videos in their own colours, the word beside each, and the «why» line", () => {
    const vids = [
      video({ adId: "1", video: "KAMA_V001", verdict: "success", tone: "ok", ruleName: "بيبيع بالحد" }),
      video({ adId: "2", video: "KAMA_V002", verdict: "wronged", tone: "wronged", stop: true, sharePct: 4, why: "حصته 4% من صرف المجموعة" }),
      video({ adId: "3", video: "KAMA_V003", verdict: "failed", tone: "bad", live: false }),
      video({ adId: "4", video: "KAMA_V004" }),
    ];
    const html = render(h(VerdictLayers, { groups: [group({ videos: vids })] }));
    for (const w of ["ناجح", "مظلوم", "فاشل", "بلا حكم"]) expect(html).toContain(w);
    expect(html).toContain("text-warn");
    expect(html).toContain("border-s-warn");
    expect(html).toContain("رح ينوقّف إعلانو");
    expect(html).toContain("حصته 4% من صرف المجموعة");
    expect(html).toContain("القاعدة: بيبيع بالحد");
  });
  it("a group past the third starts closed (its videos are not drawn until it is pressed)", () => {
    const groups = Array.from({ length: 5 }, (_, i) => group({ adSetId: `S${i}`, videos: [video({ adId: `v${i}`, video: `KAMA_V00${i}` })] }));
    expect(render(h(VerdictLayers, { groups }))).not.toContain("KAMA_V000");
  });
  it("nothing found says so in words", () => {
    expect(render(h(VerdictLayers, { groups: [] }))).toContain("ما لقينا مجموعات");
  });
});

const answer = (o: Partial<VerdictAnswer>): VerdictAnswer => ({ gate: null, stale: false, capped: false, total: 2, counts: { success: 1, wronged: 2, failed: 3, none: 4, stop: 2, stopHeld: 1 }, groups: [], ...o });

describe("the answer and the panel", () => {
  it("the counts line says the numbers; stale numbers are said; a gate replaces the counts", () => {
    const html = render(h(VerdictAnswerView, { answer: answer({ stale: true }) }));
    expect(html).toContain("ناجح 1");
    expect(html).toContain("مظلوم 2");
    expect(html).toContain("فاشل 3");
    expect(html).toContain("رح ينوقّف 2");
    expect(html).toContain("أرقام ميتا قديمة");
    const gated = render(h(VerdictAnswerView, { answer: answer({ gate: "أرقام قديمة" }) }));
    expect(gated).toContain("أرقام قديمة");
    expect(gated).not.toContain("ناجح 1");
  });
  it("a press that is not the owner's is not offered: it says the verdict is the owner's", () => {
    const html = render(h(ToastProvider, null, h(VerdictPanel, { canRun: false })));
    expect(html).toContain("الحكم بيطلع للمالك");
    expect(html).not.toContain("اعرض الحكم");
    expect(render(h(ToastProvider, null, h(VerdictPanel, { canRun: true })))).toContain("اعرض الحكم");
  });
});

describe("the colours are the owner's, by tokens, and live where he said", () => {
  const read = (p: string) => readFileSync(p, "utf8");
  it("no raw colour in the layers; green = ok, orange = warn (the existing token), red = danger", () => {
    const src = read("src/components/videos/verdict-layers.tsx");
    expect(src).not.toMatch(/#[0-9a-f]{3,6}\b|rgb\(|text-(green|orange|red)-/i);
    expect(src).toContain("bg-ok");
    expect(src).toContain("bg-warn");
    expect(src).toContain("bg-danger");
  });
  it("the bank layer colours its success, wronged and failed counts, words beside the dots", () => {
    const src = read("src/components/settings/bank-view.tsx");
    expect(src).toContain('{ success: "bg-ok", wronged: "bg-warn", failed: "bg-danger" }');
    expect(src).toContain("BANK_STATUS_AR[st]");
  });
  it("the ads' videos page has the colour view beside the bank, the bank table and the road; the press is the owner's", () => {
    const src = read("src/app/(app)/ads/videos/page.tsx");
    expect(src).toContain("view=verdict");
    expect(src).toContain("<VerdictPanel canRun=");
    expect(src).toContain('can(me.role, "owner_only")');
  });
});
