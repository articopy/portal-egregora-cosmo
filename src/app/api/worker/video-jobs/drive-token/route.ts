import { NextResponse } from "next/server";
import { requireVideoWorkerAuth } from "@/lib/worker-auth";
import { getValidGoogleDriveOAuthAccessToken } from "@/lib/services/youtube-analytics";

/**
 * GET /api/worker/video-jobs/drive-token
 * Entrega um access token OAuth 2.0 recém-validado/renovado (min 45 min de vida)
 * para o video-worker usar imediatamente antes do upload no Google Drive.
 */
export async function GET(request: Request) {
  const { error } = requireVideoWorkerAuth(request);
  if (error) return error;

  try {
    const token = await getValidGoogleDriveOAuthAccessToken(45 * 60_000);
    return NextResponse.json({ access_token: token });
  } catch (err: any) {
    console.error("[GET /api/worker/video-jobs/drive-token]", err);
    return NextResponse.json(
      { detail: err.message || "Falha ao renovar token OAuth do Google Drive." },
      { status: 500 }
    );
  }
}
