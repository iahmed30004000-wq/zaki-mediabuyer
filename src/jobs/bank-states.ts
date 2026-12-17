/**
 * bank.states — the bank's states move BY THEMSELVES (D369, the owner 17/12: «تحديث الحالات يصير لحالو مش بزر»): the same pass the «حدّث الحالات» button runs (src/server/bank-states.ts › refreshStates), every few minutes the owner typed
 * (القواعد ← بنك الفيديوهات). It reads the ads and writes only the bank's own rows (state, wronged count, last ad day, the stored lifetimes, a country read from the ads); nothing goes to Meta or Drive. A pass that is already running (the button) is waited for, not doubled.
 */
import { refreshStates, StatesError } from "@/server/bank-states";

/** the slot of a run: the interval's own count since the epoch (a changed interval takes effect at once, and two workers never both run one slot) */
export const statesSlot = (now: Date, everyMin: number): string => `s${Math.floor(now.getTime() / 60_000 / everyMin)}`;

export async function syncBankStates(now = new Date()) {
  try {
    const r = await refreshStates(now);
    return { checked: r.checked, changed: r.changed, skipped: r.skipped, countries: r.countries ?? 0 };
  } catch (e) {
    // the button's pass is on: nothing to do now, the next slot looks again
    if (e instanceof StatesError && /شغّال/.test(e.message)) return { skipped: "another pass is running" };
    throw e;
  }
}
