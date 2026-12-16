/**
 * THE PRODUCT OF A CAMPAIGN FROM ITS NAME, BY FAMILY AND MARKET (D200) — pure.
 * The fixed name the owner's team writes is `{page}_{PRODUCT}_{COUNTRY}_…` («AsrarJamal_KamaaEye_SY_MSG_SALES_CBO_011226_C01»): the second part is a product FAMILY word (KamaaEye = ماء الكمأة …) and the third is the
 * country, which is the market. The OMS has one code per market (KAMAA-JO · LEG-x …) and those codes are not guessable, so a family is matched to a code ONLY by what the OMS itself sent: the product's Arabic name
 * (or an alias the owner wrote) says the same thing as the family, in the campaign's market. Exactly one such product → it is the link. Several, or none, or a code that only looks alike → no link: it is a
 * PROPOSAL (the name → the codes that might be it), said on the screen for the owner to confirm. A wrong link would put a product's spend on another product silently, which is worse than a line «صرف بلا منتج».
 */
import { MARKETS, MARKET_AR, normalizeArabic } from "./naming";

export interface Family {
  /** the word in the campaign's name (lower case, no separators) */
  keys: readonly string[];
  /** what the product is called in Arabic (stems: found inside the OMS name once both are normalised) */
  stems: readonly string[];
  /** the family's name for the owner */
  label: string;
  /** parts of a code that make a code a CANDIDATE only (never a link on their own) */
  codeStems: readonly string[];
}

/** The families the owner named (5/12/2026). A new product is a line here, or an alias row on the product. */
export const FAMILIES: readonly Family[] = [
  { keys: ["kamaaeye", "kamaa"], stems: ["ماء الكمأة", "الكمأة", "كمأة", "كمأ"], label: "ماء الكمأة", codeStems: ["kamaa"] },
  { keys: ["cliarden"], stems: ["قطرة الطنين", "طنين"], label: "قطرة الطنين", codeStems: ["clia", "tin"] },
  { keys: ["scars", "albetchu"], stems: ["كريم الندبات", "الندبات", "ندبات", "البتشو"], label: "كريم الندبات (ALBETCHU)", codeStems: ["scar", "scr"] },
  { keys: ["hareerlaser", "hareer", "fara"], stems: ["حرير", "فارا", "ليزر"], label: "حرير / فارا", codeStems: ["leg", "hareer", "laser"] },
  { keys: ["herocarenail", "heronail"], stems: ["فطريات", "الأظافر", "اظافر", "أظافر"], label: "فطريات الأظافر", codeStems: ["nail", "nfg"] },
  { keys: ["haircap"], stems: ["قبعة", "طاقية"], label: "HairCap", codeStems: ["haircap", "hcap"] },
  { keys: ["yuva", "hoodie", "yuvahoodie"], stems: ["هودي", "الهودي"], label: "الهودي (YUVA)", codeStems: ["yuva", "hood"] },
];

/** a product the OMS sent: its code, its name, its market and the aliases the owner wrote for it */
export interface CatalogProduct {
  code: string;
  name: string;
  market: string | null;
  aliases: readonly string[];
}

export type FamilyResult =
  | { kind: "linked"; code: string; family: string; market: string | null }
  | { kind: "proposal"; family: string; market: string | null; candidates: string[]; why: string };

const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** the market letters of a stored market: «SY» · «sy» · «سوريا» → SY */
export function marketKey(m: string | null | undefined): string | null {
  if (!m) return null;
  const up = m.trim().toUpperCase();
  if ((MARKETS as readonly string[]).includes(up)) return up;
  const ar = normalizeArabic(m);
  const hit = Object.entries(MARKET_AR).find(([, name]) => normalizeArabic(name) === ar);
  return hit ? hit[0] : null;
}

/** The family word and the country a campaign's name carries. `null` when it carries no family word. */
export function parseFamilyName(name: string): { family: Family; market: string | null } | null {
  const parts = name.split(/[_\s|]+/).filter(Boolean);
  for (let i = 0; i < parts.length; i++) {
    const word = flat(parts[i]!);
    if (!word) continue;
    // the word is the family's key, or a longer word that begins with one («YuvaHoodie» = yuva + hoodie): a key of 4+ letters is enough to say it
    const family = FAMILIES.find((f) => f.keys.includes(word)) ?? FAMILIES.find((f) => f.keys.some((k) => k.length >= 4 && word.startsWith(k)));
    if (!family) continue;
    // the country is the part right after the product word; failing that, the first country word anywhere in the name
    const next = parts[i + 1]?.toUpperCase();
    const anywhere = parts.map((p) => p.toUpperCase()).find((p) => (MARKETS as readonly string[]).includes(p));
    return { family, market: next && (MARKETS as readonly string[]).includes(next) ? next : (anywhere ?? null) };
  }
  return null;
}

/** how a product says it is this family: by its Arabic name or an alias (strong), or only by a part of its code (weak) */
function evidence(p: CatalogProduct, f: Family): "strong" | "weak" | null {
  const name = normalizeArabic(p.name);
  const said = [...f.stems.map(normalizeArabic), ...f.keys].filter((s) => s.length >= 2);
  if (said.some((s) => name.includes(s))) return "strong";
  if (p.aliases.some((a) => said.some((s) => normalizeArabic(a).includes(s) || flat(a) === flat(s)))) return "strong";
  const code = flat(p.code);
  if (f.codeStems.some((s) => code.includes(s))) return "weak";
  return null;
}

/** The product behind the first name that carries a family word. `null` when none does (the campaign has another kind of name). */
export function productFromFamily(names: readonly (string | null | undefined)[], catalog: readonly CatalogProduct[]): FamilyResult | null {
  for (const n of names) {
    if (!n) continue;
    const parsed = parseFamilyName(n);
    if (!parsed) continue;
    const { family, market } = parsed;
    // a product in the campaign's market, as the OMS sent it; one whose market is not known may only be PROPOSED, never linked
    const exact = (p: CatalogProduct) => market === null || marketKey(p.market) === market;
    const maybe = (p: CatalogProduct) => exact(p) || marketKey(p.market) === null;
    const sound = catalog.map((p) => ({ p, e: evidence(p, family) })).filter((x): x is { p: CatalogProduct; e: "strong" | "weak" } => x.e !== null && maybe(x.p));
    const strong = sound.filter((x) => x.e === "strong" && exact(x.p));
    if (strong.length === 1) return { kind: "linked", code: strong[0]!.p.code, family: family.label, market };
    if (strong.length > 1) return { kind: "proposal", family: family.label, market, candidates: strong.map((x) => x.p.code), why: "أكتر من منتج بنفس الاسم بهالسوق" };
    if (sound.length) return { kind: "proposal", family: family.label, market, candidates: sound.map((x) => x.p.code), why: "الرمز بيشبهه بس اسم المنتج بالـOMS ما بيقول هيك" };
    const elsewhere = catalog.filter((p) => evidence(p, family) !== null).map((p) => p.code);
    return { kind: "proposal", family: family.label, market, candidates: elsewhere, why: market ? `ما في منتج بسوق ${market} اسمه ${family.label}` : "الاسم ما فيه سوق" };
  }
  return null;
}

/**
 * The line of a campaign whose product the OMS could not give (D352): a family word in its name is enough to show its spend on a line of its own, under the family's own name, instead of «صرف بلا منتج». The code is the family's first key in capitals (KAMAAEYE ·
 * CLIARDEN · SCARS · HAREERLASER · YUVA …), one line per family (the market splits it as for any product); a campaign with no family word has no line. It links NOTHING in the order system: its orders stay under the codes the OMS sent.
 */
export function familyLineOf(name: string | null | undefined): { code: string; label: string; market: string | null } | null {
  const parsed = name ? parseFamilyName(name) : null;
  return parsed ? { code: parsed.family.keys[0]!.toUpperCase(), label: parsed.family.label, market: parsed.market } : null;
}
