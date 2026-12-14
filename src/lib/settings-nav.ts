/**
 * THE SETTINGS MAP (docs/rebuild/02-structure.md §3.7, plus «الإشعارات» from v6 · P7): seven pages, and «متقدّم» holds seven more. The long page of v1–v4 is gone; its old `#anchors` are sent to the
 * new address by the browser (a hash never reaches the server), and `/settings#guide` etc. that older alerts and messages stored keep working.
 */
export interface SettingsPage {
  href: string;
  title: string;
  /** one line under the title in the list */
  line: string;
  /** T11 · D184: this page is «عام» — for every country at once, not for the one chosen in the header (connections, team, the Telegram topics, countries and stores) */
  general?: true;
}

export const SETTINGS_PAGES: readonly SettingsPage[] = [
  { href: "/settings/connections", title: "الربط", line: "جاهزية الربط، ربط Claude والاستوديو، الكتابة على ميتا", general: true },
  { href: "/settings/team", title: "الفريق والصلاحيات", line: "الناس وأدوارهم، دليل الفريق، توكنات الوكلاء، مين بيقدر شو", general: true },
  { href: "/rules", title: "القواعد", line: "السقوف، أسعار الصرف، مستوى كل حساب، أحكام الحملات، الأوامر السارية" },
  { href: "/settings/products", title: "المنتجات", line: "الأسعار والتكاليف ونقطة التعادل، الصفحات، صفحات الهبوط" },
  { href: "/settings/notifications", title: "الإشعارات", line: "شو بيرنّ على جوالك وشو بالجرس، أجهزتك، وصاحي ونايم، وتوبيكات تيليجرام", general: true },
  { href: "/settings/look", title: "المظهر", line: "فاتح أو داكن" },
  { href: "/settings/advanced", title: "متقدّم", line: "التخصيص، الأتمتة والجدولة، الإدخال اليدوي، السجل، الدليل" },
];

export const ADVANCED_PAGES: readonly SettingsPage[] = [
  { href: "/settings/advanced/customize", title: "التخصيص", line: "لوحات مهام الفريق، حقول بطاقاتها، المحذوفات" },
  { href: "/settings/advanced/results", title: "أنواع النتائج ومصادرها", line: "سمّي ورتّب وخبّي وادمج أنواع النتائج، ومصادر كل مهمة" },
  { href: "/settings/advanced/lines", title: "خطوط العمل", line: "اكتب خطوطك (تصنيع، تداول …) واربط كل مهمة بخط" },
  { href: "/settings/advanced/places", title: "البلدان والمتاجر", line: "البلدان اللي بنشتغل فيها، متجر كل بلد، وصفحة كل متجر", general: true },
  { href: "/settings/advanced/telegram", title: "تيليجرام", line: "بوت Claude: مفتاحه، ربطه، وأي توبيكات بيقراها Claude", general: true },
  { href: "/settings/advanced/automation", title: "الأتمتة والجدولة", line: "n8n، تنفيذ الخطوات من الموقع، الجدولة" },
  { href: "/settings/advanced/manual", title: "الإدخال اليدوي", line: "لصق الأرقام، الاستيراد، التصدير" },
  { href: "/settings/advanced/log", title: "السجل", line: "مين عمل شو ومتى: ناس، قواعد، وكلاء، النظام" },
  { href: "/settings/advanced/guide", title: "الدليل", line: "الأماكن، الأسئلة اللي بتتكرر، وكل رقم من وين" },
];

/**
 * T11 · D184: the settings home in two groups. «عام» is what is for every country together (connections, team, the Telegram topics under the notifications, countries and stores): the country in the header changes nothing there.
 * The rest follows its own thing (the rules follow the country, the products their market, the look is yours). Countries and stores live under «متقدّم» and are also listed in the general group, so there is no new place and no third level.
 */
export function settingsGroups(pages: readonly SettingsPage[] = SETTINGS_PAGES, advanced: readonly SettingsPage[] = ADVANCED_PAGES): { general: SettingsPage[]; rest: SettingsPage[] } {
  const general = [...pages.filter((p) => p.general), ...advanced.filter((p) => p.general)];
  return { general, rest: pages.filter((p) => !p.general) };
}

/** Is this settings address one that is «عام»? (what the strip under the header says on it) */
export const isGeneralSettings = (path: string): boolean => [...SETTINGS_PAGES, ...ADVANCED_PAGES].some((p) => p.general && p.href === path.replace(/\/$/, ""));

/** The title of any settings address, for the line under the header. */
export function settingsTitle(path: string): string | null {
  const all = [...SETTINGS_PAGES, ...ADVANCED_PAGES];
  return all.find((p) => p.href === path)?.title ?? null;
}

/** Where the parent of a settings address is (for «← رجوع»); the list has none. */
export function settingsParent(path: string): { href: string; title: string } | null {
  if (path === "/settings") return null;
  if (path.startsWith("/settings/advanced/")) return { href: "/settings/advanced", title: "متقدّم" };
  return { href: "/settings", title: "الإعدادات" };
}

/** The old `#anchors` of the long page → the page that holds the editor now. */
export const SETTINGS_HASH: Readonly<Record<string, string>> = {
  setup: "/settings/connections",
  connections: "/settings/connections",
  readiness: "/settings/connections",
  money: "/rules",
  rules: "/rules",
  "campaign-rules": "/rules",
  mode: "/settings/notifications",
  orders: "/rules",
  products: "/settings/products",
  agents: "/settings/team",
  team: "/settings/team",
  import: "/settings/advanced/manual",
  guide: "/settings/advanced/guide",
  look: "/settings/look",
};

/** The address an old `/settings#hash` means, or null when it is not one of the old anchors. */
export const settingsFromHash = (hash: string): string | null => SETTINGS_HASH[hash.replace(/^#/, "")] ?? null;
