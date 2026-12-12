import crypto from "crypto";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { buildGoogleOAuthConsentUrl } from "@/lib/services/youtube-analytics";

export async function GET(request: Request) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const origin = new URL(request.url).origin;
    const state = crypto.randomBytes(24).toString("hex");
    const consentUrl = buildGoogleOAuthConsentUrl(state, origin);

    const response = NextResponse.redirect(consentUrl);
    const isProd = process.env.NODE_ENV === "production";
    response.headers.set(
      "Set-Cookie",
      [
        `egregora_yt_oauth_state=${state}`,
        "Path=/",
        "HttpOnly",
        "SameSite=Lax",
        "Max-Age=600",
        isProd ? "Secure" : "",
      ]
        .filter(Boolean)
        .join("; ")
    );
    return response;
  } catch (err: any) {
    const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin).replace(/\/+$/, "");
    return NextResponse.redirect(
      `${baseUrl}/gestao-pautas?tab=agentes&yt_oauth_error=${encodeURIComponent(err.message || "config_missing")}`
    );
  }
}
