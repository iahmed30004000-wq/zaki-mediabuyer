"use client";

import { useState } from "react";
import { Panel } from "@/components/mb/section";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Pill } from "@/components/ui/pill";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";
import { topicId, type GroupOption, type TopicOption } from "@/core/tg-claude";
import { callJson } from "@/lib/call";
import type { BotView } from "@/server/claude-bot";

const STEPS = [
  "1. من BotFather ← /mybots ← بوت Claude ← Bot Settings ← Group Privacy ← Turn off (ليشوف رسايل الجروب).",
  "2. ضيف البوت للجروب وخلّيه أدمن (وبالجروبات اللي فيها توبيكات فعّل التوبيكات).",
  "3. الصق مفتاح البوت تحت واضغط «احفظ»، بعدين «جرّب» وبعدين «اربط». بعدها وافق على الجروب وفعّل التوبيكات اللي بدك Claude يقراها.",
  "4. بـclaude.ai ← الموصّلات ← ضيف موصّل خاص، والصق الرابط تحت (اسمه Zaki Telegram).",
];

/** «بوت Claude»: his key (sealed — only its last four show), a test, the link to the site, the connector's address, and a switch for each topic Claude may read (all OFF until he turns them on). */
export function ClaudeBotPanel({ bot: initial, topics: initialTopics, groups: initialGroups }: { bot: BotView; topics: TopicOption[]; groups: GroupOption[] }) {
  const { toast } = useToast();
  const [bot, setBot] = useState(initial);
  const [topics, setTopics] = useState(initialTopics);
  const [groups, setGroups] = useState(initialGroups);
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const connector = `${new URL(bot.hookUrl).origin}/mcp/telegram`;

  async function run(what: string, f: () => Promise<{ ok: boolean; data?: unknown; error?: string | null }>, done?: (data: Record<string, unknown>) => void) {
    setBusy(what);
    const r = await f();
    setBusy(null);
    const data = (r.data ?? {}) as Record<string, unknown> & { bot?: BotView; error?: string };
    if (data.bot) setBot(data.bot);
    if (!r.ok) {
      toast(data.error ?? r.error ?? "ما زبطت", "error");
      return;
    }
    done?.(data);
  }

  const save = () =>
    run("save", () => callJson("/api/telegram/claude-bot", { method: "PUT", body: { token } }), () => {
      setToken("");
      toast("انحفظ المفتاح (مخفي)", "success");
    });
  const test = () =>
    run("test", () => callJson("/api/telegram/claude-bot/test", { method: "POST" }), (d) => toast(`البوت شغّال: ${String(d.name ?? "")} ${d.username ? `(@${String(d.username)})` : ""}`, "success"));
  const link = () => run("link", () => callJson("/api/telegram/claude-bot/link", { method: "POST" }), () => toast("انربط — ضيف البوت للجروب وخلّي حدا يكتب فيه ليظهر هون", "success"));
  const remove = () =>
    run("remove", () => callJson("/api/telegram/claude-bot", { method: "DELETE" }), () => {
      setTopics([]);
      setGroups([]);
      toast("انشال البوت وكل اللي انحفظ من الجروبات", "success");
    });
  async function flip(t: TopicOption, on: boolean) {
    const before = topics;
    setTopics(topics.map((x) => (x === t ? { ...x, readOn: on } : x)));
    const r = await callJson<{ topics?: TopicOption[]; groups?: GroupOption[]; error?: string }>("/api/telegram/claude-bot/read", { method: "PUT", body: { chatId: t.chatId, threadId: t.threadId, on } });
    if (!r.ok) {
      setTopics(before);
      toast(r.error ?? "ما انحفظ", "error");
    } else if (r.data?.topics) setTopics(r.data.topics);
  }
  async function approve(g: GroupOption, on: boolean) {
    const r = await callJson<{ topics?: TopicOption[]; groups?: GroupOption[]; error?: string }>("/api/telegram/claude-bot/chat", { method: "PUT", body: { chatId: g.chatId, on } });
    if (!r.ok) {
      toast(r.error ?? "ما انحفظ", "error");
      return;
    }
    if (r.data?.topics) setTopics(r.data.topics);
    if (r.data?.groups) setGroups(r.data.groups);
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(connector);
      toast("اننسخ الرابط", "success");
    } catch {
      toast("ما قدرنا ننسخ — حدّد الرابط وانسخه", "error");
    }
  }

  return (
    <div className="space-y-3">
      <Panel>
        <h2 className="text-base font-bold text-fg">كيف بتربطه</h2>
        <ol className="mt-2 space-y-1 text-base text-fg-muted">
          {STEPS.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      </Panel>

      <Panel className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-base font-bold text-fg">بوت Claude</h2>
          {bot.configured ? <Pill tone="ok">المفتاح محفوظ ••••{bot.last4}</Pill> : <Pill tone="neutral">لسا ما انحط مفتاح</Pill>}
          {bot.username ? <Pill tone="info">@{bot.username}</Pill> : null}
          {bot.linked ? <Pill tone="ok">مربوط بالموقع</Pill> : bot.configured ? <Pill tone="warn">لسا ما انربط</Pill> : null}
        </div>
        {!bot.masterKey ? <p className="text-sm text-warn">مفتاح تشفير الأسرار مش مضبوط بإعدادات الخادم — ما بنقدر نحفظ المفتاح لحد ما ينضبط.</p> : null}
        <Field label={bot.configured ? "بدّل المفتاح" : "مفتاح البوت"} hint="من BotFather. بينحفظ مشفّر وما بيرجع يظهر.">
          <Input type="password" autoComplete="off" dir="ltr" value={token} onChange={(e) => setToken(e.target.value)} placeholder="123456789:AA…" />
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => void save()} loading={busy === "save"} disabled={!token.trim() || !bot.masterKey}>
            احفظ
          </Button>
          <Button variant="secondary" onClick={() => void test()} loading={busy === "test"} disabled={!bot.configured}>
            جرّب
          </Button>
          <Button variant="secondary" onClick={() => void link()} loading={busy === "link"} disabled={!bot.configured}>
            اربط
          </Button>
          <Button variant="danger" confirm="شيل البوت وكل اللي انحفظ؟" onClick={() => void remove()} loading={busy === "remove"} disabled={!bot.configured}>
            شيل البوت
          </Button>
        </div>
      </Panel>

      <Panel className="space-y-2">
        <h2 className="text-base font-bold text-fg">رابط الموصّل لـclaude.ai</h2>
        <p className="break-all text-base text-fg" dir="ltr">
          {connector}
        </p>
        <Button variant="secondary" onClick={() => void copy()}>
          انسخ الرابط
        </Button>
      </Panel>

      <Panel className="space-y-3">
        <div>
          <h2 className="text-base font-bold text-fg">شو بيقرا Claude</h2>
          <p className="text-sm text-fg-muted">أي حدا بيقدر يضيف البوت لجروب، فكل جروب مطفي من الأصل لحد ما توافق عليه، وكل توبيك فيه مطفي كمان. اللي بتفعّله بيحفظ رسايله 30 يوم (من لحظة التفعيل، تيليجرام ما بيعطي تاريخ قديم)، والأرقام والإيميلات بتنخفي. إطفاؤه بيمحي اللي انحفظ. انتبه: أسماء وعناوين الزباين اللي بتنكتب بالجروب ما منقدر نخفيها، فلا تفعّل جروب فيه بيانات زباين.</p>
        </div>
        {groups.length === 0 ? (
          <p className="text-base text-fg-muted">لسا ما في جروبات. اربط البوت، ضيفه للجروب كأدمن، وخلّي حدا يكتب فيه.</p>
        ) : (
          groups.map((g) => (
            <div key={g.chatId}>
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-base font-semibold text-fg">{g.title}</h3>
                <Switch checked={g.approved} onCheckedChange={(on) => void approve(g, on)} label={`البوت يشتغل بجروب ${g.title}`} />
              </div>
              {g.approved ? (
                <ul className="m-0 list-none divide-y divide-border p-0">
                  {topics
                    .filter((t) => t.chatId === g.chatId)
                    .map((t) => (
                      <li key={topicId(t.chatId, t.threadId)} className="flex items-center justify-between gap-3 py-1">
                        <span className="text-base text-fg">{t.name}</span>
                        <Switch checked={t.readOn} onCheckedChange={(on) => void flip(t, on)} label={`قراءة ${t.name}`} />
                      </li>
                    ))}
                </ul>
              ) : (
                <p className="text-sm text-fg-muted">مطفي — Claude ما بيشوفه ولا بيبعتله.</p>
              )}
            </div>
          ))
        )}
      </Panel>
    </div>
  );
}
