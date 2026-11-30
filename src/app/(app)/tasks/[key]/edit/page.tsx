import { redirect } from "next/navigation";
import { requirePage } from "@/server/auth";

export const dynamic = "force-dynamic";

/** «تعديل الخطوات» is the task's own page since LEGO PARITY · P3-2 (the builder like the mockup, editable for the owner, read only for the rest); the old address leads there. */
export default async function TaskEditPage({ params: paramsP }: { params: Promise<{ key: string }> }) {
  await requirePage("work.view");
  const params = await paramsP;
  redirect(`/tasks/${encodeURIComponent(decodeURIComponent(params.key))}`);
}
