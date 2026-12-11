import { Panel } from "@/components/mb/section";
import { ClaudeBotPanel } from "@/components/settings/claude-bot-panel";
import { isDemo } from "@/core/readiness";
import { botView, groupOptions, topicOptions } from "@/server/claude-bot";
import { currentCaller, requirePage } from "@/server/auth";
import { can } from "@/core/roles";

export const metadata = { title: "تيليجرام" };
export const dynamic = "force-dynamic";

/** الإعدادات ← متقدّم ← تيليجرام: «بوت Claude» — مفتاحه، ربطه، والتوبيكات اللي بيقراها Claude (كل واحد بمفتاح، مطفي من الأصل). */
export default async function TelegramSettingsPage() {
  await requirePage("settings.view");
  const me = (await currentCaller())!;
  if (isDemo(process.env) || me.demo) return <Panel className="text-base text-fg-muted">بوت Claude بيبيّن لما يشتغل الموقع على البيانات الحقيقية (مش التجريبية).</Panel>;
  if (!can(me.role, "owner_only")) return <Panel className="text-base text-fg-muted">هاد القسم للمالك بس.</Panel>;
  const [bot, topics, groups] = await Promise.all([botView(), topicOptions(), groupOptions()]);
  return <ClaudeBotPanel bot={bot} topics={topics} groups={groups} />;
}
