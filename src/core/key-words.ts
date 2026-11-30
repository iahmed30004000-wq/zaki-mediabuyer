/**
 * A SETTING SAID IN ARABIC (audit fix A9, D121) — pure. A screen never shows the owner a variable's name: a value with a box on the site is called by that
 * box, the others by what they are.
 */
import { fieldOf } from "./connections";

const WORDS: Record<string, string> = {
  ANTHROPIC_API_KEY: "مفتاح Claude",
  CLAUDE_API_KEY: "مفتاح Claude",
  "PRIVACY_MODE=off": "السماح للموديل الخارجي (وضع الخصوصية)",
  OMS_API_TOKEN: "توكن نظام الطلبات",
  META_SYSTEM_USER_TOKEN: "توكن ميتا",
  META_WRITE_MODE: "وضع الكتابة على ميتا",
  "META_WRITE_MODE=live": "وضع الكتابة الحقيقية على ميتا",
  META_LIVE_VERIFIED: "تأكيد التجربة على ميتا",
  "META_LIVE_VERIFIED=1": "تأكيدك إن التجربة على ميتا نجحت",
  N8N_BASE_URL: "عنوان n8n",
  N8N_WEBHOOK_SECRET: "سرّ n8n",
  N8N_API_KEY: "مفتاح n8n",
  TELEGRAM_BOT_TOKEN: "مفتاح بوت تيليجرام",
  TELEGRAM_OWNER_CHAT_ID: "رقم محادثة المالك",
  TELEGRAM_WEBHOOK_SECRET: "سرّ استقبال تيليجرام",
  DATABASE_URL: "عنوان القاعدة",
  AUTH_SECRET: "سر الجلسات",
  ENCRYPTION_KEY: "مفتاح التشفير",
  SECRETS_MASTER_KEY: "مفتاح تشفير الأسرار",
  OWNER_EMAIL: "بريد المالك",
  APP_URL: "عنوان الموقع",
  STORAGE_DIR: "مجلد التخزين",
};

/** «A» or «A أو B» (a group of alternatives) in words the owner reads. */
export function keyWords(name: string): string {
  const words = name.split(" أو ").map((n) => {
    const key = n.replace(/\s*\(.*\)$/, "").trim();
    return WORDS[key] ?? fieldOf(key)?.label ?? WORDS[key.split("=")[0]!] ?? "إعداد بالخادم";
  });
  return [...new Set(words)].join(" أو ");
}
