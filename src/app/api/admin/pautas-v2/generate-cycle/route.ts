import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { queryOne } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { runSkill1MetricsDedup, syncCreatorYoutubeCatalog } from "@/lib/agents/skills/skill1-metrics-dedup";
import { runSkill2GenerateMonthlyGrid } from "@/lib/agents/skills/skill2-curadoria-triagem";

function defaultCompetencia(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export async function POST(request: Request) {
  const { user, error } = await requireAdmin(request);
  if (error || !user) return error!;

  if (!rateLimit(`pautas-v2-gen:${user.id}`, 10, 60_000)) {
    return NextResponse.json({ detail: "Limite de gerações por minuto atingido." }, { status: 429 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const condominoId = String(body?.condominoId || "").trim();
    const competencia = String(body?.competencia || defaultCompetencia()).trim();
    const syncFirst = Boolean(body?.syncFirst);

    if (!condominoId) {
      return NextResponse.json(
        { detail: "condominoId é obrigatório. Processe 1 criador por requisição para respeitar limites do servidor." },
        { status: 400 }
      );
    }

    if (!/^\d{4}-\d{2}$/.test(competencia)) {
      return NextResponse.json({ detail: "competencia deve estar no formato YYYY-MM." }, { status: 400 });
    }

    let syncResult = null;
    const catCount = await queryOne<any>(
      `SELECT COUNT(*) AS cnt FROM youtube_videos_catalog WHERE condomino_id = ?`,
      [condominoId]
    );
    if (syncFirst || Number(catCount?.cnt || 0) === 0) {
      try {
        syncResult = await syncCreatorYoutubeCatalog(condominoId, 30);
      } catch (syncErr: any) {
        console.warn("[generate-cycle] Aviso ao sincronizar catálogo YouTube:", syncErr.message);
      }
    }

    // Etapa A: Skill 1 (Métricas YouTube & Anti-Duplicidade)
    const skill1 = await runSkill1MetricsDedup({
      condominoId,
      competencia,
    });

    // Etapa B: Skill 2 (Curadoria Grade 4 Longos + 12 Shorts + dedup)
    const skill2 = await runSkill2GenerateMonthlyGrid({
      condominoId,
      competencia,
      createdByEmail: user.email,
      dna: skill1.dna,
      skill1Report: skill1.output,
      availableLongVideos: skill1.availableLongVideos,
    });

    return NextResponse.json({
      status: "ok",
      syncResult,
      skill1: {
        runId: skill1.runId,
        model: skill1.model,
        channel_health_summary: skill1.output.channel_health_summary,
        blocked_count: skill1.output.blocked_topics_or_angles.length,
      },
      cycle: skill2,
    });
  } catch (err: any) {
    console.error("[POST /api/admin/pautas-v2/generate-cycle]", err);
    return NextResponse.json({ detail: err.message || "Falha ao gerar ciclo mensal de pautas." }, { status: 500 });
  }
}
