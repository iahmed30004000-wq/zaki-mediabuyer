/**
 * «النشر» TO WORKSPACE, as the connections page says it (T4 · D143) — pure. Publishing here means one thing: a person's task becomes a card on the Workspace board (`POST /tasks`), and moves with its stages. The same key does the
 * reading and the publishing; «اختبر الربط» only READS (boards · people numbers) and never makes a card — so the honest answer to «does publishing work?» is what the site already knows from the cards it really sent: the last
 * one, how many, and how many were refused and why. Nothing here sends anything.
 */
export interface PublishFacts {
  /** how many tasks have a card on the board */
  pushed: number;
  /** when the newest card was made */
  lastPushedAt: Date | null;
  /** tasks the door refused and nobody has edited since */
  refused: number;
  /** the site's own sentence for the newest refusal (it never holds a body or a name) */
  lastRefusal: string | null;
}

const ago = (d: Date, now: Date): string => {
  const min = Math.max(0, Math.round((now.getTime() - d.getTime()) / 60_000));
  if (min < 2) return "هلق";
  if (min < 60) return `من ${min} دقيقة`;
  const h = Math.round(min / 60);
  return h < 48 ? `من ${h} ساعة` : `من ${Math.round(h / 24)} يوم`;
};

/** One line for the end of the test's answer. */
export function publishLine(f: PublishFacts | null, now: Date): string {
  const tail = "هالفحص قراءة بس: ما بيعمل كرت ولا بيبعت شي.";
  if (!f) return `النشر (إنشاء كروت المهام): ما قدرنا نقرا سجل الكروت. ${tail}`;
  if (!f.pushed && !f.refused) return `النشر (إنشاء كروت المهام): ما انبعت ولا كرت لسا — أول كرت بيطلع لما تنعمل مهمة لشخص. ${tail}`;
  const parts = [f.pushed ? `${f.pushed} كرت انبعتوا${f.lastPushedAt ? `، آخر واحد ${ago(f.lastPushedAt, now)}` : ""}` : "ولا كرت انبعت"];
  if (f.refused) parts.push(`${f.refused} انرفضوا${f.lastRefusal ? ` (${f.lastRefusal.slice(0, 120)})` : ""}`);
  return `النشر (إنشاء كروت المهام): ${parts.join(" · ")}. ${tail}`;
}
