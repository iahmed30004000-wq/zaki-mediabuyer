/**
 * «أي منتج هاي الحملة؟» (D232) — pure. A campaign whose name says a product family but the OMS has several products that say the same in its market (or none that is sure) is NOT linked by a guess
 * (src/core/product-family.ts). It becomes a decision for the owner: one card with the candidates as buttons and one tap links the one he picks. The request is an ordinary approval of kind
 * `product_pick`, so it lives in «بانتظارك» and on the home with the other decisions, and its answer is audited like any other.
 */

export const PICK_KIND = "product_pick";
export const pickRef = (campaignMetaId: string): string => `product-pick:${campaignMetaId}`;
export const campaignOfRef = (ref: string | null | undefined): string | null => (ref?.startsWith("product-pick:") ? ref.slice("product-pick:".length) || null : null);

export interface PickCandidate {
  code: string;
  name: string;
}
export interface PickInput {
  campaignMetaId: string;
  campaignName: string;
  family: string;
  market: string | null;
  why: string;
  candidates: readonly PickCandidate[];
}

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
/** the most buttons a card carries: four products and «ولا واحد منهم» */
export const MAX_CANDIDATES = 4;

/** The approval to ask, or null when there is nothing to choose between. */
export function pickRequest(p: PickInput) {
  // a code longer than an option key can hold cannot be a button
  const candidates = [...new Map(p.candidates.filter((c) => c.code.length > 0 && c.code.length <= 30 && c.code !== "reject").map((c) => [c.code, c])).values()].slice(0, MAX_CANDIDATES);
  if (!candidates.length) return null;
  return {
    ref: pickRef(p.campaignMetaId),
    title: cut(`أي منتج هاي الحملة؟ «${p.campaignName}»`, 160),
    why: cut(`${p.why}. اختار المنتج وبنربط الحملة فيه (وبتنحسب أرقامها عليه).`, 400),
    urgency: "yellow" as const,
    kind: PICK_KIND,
    numbers: [
      { label: "العائلة", value: cut(p.family, 60) },
      ...(p.market ? [{ label: "السوق", value: p.market }] : []),
    ],
    options: [...candidates.map((c) => ({ key: c.code, label: cut(`${c.name} (${c.code})`, 60) })), { key: "reject", label: "ولا واحد منهم" }],
  };
}

/** What the answer links: the code he chose, only when it is one of the buttons the card had. */
export function chosenCode(options: readonly { key: string }[] | null | undefined, chosen: string | null | undefined): string | null {
  if (!chosen || chosen === "approve" || chosen === "reject") return null;
  return options?.some((o) => o.key === chosen) ? chosen : null;
}
