import { NextResponse } from "next/server";
import { buildSessionCookie, consumeMagicLinkToken, createSession } from "@/lib/auth";
import { getClientIp, rateLimit } from "@/lib/rate-limit";

export async function GET(request: Request) {
  const ip = getClientIp(request);
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin).replace(/\/+$/, "");

  if (!rateLimit(`auth-verify:${ip}`, 15, 60_000)) {
    return NextResponse.redirect(`${baseUrl}/login?error=rate_limit`);
  }

  try {
    const { searchParams } = new URL(request.url);
    const token = (searchParams.get("token") || "").trim();
    const rawNext = (searchParams.get("next") || "").trim();
    const safeNext = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "";

    if (!token) {
      return NextResponse.redirect(`${baseUrl}/login?error=invalid_link`);
    }

    const user = await consumeMagicLinkToken(token);
    if (!user) {
      return NextResponse.redirect(`${baseUrl}/login?error=expired_link`);
    }

    const sessionToken = await createSession(user.id, request);
    const defaultDest = user.role === "creator" ? "/creator/roteiros" : "/";
    const response = NextResponse.redirect(`${baseUrl}${safeNext || defaultDest}`);
    response.headers.set("Set-Cookie", buildSessionCookie(sessionToken));
    return response;
  } catch (err) {
    console.error("[Auth Verify] Erro:", err);
    return NextResponse.redirect(`${baseUrl}/login?error=server_error`);
  }
}
