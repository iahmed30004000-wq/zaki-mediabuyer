import { notFound } from "next/navigation";
import { requirePage } from "@/server/auth";
import { demoAllowed } from "@/server/demo";
import { ParityScreens } from "../parity-screens";

/** The screens the harness draws. */
const PARITY_SCREENS = ["office", "tasks", "tasks-views", "builder", "rules"];

export const dynamic = "force-dynamic";
export const metadata = { title: "مقارنة الشكل" };

/**
 * `/dev/parity/<screen>` — THE PARITY HARNESS (LEGO PARITY P6). It draws the SAME lego screens the production routes draw, with the mockup's own seed data (src/lego/fixtures) and no network, so the screenshot
 * script (scripts/parity-diff.ts) can put the site next to the mockup with identical data. A dev / test server always serves it (like every /dev/*); a production one only when the owner switched the demo on
 * (`demoAllowed`, and /dev/layout.tsx gates the whole folder the same way). Nothing links here.
 */
export default async function ParityPage(props: { params: Promise<{ screen: string }> }) {
  await requirePage("owner_only");
  const { screen } = await props.params;
  if (process.env.NODE_ENV === "production" && !(await demoAllowed()))
    notFound();
  if (!PARITY_SCREENS.includes(screen)) notFound();
  return <ParityScreens screen={screen} />;
}
