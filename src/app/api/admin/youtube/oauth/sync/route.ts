import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { syncYoutubeAnalyticsMetrics } from "@/lib/services/youtube-analytics";

export async function POST(request: Request) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const body = await request.json().catch(() => ({}));
    const condominoId = body?.condominoId ? String(body.condominoId).trim() : null;
    const periodDays = Number(body?.periodDays || 90);

    const result = await syncYoutubeAnalyticsMetrics({ condominoId, periodDays });
    return NextResponse.json({ status: "ok", ...result });
  } catch (err: any) {
    console.error("[POST /api/admin/youtube/oauth/sync]", err);
    return NextResponse.json(
      { detail: err.message || "Falha ao sincronizar YouTube Analytics." },
      { status: 500 }
    );
  }
}
