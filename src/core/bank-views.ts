/** The seven ways to look at the bank's videos (D347, the owner's 21:48 and 22:04 orders): one switch, remembered per person on his own device. */
export const BANK_VIEWS = ["big", "small", "gallery", "list", "table", "board", "wheel"] as const;
export type BankView = (typeof BANK_VIEWS)[number];
export const BANK_VIEW_AR: Record<BankView, string> = { big: "بطاقات كبيرة", small: "بطاقات صغيرة", gallery: "معرض", list: "قائمة", table: "جدول", board: "لوحة حسب الحكم", wheel: "عجل دوّار" };
export const BANK_VIEW_KEY = "bank.view";
export const isBankView = (v: unknown): v is BankView => typeof v === "string" && (BANK_VIEWS as readonly string[]).includes(v);
export const viewOf = (saved: string | null): BankView => (isBankView(saved) ? saved : "list");
