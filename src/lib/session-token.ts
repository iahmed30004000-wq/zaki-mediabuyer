/**
 * The session cookie: a signed JWT (HS256, AUTH_SECRET) with the person, their role and their session version.
 * Edge-safe (jose only), so the middleware can read it too. Bumping User.sessionVer signs every session out.
 */
import { SignJWT, jwtVerify } from "jose";
import type { RoleKey } from "@/core/roles";

export const SESSION_COOKIE = "mb_session";
export const SESSION_DAYS = 14;
/** D337: the cookie of a program signed in through the browser lives longer (the program renews it), and it is ended from «الأجهزة», not by time. */
export const APP_SESSION_DAYS = 90;

export interface Session {
  sub: string;
  role: RoleKey;
  ver: number;
  /** D337: the id of the program (`AppDevice`) this cookie belongs to; a browser cookie has none */
  dev?: string;
}

function secret(): Uint8Array {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error("AUTH_SECRET must be at least 32 characters");
  return new TextEncoder().encode(s);
}

export async function signSession(s: Session): Promise<string> {
  const days = s.dev ? APP_SESSION_DAYS : SESSION_DAYS;
  return new SignJWT({ role: s.role, ver: s.ver, ...(s.dev ? { dev: s.dev } : {}) }).setProtectedHeader({ alg: "HS256" }).setSubject(s.sub).setIssuedAt().setExpirationTime(`${days}d`).sign(secret());
}

export async function readSession(token: string | undefined): Promise<Session | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    if (!payload.sub || typeof payload.role !== "string" || typeof payload.ver !== "number") return null;
    return { sub: payload.sub, role: payload.role as RoleKey, ver: payload.ver, ...(typeof payload.dev === "string" ? { dev: payload.dev } : {}) };
  } catch {
    return null;
  }
}

/** Login is required, except on a local development machine that explicitly turns it off (AUTH_REQUIRED=0). Never in production. */
export function authRequired(): boolean {
  return !(process.env.AUTH_REQUIRED === "0" && process.env.NODE_ENV !== "production");
}
