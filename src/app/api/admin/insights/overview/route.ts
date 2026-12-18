import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getInsightsOverview, parsePeriodParam } from "@/lib/services/channel-insights";

export async function GET(request: Request) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const url = new URL(request.url);
    const periodDays = parsePeriodParam(url.searchParams.get("period"));
    const overview = await getInsightsOverview(periodDays);
    return NextResponse.json(overview);
  } catch (err: any) {
    console.error("[GET /api/admin/insights/overview]", err);
    return NextResponse.json(
      { detail: err?.message || "Falha ao carregar overview de insights do canal." },
      { status: 500 }
    );
  }
}
