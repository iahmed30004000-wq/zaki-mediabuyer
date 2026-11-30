import { notFound } from "next/navigation";
import { demoAllowed } from "@/server/demo";

/**
 * The developer sample screens (/dev/*) show INVENTED rows («عيّنة للشكل فقط»). They exist for the team's dev servers and for the owner when he
 * switched «وضع التجربة» on; on a production site with that switch off they do not exist at all (404), and nothing links to them (D115).
 */
export default async function DevLayout({ children }: { children: React.ReactNode }) {
  // a dev/test server always shows them; a production one only when the owner switched the demo on
  if (process.env.NODE_ENV === "production" && !(await demoAllowed())) notFound();
  return children;
}
