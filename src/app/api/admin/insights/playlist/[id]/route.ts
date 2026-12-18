import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getPlaylistInsightsDrilldown, parsePeriodParam } from "@/lib/services/channel-insights";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const { id } = await params;
    const url = new URL(request.url);
    const periodDays = parsePeriodParam(url.searchParams.get("period"));

    const drilldown = await getPlaylistInsightsDrilldown(id, periodDays);
    if (!drilldown) {
      return NextResponse.json(
        { detail: "Programa / playlist não encontrado." },
        { status: 404 }
      );
    }

    return NextResponse.json(drilldown);
  } catch (err: any) {
    console.error("[GET /api/admin/insights/playlist/[id]]", err);
    return NextResponse.json(
      { detail: err?.message || "Falha ao carregar detalhes da playlist." },
      { status: 500 }
    );
  }
}
