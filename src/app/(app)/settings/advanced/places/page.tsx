import { PlacesPanel } from "@/components/settings/places-panel";
import { Panel } from "@/components/mb/section";
import { DEFAULT_COUNTRIES } from "@/core/places";
import { isDemo } from "@/core/readiness";
import { can } from "@/core/roles";
import { currentCaller, requirePage } from "@/server/auth";
import { loadPlaces } from "@/server/places";

export const metadata = { title: "البلدان والمتاجر" };
export const dynamic = "force-dynamic";

/** الإعدادات ← متقدّم ← البلدان والمتاجر (T10 · D173): البلدان اللي بنشتغل فيها، متجر كل بلد، وصفحة كل متجر. كلها بيانات بتتعبّى هون، مش بالكود. */
export default async function PlacesPage() {
  await requirePage("settings.view");
  const me = await currentCaller();
  if (!me) return null;
  const demo = isDemo(process.env) || me.demo;
  const owner = !demo && can(me.role, "owner_only");
  if (demo) return <PlacesPanel countries={[...DEFAULT_COUNTRIES]} stores={[]} pages={[]} readOnly />;
  const book = await loadPlaces();
  return (
    <div className="space-y-3">
      {owner ? null : <Panel className="text-base text-fg-muted">هاي الصفحة للمالك بس للتعديل، وإنت بتشوفها للقراءة.</Panel>}
      <PlacesPanel countries={book.countries} stores={book.stores} pages={book.pages} readOnly={!owner} />
    </div>
  );
}
