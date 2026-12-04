/**
 * «بريد المالك» on the server (D193): the saved address, the sign-in's effective address, and the page's view.
 * Nothing here writes to the users table: saving the address never changes an account or its role.
 */
import { effectiveOwnerEmail, ownerEmailView, type OwnerEmailView } from "@/core/owner-email";
import { db } from "./db";
import { getSetting } from "./settings";

async function savedAddress(): Promise<string | null> {
  try {
    const v = await getSetting("owner.email");
    return typeof v === "string" ? v : null;
  } catch {
    return null; // a database that cannot answer must not stop the sign-in: the server's value counts
  }
}

/** The address the first sign-in on an empty system is held to: the site's saved one, else OWNER_EMAIL. */
export async function ownerEmailForSignIn(env: string | undefined = process.env.OWNER_EMAIL): Promise<string | null> {
  return effectiveOwnerEmail(await savedAddress(), env);
}

/** The settings card: the owner account's address (the default) is read from the users table now — the signed-in owner's own, else the oldest active owner. */
export async function loadOwnerEmailView(callerId: string | null): Promise<OwnerEmailView> {
  const [saved, mine] = await Promise.all([
    savedAddress(),
    callerId ? db.user.findFirst({ where: { id: callerId, role: "OWNER", active: true }, select: { email: true } }) : Promise.resolve(null),
  ]);
  const account = mine ?? (await db.user.findFirst({ where: { role: "OWNER", active: true }, orderBy: { createdAt: "asc" }, select: { email: true } }));
  return ownerEmailView({ saved, env: process.env.OWNER_EMAIL, account: account?.email ?? null });
}
