import { notFound } from "next/navigation";
import { can } from "@/core/roles";
import { currentCaller, requirePage } from "@/server/auth";
import { LegoRoot } from "@/lego/root";
import { LegoSample } from "@/lego/sample";

export const dynamic = "force-dynamic";
export const metadata = { title: "الشكل الجديد (ليغو)" };

/** The mockup's css, face and icons, in one small page to eyeball (D113). The owner only. */
export default async function DevLegoPage() {
  await requirePage("owner_only");
  const caller = await currentCaller();
  if (!caller || !can(caller.role, "owner_only")) notFound();
  return (
    <LegoRoot>
      <LegoSample />
    </LegoRoot>
  );
}
