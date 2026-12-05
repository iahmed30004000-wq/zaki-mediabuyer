import { quietShutAccounts } from "@/server/account-activity";

/** «حسابات معطّلة من زمان»: the ad accounts Meta holds shut that spent nothing in 30 days. They ring no alert; this line is where they are said (D196). */
export async function QuietAccounts() {
  const list = await quietShutAccounts().catch(() => []);
  if (!list.length) return <p className="text-base text-fg-muted">ما في حساب إعلاني معطّل وساكت.</p>;
  return (
    <div className="space-y-2">
      <p className="text-base text-fg-muted">حسابات معطّلة عند ميتا وما صرفت ولا دولار بآخر 30 يوم — ما بيطلع عنها تنبيه، والتنبيه بيضل لحساب شغّال بيتعطّل أو بتتغيّر حالته.</p>
      <ul className="space-y-1 text-base">
        {list.map((a) => (
          <li key={a.name}>
            <span className="font-semibold text-fg">{a.name}</span> — <span className="text-fg-muted">{a.word}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
