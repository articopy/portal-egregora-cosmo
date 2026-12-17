import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { execute, newId, queryOne, toMysqlDatetime } from "@/lib/db";
import { checkSemanticDuplicity } from "@/lib/agents/dedup";

/**
 * Permite à Gestão/Produção adicionar uma pauta manualmente em um slot específico do Calendário Mensal
 * (1 Longo ou 1 Short em determinada Semana 1..4), rodando automaticamente a checagem anti-duplicidade.
 */
export async function POST(request: Request) {
  const { user, error } = await requireAdmin(request);
  if (error || !user) return error!;

  try {
    const body = await request.json().catch(() => ({}));
    const condominoId = String(body?.condominoId || "").trim();
    const competencia = String(body?.competencia || "").trim();
    const formato = body?.formato === "short_12_month" ? "short_12_month" : "long_4_month";
    const semana = Math.max(1, Math.min(4, Number(body?.semana || 1)));
    const titulo = String(body?.titulo || "").trim();
    const sinopse = String(body?.sinopse || "").trim();
    const ganchoInicial = String(body?.gancho_inicial || "").trim();
    const referencedVideoId = body?.referenced_youtube_video_id
      ? String(body.referenced_youtube_video_id).trim()
      : null;
    const status =
      body?.status === "approved" || body?.status === "production_review"
        ? body.status
        : "ai_draft";
    const outlierSourceUrl =
      typeof body?.outlier_source_url === "string" && body.outlier_source_url.trim()
        ? body.outlier_source_url.trim().slice(0, 500)
        : null;
    const outlierMultiple =
      typeof body?.outlier_multiple === "number" && Number.isFinite(body.outlier_multiple)
        ? Number(body.outlier_multiple)
        : null;

    if (!condominoId || !/^\d{4}-\d{2}$/.test(competencia)) {
      return NextResponse.json({ detail: "condominoId e competencia (YYYY-MM) são obrigatórios." }, { status: 400 });
    }
    if (titulo.length < 3 || sinopse.length < 5) {
      return NextResponse.json({ detail: "Informe título (mín. 3 chars) e sinopse (mín. 5 chars)." }, { status: 400 });
    }

    const nowSql = toMysqlDatetime(new Date());

    // Garante ciclo na competência
    let cycle = await queryOne<any>(
      `SELECT id FROM editorial_cycles WHERE condomino_id = ? AND competencia = ? LIMIT 1`,
      [condominoId, competencia]
    );
    let cycleId: string;
    if (cycle) {
      cycleId = cycle.id;
    } else {
      cycleId = newId();
      await execute(
        `INSERT INTO editorial_cycles (id, condomino_id, competencia, status, created_by, created_at, updated_at)
         VALUES (?, ?, ?, 'in_review', ?, ?, ?)`,
        [cycleId, condominoId, competencia, user.email, nowSql, nowSql]
      );
    }

    const dedup = await checkSemanticDuplicity({
      condominoId,
      candidateText: `${titulo}\n${sinopse}`,
    });

    const pautaId = newId();
    await execute(
      `INSERT INTO pautas_v2
       (id, cycle_id, condomino_id, formato, semana, titulo, titulos_alternativos_json, sinopse,
        gancho_inicial, justificativa_viral, referenced_youtube_video_id, similarity_score,
        embedding_json, status, copilot_feedback_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, '[]', ?, ?, 'Pauta definida manualmente pela Gestão', ?, ?, ?, ?, ?, ?, ?)`,
      [
        pautaId,
        cycleId,
        condominoId,
        formato,
        semana,
        titulo.slice(0, 500),
        sinopse,
        ganchoInicial || null,
        formato === "short_12_month" ? referencedVideoId || "CATALOGO_PENDENTE" : null,
        dedup.maxSimilarity,
        dedup.embedding ? JSON.stringify(dedup.embedding) : null,
        status,
        JSON.stringify({
          origem: outlierSourceUrl ? "radar_outliers" : "manual_gestao",
          alerta_duplicidade: dedup.isDuplicate,
          similarity_score: dedup.maxSimilarity,
          closest_match: dedup.closestMatch,
          method: dedup.method,
          ...(outlierSourceUrl
            ? {
                outlier_source_url: outlierSourceUrl,
                outlier_multiple: outlierMultiple,
              }
            : {}),
        }),
        nowSql,
        nowSql,
      ]
    );

    return NextResponse.json({
      status: "ok",
      pautaId,
      cycleId,
      similarityScore: dedup.maxSimilarity,
      closestMatch: dedup.closestMatch,
    });
  } catch (err: any) {
    console.error("[POST /api/admin/pautas-v2/create-slot]", err);
    return NextResponse.json({ detail: err.message || "Falha ao criar pauta manual." }, { status: 500 });
  }
}
