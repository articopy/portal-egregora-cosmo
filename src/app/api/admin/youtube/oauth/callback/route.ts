import { NextResponse } from "next/server";
import { parseCookieHeader, requireAdmin } from "@/lib/auth";
import { exchangeGoogleOAuthCode } from "@/lib/services/youtube-analytics";

export async function GET(request: Request) {
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin).replace(/\/+$/, "");
  const { user, error } = await requireAdmin(request);
  if (error || !user) {
    return NextResponse.redirect(`${baseUrl}/login?next=/gestao-pautas`);
  }

  try {
    const url = new URL(request.url);
    const oauthErr = url.searchParams.get("error");
    if (oauthErr) {
      return NextResponse.redirect(
        `${baseUrl}/gestao-pautas?tab=agentes&yt_oauth_error=${encodeURIComponent(oauthErr)}`
      );
    }

    const code = (url.searchParams.get("code") || "").trim();
    const state = (url.searchParams.get("state") || "").trim();
    const expectedState = parseCookieHeader(request.headers.get("cookie"), "egregora_yt_oauth_state");

    if (!code || !state || !expectedState || state !== expectedState) {
      return NextResponse.redirect(
        `${baseUrl}/gestao-pautas?tab=agentes&yt_oauth_error=${encodeURIComponent("Estado OAuth inválido ou expirado.")}`
      );
    }

    const result = await exchangeGoogleOAuthCode({
      code,
      connectedByEmail: user.email,
      requestOrigin: url.origin,
    });

    const response = NextResponse.redirect(
      `${baseUrl}/gestao-pautas?tab=agentes&yt_oauth=connected&channel=${encodeURIComponent(
        result.channelTitle || result.channelId || "Cosmo Alma TV"
      )}`
    );
    response.headers.set("Set-Cookie", "egregora_yt_oauth_state=; Path=/; HttpOnly; Max-Age=0");
    return response;
  } catch (err: any) {
    console.error("[GET /api/admin/youtube/oauth/callback]", err);
    return NextResponse.redirect(
      `${baseUrl}/gestao-pautas?tab=agentes&yt_oauth_error=${encodeURIComponent(
        err.message || "Falha ao concluir conexão OAuth."
      )}`
    );
  }
}
