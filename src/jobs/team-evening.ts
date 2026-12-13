/**
 * THE TEAM'S EVENING MESSAGE, the job (v7 · step 6, D257) — at 22:30 Amman, two sends each in its own slot (so a retry of one never repeats the other): the girls' message and the supervisor's note. Direct, no owner
 * approval (owner decision 7). Both go to a Telegram topic of the register (`team_evening`, `team_supervisor`): a topic that is not set sends nothing and says so (never guessed). The reading — per-girl numbers and each
 * one's mistakes — comes from the replies system's own analytics; THAT DOOR DOES NOT EXIST YET (an order for that system, docs/design/site-v7-other-systems.md): until it does the reader answers null, nothing is
 * sent and the run says why. No model call here, no customer data, nothing written to Meta.
 */
import { ammanKey } from "@/core/dates";
import { directSendRefusal, girlsMessage, supervisorMessage, type TeamEveningReading } from "@/core/team-evening";
import { TOPIC } from "@/core/telegram-topics";
import { noteMissingTopic, sendToTopic, type TopicSend } from "@/server/topics";

export type TeamReader = (day: string) => Promise<TeamEveningReading | null>;
/** Until the replies system opens its per-girl door this is always null: the job does not read around it (S4). */
export const readTeamEvening: TeamReader = async () => null;
export type TeamSender = (topic: string, text: string) => Promise<TopicSend>;

export type TeamEveningResult = { skipped: string } | { held: string } | { sent: true; topic: string };

async function dispatch(part: "girls" | "supervisor", now: Date, read: TeamReader, send: TeamSender): Promise<TeamEveningResult> {
  const day = ammanKey(now);
  const reading = await read(day);
  if (!reading) return { skipped: "ما في أرقام لكل موظفة لسا (باب نظام الردود مش موجود)" };
  const dateAr = new Intl.DateTimeFormat("ar-SY-u-nu-latn", { timeZone: "Asia/Amman", weekday: "long", day: "numeric", month: "long" }).format(now);
  const m = part === "girls" ? girlsMessage(reading, dateAr) : supervisorMessage(reading, dateAr);
  if (m.empty) return { skipped: part === "girls" ? "ما في موظفات بالقراءة" : "ما في ملاحظة للمشرفة اليوم" };
  const why = directSendRefusal(m.text);
  if (why) return { held: why };
  const topic = part === "girls" ? TOPIC.teamEvening : TOPIC.teamSupervisor;
  const r = await send(topic, m.text);
  if (r.ok) return { sent: true, topic: r.topic };
  if (r.missing) {
    await noteMissingTopic(topic, "رسالة المسا ما انبعتت لأنو التوبيك مش مكتوب رقمه.");
    return { skipped: r.error };
  }
  // a send that may work later makes the slot fail, so the runner tries it again inside its window; a refusal for good does not
  if (r.retryable) throw new Error(r.error);
  return { held: r.error };
}

export const sendGirlsEvening = (now = new Date(), read: TeamReader = readTeamEvening, send: TeamSender = sendToTopic) => dispatch("girls", now, read, send);
export const sendSupervisorEvening = (now = new Date(), read: TeamReader = readTeamEvening, send: TeamSender = sendToTopic) => dispatch("supervisor", now, read, send);
