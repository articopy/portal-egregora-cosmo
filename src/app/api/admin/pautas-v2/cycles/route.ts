import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { query } from "@/lib/db";

function currentCompetencia(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function parseJsonSafe<T>(val: any, fallback: T): T {
  if (val === null || val === undefined) return fallback;
  if (typeof val === "object") return val as T;
  try {
    return JSON.parse(String(val)) as T;
  } catch {
    return fallback;
  }
}

export async function GET(request: Request) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const { searchParams } = new URL(request.url);
    const competencia = (searchParams.get("competencia") || currentCompetencia()).trim();
    const condominoId = (searchParams.get("condominoId") || "").trim();

    const creators = await query<any>(
      `SELECT c.id, c.nome_comercial, c.nome_completo, c.email, c.telefone, c.status, c.youtube_id,
              (SELECT COUNT(*) FROM youtube_videos_catalog y WHERE y.condomino_id = c.id) AS catalog_count,
              (SELECT COUNT(*) FROM youtube_videos_catalog y WHERE y.condomino_id = c.id AND y.is_short = 0) AS catalog_longs_count,
              (SELECT MAX(y.synced_at) FROM youtube_videos_catalog y WHERE y.condomino_id = c.id) AS last_synced_at
       FROM condominos c
       ORDER BY c.nome_comercial ASC`
    );

    const monthlyOverview = await query<any>(
      `SELECT ec.competencia,
              COUNT(DISTINCT ec.condomino_id) AS cycles_count,
              SUM(CASE WHEN ec.status = 'published_to_creator' THEN 1 ELSE 0 END) AS published_count,
              (SELECT COUNT(*) FROM pautas_v2 p
               JOIN editorial_cycles ec2 ON ec2.id = p.cycle_id
               WHERE ec2.competencia = ec.competencia AND p.status <> 'archived') AS total_pautas
       FROM editorial_cycles ec
       GROUP BY ec.competencia
       ORDER BY ec.competencia DESC
       LIMIT 12`
    );

    const cycles = await query<any>(
      `SELECT ec.*, c.nome_comercial, c.nome_completo, c.email AS creator_email
       FROM editorial_cycles ec
       JOIN condominos c ON c.id = ec.condomino_id
       WHERE ec.competencia = ? ${condominoId ? "AND ec.condomino_id = ?" : ""}
       ORDER BY c.nome_comercial ASC`,
      condominoId ? [competencia, condominoId] : [competencia]
    );

    const cycleIds = cycles.map((c: any) => c.id);
    let pautasByCycle: Record<string, any[]> = {};

    if (cycleIds.length > 0) {
      const placeholders = cycleIds.map(() => "?").join(",");
      const pautas = await query<any>(
        `SELECT p.id, p.cycle_id, p.condomino_id, p.formato, p.semana, p.titulo,
                p.titulos_alternativos_json, p.sinopse, p.gancho_inicial, p.justificativa_viral,
                p.referenced_youtube_video_id, p.similarity_score, p.status,
                p.copilot_feedback_json, p.roteiro_markdown, p.teleprompter_text,
                p.demanda_edicao_id, p.created_at, p.updated_at,
                y.title AS referenced_video_title,
                d.status AS demanda_edicao_status,
                e.nome AS editor_nome
         FROM pautas_v2 p
         LEFT JOIN youtube_videos_catalog y
           ON y.condomino_id = p.condomino_id AND y.youtube_video_id = p.referenced_youtube_video_id
         LEFT JOIN demandas_edicao d
           ON d.id = p.demanda_edicao_id
         LEFT JOIN editores e
           ON e.id = d.editor_id
         WHERE p.cycle_id IN (${placeholders}) AND p.status <> 'archived'
         ORDER BY p.formato ASC, p.semana ASC, p.created_at ASC`,
        cycleIds
      );

      for (const p of pautas) {
        const formatted = {
          ...p,
          titulos_alternativos: parseJsonSafe(p.titulos_alternativos_json, []),
          copilot_feedback: parseJsonSafe(p.copilot_feedback_json, null),
        };
        delete formatted.titulos_alternativos_json;
        delete formatted.copilot_feedback_json;
        if (!pautasByCycle[p.cycle_id]) pautasByCycle[p.cycle_id] = [];
        pautasByCycle[p.cycle_id].push(formatted);
      }
    }

    const enrichedCycles = cycles.map((c: any) => {
      const list = pautasByCycle[c.id] || [];
      return {
        ...c,
        pautas: list,
        stats: {
          total: list.length,
          longs: list.filter((p) => p.formato === "long_4_month").length,
          shorts: list.filter((p) => p.formato === "short_12_month").length,
          ai_draft: list.filter((p) => p.status === "ai_draft").length,
          production_review: list.filter((p) => p.status === "production_review").length,
          approved: list.filter((p) => p.status === "approved").length,
          recorded: list.filter((p) => p.status === "recorded").length,
        },
      };
    });

    return NextResponse.json({
      competencia,
      creators,
      cycles: enrichedCycles,
      monthlyOverview,
    });
  } catch (err: any) {
    console.error("[GET /api/admin/pautas-v2/cycles]", err);
    return NextResponse.json({ detail: err.message || "Erro ao carregar ciclos editoriais." }, { status: 500 });
  }
}
