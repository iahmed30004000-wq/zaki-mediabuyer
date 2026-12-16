import { NextResponse } from "next/server";
import { audit } from "@/server/audit";
import { revokeAppDevice } from "@/server/app-sign-in";
import { errorResponse, HttpError, requireSignedIn } from "@/server/auth";

export const dynamic = "force-dynamic";

/** DELETE: «سحب» — ends one of the person's own programs. From then on its cookie is refused and never revived; the person signs in again on it to bring it back. */
export async function DELETE(_req: Request, { params: paramsP }: { params: Promise<{ id: string }> }) {
  try {
    const me = await requireSignedIn();
    if (me.demo) throw new HttpError(400, "الموقع بلا تسجيل دخول");
    const { id } = await paramsP;
    if (!/^[A-Za-z0-9_-]{10,40}$/.test(id)) throw new HttpError(404, "الجهاز مش موجود");
    if (!(await revokeAppDevice(me.id, id))) throw new HttpError(404, "الجهاز مش موجود أو انسحب قبل");
    await audit({ type: "user", id: me.id }, "auth.app_device_revoked", { type: "app_device", id });
    return NextResponse.json({ ok: true }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
