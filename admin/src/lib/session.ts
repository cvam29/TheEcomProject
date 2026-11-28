import "server-only";
import { cookies } from "next/headers";

// Staff tokens live only in this httpOnly cookie; the browser never sees the API or its key.
const COOKIE = "admin_session";
const MAX_AGE = 14 * 24 * 60 * 60; // matches the API's refresh-token lifetime

export type Session = { accessToken: string; refreshToken: string };

export async function getSession(): Promise<Session | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  try {
    const s = JSON.parse(raw);
    return typeof s?.accessToken === "string" && typeof s?.refreshToken === "string" ? s : null;
  } catch {
    return null;
  }
}

/** Server Actions and Route Handlers only (cookies can't be written while rendering). */
export async function setSession({ accessToken, refreshToken }: Session) {
  (await cookies()).set(COOKIE, JSON.stringify({ accessToken, refreshToken }), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function clearSession() {
  (await cookies()).delete(COOKIE);
}
