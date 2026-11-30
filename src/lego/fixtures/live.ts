/**
 * DEV-ONLY (the parity harness, `/dev/parity/live`). The STATES the screens are fed in the 10-second video (docs/lego/shots/PARITY/demo-10s.gif): each function is PURE and returns what the real screen reads at step `n`
 * (the same shapes the production routes hand them: a world snapshot, a list of rule catches…). The timer that walks through the steps lives in the dev route only; the screens in src/lego stay free of timers.
 * The sandbox has no live runs, so these are fixture states in real shapes — never a claim about the site's own data.
 */
import type { RuleCatchesLive } from "@/core/rule-catches";
import type { WorldDeskView, WorldSnapshot } from "@/core/world";
import { FIXTURE_CATCHES_TODAY } from "./rules";
import { FIXTURE_WORLD } from "./office";

/** How many steps each part walks through. */
export const OFFICE_STEPS = 4;
export const RULES_STEPS = 3;

/** The office at step `n`: everybody starts at the office door (`at: null`), then Claude walks to the ads room, ميوز goes to the work-space room and finds its door shut («بدها تسجيل دخول»), آية is called to the sheet room. */
export function officeWorldAt(n: number): WorldSnapshot {
  const goes: Record<string, { at: string; blocked?: boolean; line: string; icon: string | null }> = {
    claude: { at: "meta", line: "عم يقرا بـمدير الإعلانات", icon: "BookOpen" },
    muse: { at: "ws", blocked: true, line: "لقى باب الورك سبيس مسكّر", icon: "MessageCircleQuestion" },
    aya: { at: "sheet", line: "عندها شغل ناطر", icon: "Handshake" },
  };
  const order = ["claude", "muse", "aya"];
  const desks: WorldDeskView[] = FIXTURE_WORLD.desks.map((d) => {
    const i = order.indexOf(d.key);
    const g = goes[d.key];
    if (!g || i < 0 || n <= i) return { ...d, at: null, blocked: false, icon: null };
    return { ...d, at: g.at, blocked: !!g.blocked, line: g.line, icon: g.icon };
  });
  return { ...FIXTURE_WORLD, desks };
}

/** The rules' catches at step `n`: nothing, then «انشال مصدر هندي…» (rule 1 catches its fifth), then a message with a customer's number is wiped (rule 9 catches its third). `now` is the moment of the answer. */
export function rulesCatchesAt(n: number, now: Date): RuleCatchesLive {
  const at = now.toISOString();
  const today = { ...FIXTURE_CATCHES_TODAY };
  const catches: RuleCatchesLive["catches"] = [];
  if (n >= 1) {
    today.r1 = (today.r1 ?? 0) + 1;
    catches.unshift({ id: "demo-c1", rule: "r1", message: "انشال مصدر هندي من صيد الأفكار", at });
  }
  if (n >= 2) {
    today.r9 = (today.r9 ?? 0) + 1;
    catches.unshift({ id: "demo-c2", rule: "r9", message: "انمسحت رسالة فيها رقم زبون قبل ما تنبعت", at });
  }
  return { ok: true, now: at, catches, today };
}
