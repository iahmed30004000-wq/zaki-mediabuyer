import { readFileSync } from "node:fs";
import path from "node:path";

/** @type {import('next').NextConfig} */
/**
 * Every old address still opens, on its new home (v5, docs/rebuild/02-structure.md §5; v6 · P8, docs/rebuild-v6/02-screens.md §8): the table below is the whole of it.
 * Not permanent (307): the owner may still move things around. A request's query string is carried over. The order matters:
 * the one with a condition (`has`) comes before the plain one of the same source, and a longer address before the shorter one that would swallow it
 * (`/work/job/:key/draw` before `/work/job/:key`). tests/nav.test.ts holds this table, and tests/old-routes.test.ts keeps the code from linking to any source of it.
 *
 * LEGO PARITY · P2 (D114): `/`, `/numbers`, `/ads` and `/settings/rules` are redirects now (the last four rules): the home is «المكتب», the numbers and the ads are the two tabs of «لوحة التحكم». Only the exact roots are
 * redirected; `/ads?product=…`, `/ads?open=…` and the old `/ads?tab=…` values that have no rule of their own reach the ads tab with their query (the destination's own `tab` wins). `/tasks` is a real place, not an old address.
 *
 * The drawing board of a job (`/work/job/:key/draw`) was removed in P8 (Q4): its old address opens the steps screen of the same job. The pages a person made in the old edit mode
 * (`/p/:key`) were removed too (Q5): a board of tasks is one of the boards of the team's tasks now, so the old address opens `/tasks/team`.
 */
const tab = (value) => [{ type: "query", key: "tab", value }];

export const LEGACY_REDIRECTS = [
  // the places of v5: «الشغل» is «المهام», «التشغيل» and «المنتجات» are «الأرقام»
  { source: "/work", destination: "/tasks/all", permanent: false },
  { source: "/work/today", destination: "/tasks/day", permanent: false },
  { source: "/work/tasks", destination: "/tasks/team", permanent: false },
  { source: "/work/reports", destination: "/tasks/results", permanent: false },
  { source: "/work/reports/:id", destination: "/tasks/results/:id", permanent: false },
  { source: "/work/job/:key/draw", destination: "/tasks/:key/edit", permanent: false },
  { source: "/work/job/:key", destination: "/tasks/:key", permanent: false },
  { source: "/ops", destination: "/numbers/ops", permanent: false },
  { source: "/ops/confirm", destination: "/numbers/ops", permanent: false },
  { source: "/ops/shipping", destination: "/numbers/ops", permanent: false },
  { source: "/ops/stock", destination: "/numbers/stock", permanent: false },
  { source: "/products", destination: "/numbers/products", permanent: false },
  { source: "/products/:code", destination: "/numbers/products/:code", permanent: false },
  { source: "/ads/campaigns", destination: "/dashboard?tab=ads", permanent: false },
  // the pages of the old edit mode
  { source: "/p/:key", destination: "/tasks/team", permanent: false },
  // the addresses of v3 and v4
  { source: "/", has: tab("numbers"), destination: "/numbers/products", permanent: false },
  { source: "/workflow/:key", destination: "/tasks/:key", permanent: false },
  { source: "/workflow", destination: "/tasks/all", permanent: false },
  { source: "/done", has: tab("reports"), destination: "/tasks/results", permanent: false },
  { source: "/done", destination: "/tasks/day", permanent: false },
  { source: "/videos", has: tab("flow"), destination: "/ads/videos?view=flow", permanent: false },
  { source: "/videos", destination: "/ads/videos", permanent: false },
  { source: "/ads", has: tab("tests"), destination: "/ads/tests", permanent: false },
  { source: "/ads", has: tab("(health|safety|data|naming)"), destination: "/ads/health", permanent: false },
  { source: "/ads", has: tab("scale"), destination: "/ads/scale", permanent: false },
  { source: "/decisions", destination: "/inbox", permanent: false },
  { source: "/creatives", destination: "/ads/videos?view=flow", permanent: false },
  { source: "/reports", has: tab("(safety|data)"), destination: "/ads/health", permanent: false },
  { source: "/reports", destination: "/tasks/results", permanent: false },
  { source: "/guide", destination: "/settings/advanced/guide", permanent: false },
  { source: "/setup", destination: "/settings/connections", permanent: false },
  // LEGO PARITY · P2 (D114): the four places are المكتب · المهام · القواعد · لوحة التحكم. Only the exact roots moved; the deeper pages (`/numbers/products/:code`, `/ads/videos`, `/tasks/*`…) keep their addresses.
  // `/` and `/ads` come after every rule above that has a condition on them (`/?tab=numbers`, `/ads?tab=tests`…): the one with a condition first, then the plain one.
  { source: "/", destination: "/office", permanent: false },
  { source: "/numbers", destination: "/dashboard?tab=numbers", permanent: false },
  { source: "/ads", destination: "/dashboard?tab=ads", permanent: false },
  { source: "/settings/rules", destination: "/rules", permanent: false },
];

/**
 * Headers on every answer (v6 P0-1, N-17): the site is not framed, the browser does not guess a type, the connection stays https, and the address is not sent to other sites.
 * Kept to what cannot break a page: a full script policy waits for the look phase (Next writes inline scripts).
 */
export const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
];

/**
 * The office page's first picture (S3): the poster of the empty office. It is in the HTML, but the HTML reaches it late (the page's own markup comes first), so the answer's HEADER tells the browser to fetch it at once, as the first bytes arrive: the dark picture for
 * a browser whose theme cookie (`mb_theme`) says dark, the light one for every other. The same files as `POSTER_SRC` (src/components/ui/world/poster.ts; a test holds that they agree).
 */
/**
 * T3a: the standalone 3D engine's files (scripts/world-engine-build.mjs writes them and `public/world/engine/manifest.json` before `next build`). The answer's header asks for them too, at high priority, with the very first bytes — before the page's own
 * scripts are even known — so the engine is on its way while the document is still arriving. Same rule as `parseEngineManifest` (src/components/ui/world/engine-manifest.ts: a test holds that the two agree): only addresses under `/world/engine/`.
 * A build without the manifest (a development server) simply has no engine entries in the header.
 */
export function engineLinks(manifestText) {
  if (!manifestText) return "";
  try {
    const m = JSON.parse(manifestText);
    const ok = (a) => typeof a === "string" && /^\/world\/engine\/[A-Za-z0-9._-]+\.js$/.test(a);
    const pre = Array.isArray(m.preload) ? m.preload : [];
    if (!ok(m.entry) || !pre.every(ok)) return "";
    return [m.entry, ...pre.filter((p) => p !== m.entry)].map((href) => `<${href}>; rel=modulepreload; fetchpriority=high`).join(", ");
  } catch {
    return "";
  }
}

function readEngineManifestText() {
  // a development server runs the source: an engine file left over from an earlier build would be a stale copy of it
  if (process.env.NODE_ENV !== "production") return null;
  try {
    return readFileSync(path.join(process.cwd(), "public", "world", "engine", "manifest.json"), "utf8");
  } catch {
    return null;
  }
}

/** The two rules of `/office` (the poster by theme cookie) with the engine's links after the poster's. */
export function officePreloadRules(engineValue) {
  const poster = (file) => `</world/${file}>; rel=preload; as=image; fetchpriority=high${engineValue ? `, ${engineValue}` : ""}`;
  return [
    { source: "/office", has: [{ type: "cookie", key: "mb_theme", value: "zaki-dark" }], headers: [{ key: "Link", value: poster("poster-dark.webp") }] },
    { source: "/office", missing: [{ type: "cookie", key: "mb_theme", value: "zaki-dark" }], headers: [{ key: "Link", value: poster("poster-light.webp") }] },
  ];
}

export const POSTER_PRELOAD_RULES = officePreloadRules(engineLinks(readEngineManifestText()));

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // the site has no pictures that need Next's image optimizer (the code never uses next/image), so the optimizer endpoint is switched off
  images: { unoptimized: true },
  // Next 15+: the stable name (`instrumentation.ts` needs no flag any more); these packages are left out of the bundle
  serverExternalPackages: ["bcryptjs", "@prisma/client", "exceljs"],
  async redirects() {
    return LEGACY_REDIRECTS;
  },
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      // the models and pictures of the 3D office never change under the same name: the browser keeps them for a year (a phone's second visit costs no bytes). Uploaded pictures are not here (`/api/world/files`).
      { source: "/world/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      // D194: pictures and fonts the pages use keep for a day in the browser and a week while it checks again (the manifest an hour): the phone's second visit asks for none of them. Built files (`/_next/static`) are immutable by Next itself.
      { source: "/icons/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] },
      // D206: the icon sprite is addressed with its fingerprint (`?v=…`), so the browser keeps it for a year; it comes AFTER the general rule so its own wins (a later rule of the same header overrides an earlier one)
      { source: "/icons/lego-sprite.svg", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      { source: "/brand/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] },
      { source: "/fonts/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] },
      { source: "/manifest.webmanifest", headers: [{ key: "Cache-Control", value: "public, max-age=3600" }] },
      ...POSTER_PRELOAD_RULES,
    ];
  },
};

export default nextConfig;
