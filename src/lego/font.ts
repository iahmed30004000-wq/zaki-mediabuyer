/**
 * The mockup's face, for `.lego` only: Baloo Bhaijaan 2 (weights 400..800, one variable file). `next/font` fetches it at build time like Changa and IBM Plex do and serves it
 * from the site. Only the CSS variable `--font-baloo` is used: `.lego{--font:var(--font-baloo),"Baloo Bhaijaan 2",…}` (scripts/lego-css.ts) — the site's own fonts are untouched.
 */
import { Baloo_Bhaijaan_2 } from "next/font/google";

export const baloo = Baloo_Bhaijaan_2({
  subsets: ["arabic", "latin"],
  display: "swap",
  variable: "--font-baloo",
});
