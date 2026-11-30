import { notFound } from "next/navigation";
import { requirePage } from "@/server/auth";
import { demoAllowed } from "@/server/demo";
import { ParityLive } from "../parity-live";

export const dynamic = "force-dynamic";
export const metadata = { title: "مقارنة الشكل — حيّة" };

/**
 * `/dev/parity/live?seg=office|tasks|rules` — the states the 10-second video is made of (scripts/parity-video.ts): the SAME lego screens, fed a short sequence of real-shaped states by a timer that lives HERE and nowhere in src/lego.
 * Dev / test servers only: a production one answers 404 unless the owner switched the demo on, like every /dev/* page.
 */
export default async function ParityLivePage(props: { searchParams: Promise<{ seg?: string }> }) {
  await requirePage("owner_only");
  if (process.env.NODE_ENV === "production" && !(await demoAllowed())) notFound();
  const { seg } = await props.searchParams;
  if (seg !== "office" && seg !== "tasks" && seg !== "rules") notFound();
  return <ParityLive seg={seg} />;
}
