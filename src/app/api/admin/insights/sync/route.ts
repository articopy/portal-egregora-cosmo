import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { parsePeriodParam, syncInsightsData } from "@/lib/services/channel-insights";

export async function POST(request: Request) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const body = await request.json().catch(() => ({}));
    const periodDays = parsePeriodParam(body?.period || body?.periodDays || "90d");
    const condominoId = body?.condominoId ? String(body.condominoId).trim() : null;
    const force = Boolean(body?.force);

    const result = await syncInsightsData({ condominoId, periodDays, force });
    return NextResponse.json({ status: "ok", ...result });
  } catch (err: any) {
    console.error("[POST /api/admin/insights/sync]", err);
    return NextResponse.json(
      { detail: err?.message || "Falha ao sincronizar dados do YouTube." },
      { status: 500 }
    );
  }
}
