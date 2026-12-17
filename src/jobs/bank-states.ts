/**
 * bank.states — the bank's states move BY THEMSELVES (D369, the owner 17/12: «تحديث الحالات يصير لحالو مش بزر»): the same pass the «حدّث الحالات» button runs (src/server/bank-states.ts › refreshStates), every few minutes the owner typed
 * (القواعد ← بنك الفيديوهات). It reads the ads and writes only the bank's own rows (state, wronged count, last ad day, the stored lifetimes, a country read from the ads); nothing goes to Meta or Drive. A pass of this process is never doubled; between the worker and the button (two processes) the conditional writes keep it safe, and a pass that finished minutes ago is not repeated.
 */
import { refreshStates, StatesError } from "@/server/bank-states";
import { getSetting } from "@/server/settings";

/** the slot of a run: the interval's own count since the epoch (a changed interval takes effect at once, and two workers never both run one slot) */
export const statesSlot = (now: Date, everyMin: number): string => `s${everyMin}_${Math.floor(now.getTime() / 60_000 / everyMin)}`;

/** a pass that finished this recently (the button's, or the worker's own) is not repeated: they are different processes and cannot see each other's flag, but they both leave `bank.lives.builtAt` */
const RECENT_MS = 5 * 60_000;

export async function syncBankStates(now = new Date()) {
  const last = ((await getSetting("bank.lives").catch(() => null)) as { builtAt?: unknown } | null)?.builtAt;
  if (typeof last === "string" && now.getTime() - Date.parse(last) < RECENT_MS) return { skipped: "a pass finished a moment ago" };
  try {
    const r = await refreshStates(now);
    return { checked: r.checked, changed: r.changed, skipped: r.skipped, countries: r.countries ?? 0 };
  } catch (e) {
    // the button's pass is on: nothing to do now, the next slot looks again
    if (e instanceof StatesError && /شغّال/.test(e.message)) return { skipped: "another pass is running" };
    throw e;
  }
}
