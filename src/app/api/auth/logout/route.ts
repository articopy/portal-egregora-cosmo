import { NextResponse } from "next/server";
import { buildClearSessionCookie, extractSessionToken, revokeSession } from "@/lib/auth";

export async function POST(request: Request) {
  try {
    const rawToken = extractSessionToken(request);
    await revokeSession(rawToken);
  } catch (err) {
    console.error("[Auth Logout] Erro ao revogar sessão:", err);
  }

  const response = NextResponse.json({ success: true });
  response.headers.set("Set-Cookie", buildClearSessionCookie());
  return response;
}
