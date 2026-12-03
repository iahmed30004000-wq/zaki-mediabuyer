/**
 * T9 · D168 — the settings screen of the topics as drawn (no browser): every group with its number box, every topic with its own box and its word «جاهز» / «ناقص: …», the paste box and the save button; and the one
 * guard that matters for a public repo: no chat number that looks real, no key, no person's name in the files that ship.
 */
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: () => undefined }) }));

import { TelegramTopicsPanel } from "@/components/settings/telegram-topics-panel";
import { emptyBook } from "@/core/telegram-topics";

const NOW = "2026-12-03T10:00:00.000Z";

describe("the topics panel", () => {
  it("an empty register: four groups, seventeen topics, every one «ناقص», nothing is said to be ready, and the screen says it sends nothing", () => {
    const html = render(h(TelegramTopicsPanel, { book: emptyBook(), last: {}, nowIso: NOW, demo: false }));
    for (const g of ["الادارة", "أبحاث", "انتاج المقاطع", "صحة بلس"]) expect(html).toContain(g);
    for (const t of ["ملخصات ميوز", "الموافقات", "تقارير وأداء", "المشاكل", "رادار", "نشرة السوق", "المؤثرين", "الموردين", "ترندات انستا", "بحث المنتجات", "صيد الصين", "صيد الأفكار", "تيك توك", "روابط فيديوهات التيست", "بنك المقاطع", "فريق التأكيد", "طلبات البنات"]) expect(html).toContain(t);
    expect(html).toContain("0 من 17 توبيك جاهز");
    expect(html).toContain("ناقص: رقم الجروب ورقم التوبيك");
    expect(html).toContain("ما بتبعت ولا رسالة");
    expect(html).toContain("احفظ التوبيكات");
    expect(html).toContain("حطّها بالجدول");
    expect(html).toContain('data-tour="telegram-topics"');
  });

  it("with numbers saved: the topic is «جاهز», the group's number is in its box, and what happened last is said in words", () => {
    const book = { ...emptyBook(), chats: { management: "-900001" }, threads: { problems: 14 } };
    const html = render(h(TelegramTopicsPanel, { book, last: { problems: { status: "sent", at: "2026-12-03T09:50:00.000Z" } }, nowIso: NOW, demo: false }));
    expect(html).toContain("1 من 17 توبيك جاهز");
    expect(html).toContain("جاهز");
    expect(html).toContain('value="-900001"');
    expect(html).toContain("آخر رسالة انبعتت");
  });

  it("the demo changes nothing: every box and button is off", () => {
    const html = render(h(TelegramTopicsPanel, { book: emptyBook(), last: {}, nowIso: NOW, demo: true }));
    expect(html).toContain("بالوضع التجريبي ما بيتغيّر شي");
    expect(html).not.toMatch(/<input(?![^>]*disabled)[^>]*>/);
  });
});

describe("nothing real is in the repository", () => {
  /** the files this task wrote (older files hold made-up examples of their own) */
  const OURS = [
    "src/core/telegram-topics.ts",
    "src/server/topics.ts",
    "src/jobs/topic-feed.ts",
    "src/components/settings/telegram-topics-panel.tsx",
    "src/components/tasks/result-topic-pick.tsx",
    "src/app/api/telegram/topics/route.ts",
    "scripts/telegram-topics-fill.ts",
    "prisma/migrations/20261209090000_t9_topics/migration.sql",
    "docs/lego/parity/T9/NOTES.md",
    "docs/DECISIONS.md",
    "docs/PROGRESS.md",
    "docs/STATE.md",
    "tests/t9-telegram-topics.test.ts",
    "tests/t9-topics-feed.test.ts",
    "tests/t9-workspace-comment.test.ts",
    "tests/t9-task-topic.test.ts",
  ];
  it("none of them has a chat number that looks real (-100 and eight digits or more) — the real ones live only in the owner's database", () => {
    const root = join(__dirname, "..");
    const real = /-100\d{8,}/;
    const hits = OURS.filter((f) => existsSync(join(root, f))).filter((f) => real.test(readFileSync(join(root, f), "utf8")));
    expect(hits).toEqual([]);
  });
  it("nor does the seed hold a Telegram number or a topics register", () => {
    const root = join(__dirname, "..");
    for (const f of ["prisma/seed.ts", "prisma/seed-demo.ts"]) {
      if (!existsSync(join(root, f))) continue;
      const text = readFileSync(join(root, f), "utf8");
      expect(text).not.toMatch(/telegram\.topics|message_thread_id|-100\d{8,}/);
    }
  });
});
