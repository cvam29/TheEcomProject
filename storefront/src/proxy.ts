import { NextResponse, type NextRequest } from "next/server";
import { parseSession, refreshSession, SESSION_COOKIE, sessionCookie, type Session } from "@/lib/session";

/** Pages under /account that an email link opens without a session (SF5). */
const OPEN = ["/account/confirm", "/account/reset", "/account/forgot"];
const under = (path: string, base: string) => path === base || path.startsWith(`${base}/`);
/** Where a page that got a 401 sends the shopper, and where a session would send them straight back. */
const SIGN_IN = ["/login", "/register"];

/**
 * Spec §7.4: keeps the customer's session alive and guards /account.
 * - An access token within a minute of expiring is refreshed, and the new cookie goes both to the browser and to
 *   this request's render, so the page already uses it. So is any session on /login and /register: a page whose API
 *   call got a 401 (a token refused before its expiry) sends the shopper there, and those pages send a signed-in
 *   shopper straight back, so the session must be proved first. A refresh the API refuses (a dead or made-up refresh
 *   token) clears the session; one that can't reach the API (network, 5xx, 429) keeps it for the next request.
 * - A cookie that isn't a session is dropped.
 * - /account/* without a session goes to /login?next=<path>, except the pages email links open.
 */
export async function proxy(req: NextRequest) {
  const raw = req.cookies.get(SESSION_COOKIE)?.value;
  let session = parseSession(raw);
  let write: Session | null | undefined = raw && !session ? null : undefined; // a Session to set, null to delete
  const path = req.nextUrl.pathname;
  if (session && (session.expiresAt - Date.now() < 60_000 || SIGN_IN.includes(path))) {
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || req.headers.get("x-real-ip");
    const fresh = await refreshSession(session.refreshToken, ip);
    if (fresh !== undefined) session = write = fresh;
  }

  let res: NextResponse;
  if (!session && under(path, "/account") && !OPEN.some((p) => under(path, p))) {
    const login = new URL("/login", req.url);
    login.searchParams.set("next", path + req.nextUrl.search);
    res = NextResponse.redirect(login, req.method === "GET" || req.method === "HEAD" ? 307 : 303); // 303: a Server Action POST is not replayed to /login
  } else if (write === undefined) return NextResponse.next();
  else {
    if (write) req.cookies.set(SESSION_COOKIE, JSON.stringify(write));
    else req.cookies.delete(SESSION_COOKIE);
    res = NextResponse.next({ request: { headers: req.headers } });
  }
  if (write) res.cookies.set(SESSION_COOKIE, JSON.stringify(write), sessionCookie);
  else if (write === null) res.cookies.delete(SESSION_COOKIE);
  return res;
}

export const config = {
  // Every page, Server Action and Route Handler; not the build's static files.
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
