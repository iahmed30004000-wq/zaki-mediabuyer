/**
 * «فاتت هالأسبوع: N · منهم انعملت بعدين: M» (v7 · step 1-A) — pure. The counter that says whether the clock still lies:
 *   N  the slots (one per task and moment) the site wrote «فاتت» for in the last 7 days;
 *   M  of those, the ones another run answered afterwards. A late run repairs the SAME row now, so for a slot after step 1-A the row is no longer «فاتت» and M stays zero.
 */
export interface SlotRow {
  jobKey: string;
  status: string;
  scheduledFor: Date | string | null;
}

export interface MissedWeek {
  missed: number;
  doneLater: number;
}

/** A row that answers a slot for real (not the site's own «فاتت», not a request still waiting in the queue). */
const ANSWERS = new Set(["ok", "failed", "running", "waiting", "lost"]);

export function missedWeek(rows: readonly SlotRow[]): MissedWeek {
  const key = (r: SlotRow) => (r.scheduledFor ? `${r.jobKey}\u0000${new Date(r.scheduledFor).toISOString().slice(0, 16)}` : null);
  const missed = new Set<string>();
  const answered = new Set<string>();
  for (const r of rows) {
    const k = key(r);
    if (!k) continue;
    if (r.status === "missed") missed.add(k);
    else if (ANSWERS.has(r.status)) answered.add(k);
  }
  let doneLater = 0;
  for (const k of missed) if (answered.has(k)) doneLater += 1;
  return { missed: missed.size, doneLater };
}
