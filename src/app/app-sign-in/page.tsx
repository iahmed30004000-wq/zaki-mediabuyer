import { DoorCard } from "@/components/shell/door-card";
import { AppSignInConsent } from "@/components/app-sign-in-consent";
import { readAppSignInAsk } from "@/lib/app-sign-in";
import { currentCaller } from "@/server/auth";
import { db } from "@/server/db";
import { redirect } from "next/navigation";

export const metadata = { title: "ادخل من المتصفح" };
export const dynamic = "force-dynamic";

/**
 * «ادخل من المتصفح» (D337): the page the desktop program opens in the default browser. Nobody signed in goes through the ordinary sign-in (the middleware keeps `?next=`) and comes back here;
 * a person who is signed in sees one question — «افتح البرنامج» — and the site hands the program a one-time code through the program's own loopback address.
 * The ask is read here (an incomplete one is a plain sentence, never a form), and again by the door that mints the code.
 */
export default async function AppSignInPage({ searchParams: searchParamsP }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParamsP;
  const pick = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const me = await currentCaller();
  if (!me) {
    const qs = new URLSearchParams();
    for (const k of ["challenge", "redirect", "state", "client"]) {
      const v = pick(k);
      if (v) qs.set(k, v);
    }
    redirect(`/login?next=${encodeURIComponent(`/app-sign-in?${qs.toString()}`)}`);
  }
  const user = me.demo ? null : await db.user.findUnique({ where: { id: me.id }, select: { name: true } });
  const ask = me.demo ? null : readAppSignInAsk({ challenge: pick("challenge"), redirect: pick("redirect"), state: pick("state"), client: pick("client") });
  return (
    <DoorCard>
      <AppSignInConsent name={user?.name ?? null} ask={ask} demo={me.demo} />
    </DoorCard>
  );
}
