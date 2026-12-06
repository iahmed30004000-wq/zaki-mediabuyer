import { APP_NAME } from "@/lib/brand";

/**
 * The Arabic strings the shared UI parts (dialog, toast, theme picker, door) ask for by key.
 * Screens of the Media Buyer write their Arabic inline: one language, one product — a dictionary
 * only earns its place where a component is shared.
 */
export const AR: Record<string, string> = {
  "app.name": APP_NAME,
  "common.loading": "عم يحمّل…",
  "ui.close": "سكّر",
  "ui.toast_close": "سكّر التنبيه",
  "theme.picker": "المظهر",
  "theme.picker_hint": "بيتغيّر فوراً وبيتذكّره هالجهاز.",
  "theme.zaki": "فاتح",
  "theme.zaki.mood": "ورق أبيض وحبر كحلي وخط ذهبي. للنهار.",
  "theme.zaki-dark": "داكن",
  "theme.zaki-dark.mood": "نفس الشكل على خلفية ليلية، والذهبي هو الأساسي. للمسا.",
  "theme.kind_light": "فاتح",
  "theme.kind_dark": "داكن",
};
