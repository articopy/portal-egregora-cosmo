import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getInsightsActionQueue, parsePeriodParam } from "@/lib/services/channel-insights";

export async function GET(request: Request) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const url = new URL(request.url);
    const periodDays = parsePeriodParam(url.searchParams.get("period"));
    const tag = url.searchParams.get("tag") || "ALL";
    const condominoId = url.searchParams.get("condominoId") || null;

    const queue = await getInsightsActionQueue({ periodDays, tag, condominoId });
    return NextResponse.json(queue);
  } catch (err: any) {
    console.error("[GET /api/admin/insights/action-queue]", err);
    return NextResponse.json(
      { detail: err?.message || "Falha ao carregar fila de ações da produção." },
      { status: 500 }
    );
  }
}
