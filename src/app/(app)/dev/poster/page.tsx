import { notFound } from "next/navigation";
import { requirePage } from "@/server/auth";
import { demoAllowed } from "@/server/demo";
import { PosterStage } from "./poster-stage";

export const dynamic = "force-dynamic";
export const metadata = { title: "صورة المكتب الخفيفة" };

/**
 * `/dev/poster` — the EMPTY office, drawn by the real 3D world at its default camera, with no desks (no characters, no names, nothing of the owner's). `scripts/world-poster.ts` takes its canvas and writes public/world/poster-{light,dark}.webp.
 * Dev / test servers only: a production one answers 404 unless the owner switched the demo on, like every /dev/* page.
 */
export default async function PosterPage() {
  await requirePage("owner_only");
  if (process.env.NODE_ENV === "production" && !(await demoAllowed())) notFound();
  return <PosterStage />;
}
