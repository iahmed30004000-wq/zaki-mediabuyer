import type { MetadataRoute } from "next";
import { APP_NAME, APP_TAGLINE } from "@/lib/brand";
import { themeColorOf } from "@/lib/themes/palettes";

/** Installable on the phone (spec 18.5): opens straight on «المكتب», in the «وُضوح» colours, right to left. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: APP_NAME,
    short_name: APP_NAME,
    description: `${APP_TAGLINE} — مرجع مهام كل الوكلاء، وإعلانات ميتا على حقيقة الطلبات: الأمان تلقائي، والصرف بموافقتك.`,
    start_url: "/office",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    dir: "rtl",
    lang: "ar",
    background_color: themeColorOf("zaki"),
    theme_color: themeColorOf("zaki"),
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "بانتظاري", url: "/inbox", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "آخر تقرير", url: "/tasks/results", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
