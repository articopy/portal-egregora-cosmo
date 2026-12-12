import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const SESSION_COOKIE_NAME = "egregora_session";

// Next.js 16 Proxy: primeira camada (Defense in Depth) antes dos Route Handlers.
// A validação criptográfica de sessão e RBAC ocorre em cada Route Handler via requireAdmin/requireUser no MySQL.
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith("/api/admin")) {
    const hasSessionCookie = Boolean(request.cookies.get(SESSION_COOKIE_NAME)?.value);
    const authHeader = request.headers.get("authorization") || "";
    const hasBearer = authHeader.startsWith("Bearer ") && authHeader.length > 39;

    if (!hasSessionCookie && !hasBearer) {
      return NextResponse.json(
        { detail: "Acesso não autorizado. Sessão ausente." },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      );
    }
  }

  const response = NextResponse.next();
  if (pathname.startsWith("/api/")) {
    response.headers.set("Cache-Control", "no-store, no-cache, must-revalidate, private");
  }
  return response;
}

export const config = {
  matcher: ["/api/:path*"],
};
