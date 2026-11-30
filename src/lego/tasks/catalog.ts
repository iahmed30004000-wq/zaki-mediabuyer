/**
 * LANE P3-tasks — the STATIC catalog the tasks screens read, in the mockup's shape (src/lego/types.ts): the families `FAM` (data.js:2), the piece kinds `T` (data.js:94), the suggestions `SUG` (data.js:143),
 * and the systems `S` (data.js:12) from what the owner's systems can do. Everything is made from `src/core/pieces.ts` (no database): the sentence template is cut into strings and `[slot]` chips, the slots
 * become the mockup's `PickSlot` / `WhoSlot`. Pure.
 */
import { FAMILIES, FREE_PIECE, NEXT, PIECES, pieceBlurb, pieceVerb, type FamilyKey, type PieceDef, type SlotSpec } from "@/core/pieces";
import type { Fam, FamMap, Kind, KindMap, NextMap, PickSlot, SentencePart, Service, SlotDef, SysMap, WhoSlot } from "../types";
import { FREE_ICON, kindIcon, sysIcon } from "./icons";
import { MOCKUP_WORDS } from "./mockup-words";

const FAM_ICON: Record<FamilyKey, string> = { get: "tray-arrow-down", proc: "faders", ai: "sparkle", flow: "signpost", ppl: "users-three", out: "paper-plane-tilt" };

/** The six families: the Arabic verb word, the icon, the one line under the tray's tabs. */
export function buildFam(): FamMap {
  const out = {} as FamMap;
  for (const f of FAMILIES) out[f.key] = { n: f.name, ic: FAM_ICON[f.key], d: f.hint } satisfies Fam;
  return out;
}

/** The families in the order of the tray (data.js:10 `FORD`). */
export const FORD: readonly FamilyKey[] = FAMILIES.map((f) => f.key);

/** «اقرا {what} من {sys}» → ['اقرا ', ['what'], ' من ', ['sys']] (the mockup's `T[k].s`). */
export function sentenceParts(template: string): SentencePart[] {
  const out: SentencePart[] = [];
  let last = 0;
  for (const m of template.matchAll(/\{(\w+)\}/g)) {
    if (m.index! > last) out.push(template.slice(last, m.index));
    out.push([m[1]!]);
    last = m.index! + m[0].length;
  }
  if (last < template.length) out.push(template.slice(last));
  return out;
}

/** One slot of the site as the mockup's slot definition. */
export function slotDef(spec: SlotSpec): SlotDef {
  if (spec.type === "actor" || spec.type === "actors") {
    const who: WhoSlot = { q: spec.label, who: spec.peopleOnly ? "people" : "all", d: spec.default ?? "", ...(spec.noOne ? { none: 1 as const } : {}) };
    return who;
  }
  // the lead's `PickSlot.c` is the literal 1 («the owner may type his own»); a closed list has no `c` in data.js, so it is 0 here (the type is narrower than the data — noted in GAPS)
  const pick: PickSlot = { q: spec.label, o: [...(spec.options ?? [])], d: spec.default ?? spec.options?.[0] ?? "", c: (spec.closed ? 0 : 1) as 1 };
  return pick;
}

function kindOf(def: PieceDef): Kind {
  const parts = sentenceParts(def.sentence);
  const k: Kind = {
    f: def.family as FamilyKey,
    ic: kindIcon(def.key),
    v: MOCKUP_WORDS[def.key]?.v ?? pieceVerb(def.key),
    g: MOCKUP_WORDS[def.key]?.g ?? pieceVerb(def.key),
    h: MOCKUP_WORDS[def.key]?.h ?? pieceBlurb(def.key),
    s: parts,
  };
  if (def.cap) k.sv = def.cap as Service;
  const sys = def.slots.find((s) => s.type === "sys");
  const what = def.slots.find((s) => s.type === "what");
  if (sys || what) k.q = { ...(what ? { what: what.label } : {}), ...(sys ? { sys: sys.label } : {}) };
  const d: Record<string, string> = {};
  for (const s of def.slots) if (s.default !== undefined) d[s.key] = s.default;
  if (Object.keys(d).length) k.d = d;
  if (def.tail) k.tl = [def.tail.text + " ", [def.tail.slot.key]];
  const sl: Record<string, SlotDef> = {};
  for (const s of def.slots) if (s.type !== "sys" && s.type !== "what") sl[s.key] = slotDef(s);
  if (def.tail) sl[def.tail.slot.key] = slotDef(def.tail.slot);
  if (Object.keys(sl).length) k.sl = sl;
  return k;
}

/** The kind an old step (a node with no piece) shows as, by the type of the node. */
export const freeKindOf = (type: string): string => (type === "condition" ? "free_condition" : type === "approval" ? "free_approval" : type === "wait" ? "free_wait" : type === "notify" ? "free_notify" : FREE_PIECE.key);

/** The 40 kinds (data.js:94 `T`) plus `free`: the old step written before pieces existed (it shows as a «نص حر» piece). */
export function buildKinds(): KindMap {
  const out: KindMap = {};
  for (const def of PIECES) out[def.key] = kindOf(def);
  const free = (f: FamilyKey, ic: string, v: string): Kind => ({ f, ic, v, g: v, h: "خطوة مكتوبة قبل القطع", s: [["text"]], sl: { text: { q: "اكتب الخطوة", o: [], d: "", c: 1 } } });
  out[FREE_PIECE.key] = free("proc", FREE_ICON, "نص حر");
  // a step written before pieces existed keeps the look of what it does: a condition, a gate, a wait, a notice
  out.free_condition = free("flow", "signpost", "شرط");
  out.free_approval = free("flow", "hand-palm", "موافقة");
  out.free_wait = free("flow", "hourglass-medium", "انتظار");
  out.free_notify = free("out", "bell", "تنبيه");
  return out;
}

/** «شو بعدها؟» (data.js:143 `SUG`): `_` is the row of a task that is still empty (the site's `start`). */
export function buildNext(): NextMap {
  const out: NextMap = {};
  for (const [k, row] of Object.entries(NEXT)) out[k === "start" ? "_" : k] = [...row];
  return out;
}

/** The owner's systems as the mockup's `S`: the name, the icon, and what each can do (`ob`); the objects inside a system come from the piece catalog on the builder, so here each list is empty. */
export function buildSystems(systems: readonly { key: string; name: string; icon: string; capabilities: readonly string[] }[]): SysMap {
  const out: SysMap = {};
  for (const s of systems) {
    const ob: Partial<Record<Service, string[]>> = {};
    for (const c of s.capabilities) ob[c as Service] = [];
    out[s.key] = { n: s.name, ic: sysIcon(s.key), ob };
  }
  return out;
}
