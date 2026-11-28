import { NextResponse, type NextRequest } from "next/server";

// Cheap gate only: no session cookie -> /login. Token validity and permissions are checked by the API.
export function proxy(request: NextRequest) {
  if (!request.cookies.has("admin_session")) return NextResponse.redirect(new URL("/login", request.url));
}

export const config = {
  matcher: ["/((?!login|_next/|favicon.ico|.*\\.(?:svg|png|ico)$).*)"],
};
