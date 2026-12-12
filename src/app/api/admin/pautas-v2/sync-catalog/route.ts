import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { syncCreatorYoutubeCatalog } from "@/lib/agents/skills/skill1-metrics-dedup";
import { rateLimit } from "@/lib/rate-limit";

export async function POST(request: Request) {
  const { user, error } = await requireAdmin(request);
  if (error || !user) return error!;

  if (!rateLimit(`pautas-v2-sync:${user.id}`, 15, 60_000)) {
    return NextResponse.json({ detail: "Muitas sincronizações em sequência. Aguarde alguns segundos." }, { status: 429 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const condominoId = String(body?.condominoId || "").trim();
    const maxNewEmbeddings = Math.max(5, Math.min(80, Number(body?.maxNewEmbeddings || 40)));

    if (!condominoId) {
      return NextResponse.json({ detail: "condominoId é obrigatório (1 criador por chamada)." }, { status: 400 });
    }

    const result = await syncCreatorYoutubeCatalog(condominoId, maxNewEmbeddings);
    return NextResponse.json({ status: "ok", ...result });
  } catch (err: any) {
    console.error("[POST /api/admin/pautas-v2/sync-catalog]", err);
    return NextResponse.json({ detail: err.message || "Falha ao sincronizar catálogo do YouTube." }, { status: 500 });
  }
}
