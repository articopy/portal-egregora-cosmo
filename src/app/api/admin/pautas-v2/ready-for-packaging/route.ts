import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { query } from "@/lib/db";

/**
 * GET /api/admin/pautas-v2/ready-for-packaging
 * Lista:
 * 1) Pautas V2 gravadas/enviadas para edição (`recorded`), finalizadas na edição (`PRONTO_PUBLICACAO`)
 *    e aprovadas (`approved`);
 * 2) Demandas avulsas da esteira de edição (`demandas_edicao`) que ainda não têm vínculo com `pautas_v2`.
 * Ordena priorizando vídeos com edição finalizada (`PRONTO_PUBLICACAO`) e enviados para edição (`recorded`).
 */
export async function GET(request: Request) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const url = new URL(request.url);
    const condominoId = url.searchParams.get("condominoId")?.trim() || null;

    const pautaParams: any[] = [];
    let pautaWhereExtra = "";
    if (condominoId) {
      pautaWhereExtra = " AND p.condomino_id = ?";
      pautaParams.push(condominoId);
    }

    const pautaRows = await query<any>(
      `SELECT p.id, p.cycle_id, p.condomino_id, p.formato, p.semana, p.titulo,
              p.sinopse, p.gancho_inicial, p.status, p.demanda_edicao_id, p.updated_at,
              LEFT(COALESCE(p.roteiro_markdown, ''), 3000) AS roteiro_preview,
              (p.roteiro_markdown IS NOT NULL AND CHAR_LENGTH(p.roteiro_markdown) > 0) AS has_roteiro,
              c.nome_comercial, c.nome_completo,
              ec.competencia,
              d.status AS demanda_edicao_status,
              d.drive_folder_url AS demanda_drive_url,
              d.concluido_em AS demanda_concluido_em,
              d.video_editado_drive_url AS video_editado_drive_url,
              j.transcript_txt AS ai_transcript_txt,
              j.transcript_srt AS ai_transcript_srt,
              j.chapters_json AS ai_chapters_json
       FROM pautas_v2 p
       JOIN condominos c ON c.id = p.condomino_id
       JOIN editorial_cycles ec ON ec.id = p.cycle_id
       LEFT JOIN demandas_edicao d ON d.id = p.demanda_edicao_id
       LEFT JOIN video_edit_jobs j ON j.id = d.active_edit_job_id
       WHERE (p.status IN ('recorded', 'approved') OR d.status IN ('BRUTOS_DISPONIVEIS', 'EM_EDICAO', 'AJUSTES_REVISAO', 'PRONTO_PUBLICACAO', 'PUBLICADO'))
         ${pautaWhereExtra}
       ORDER BY
         CASE
           WHEN d.status = 'PRONTO_PUBLICACAO' THEN 0
           WHEN d.status IN ('AJUSTES_REVISAO', 'EM_EDICAO', 'BRUTOS_DISPONIVEIS') OR p.status = 'recorded' THEN 1
           WHEN p.status = 'approved' THEN 2
           ELSE 3
         END ASC,
         ec.competencia DESC,
         p.updated_at DESC
       LIMIT 80`,
      pautaParams
    );

    const demandaParams: any[] = [];
    let demandaWhereExtra = "";
    if (condominoId) {
      demandaWhereExtra = " AND d.condomino_id = ?";
      demandaParams.push(condominoId);
    }

    const standaloneDemandas = await query<any>(
      `SELECT d.id, d.condomino_id, d.titulo, d.instrucoes, d.status AS demanda_edicao_status,
              d.drive_folder_url AS demanda_drive_url, d.concluido_em AS demanda_concluido_em,
              d.video_editado_drive_url AS video_editado_drive_url,
              d.mes_competencia AS competencia, d.created_at AS updated_at,
              c.nome_comercial, c.nome_completo,
              j.transcript_txt AS ai_transcript_txt,
              j.transcript_srt AS ai_transcript_srt,
              j.chapters_json AS ai_chapters_json
       FROM demandas_edicao d
       LEFT JOIN condominos c ON c.id = d.condomino_id
       LEFT JOIN pautas_v2 p ON p.demanda_edicao_id = d.id
       LEFT JOIN video_edit_jobs j ON j.id = d.active_edit_job_id
       WHERE p.id IS NULL
         AND d.status IN ('BRUTOS_DISPONIVEIS', 'EM_EDICAO', 'AJUSTES_REVISAO', 'PRONTO_PUBLICACAO', 'PUBLICADO')
         ${demandaWhereExtra}
       ORDER BY
         CASE
           WHEN d.status = 'PRONTO_PUBLICACAO' THEN 0
           WHEN d.status IN ('AJUSTES_REVISAO', 'EM_EDICAO', 'BRUTOS_DISPONIVEIS') THEN 1
           ELSE 2
         END ASC,
         d.created_at DESC
       LIMIT 40`,
      demandaParams
    );

    const pautaItems = pautaRows.map((r) => ({
      id: r.id,
      source: "pauta_v2" as const,
      pauta_id: r.id,
      demanda_edicao_id: r.demanda_edicao_id || null,
      demanda_edicao_status: r.demanda_edicao_status || null,
      demanda_drive_url: r.demanda_drive_url || null,
      demanda_concluido_em: r.demanda_concluido_em || null,
      video_editado_drive_url: r.video_editado_drive_url || null,
      ai_transcript_txt: r.ai_transcript_txt || null,
      ai_transcript_srt: r.ai_transcript_srt || null,
      ai_chapters_json: r.ai_chapters_json || null,
      cycle_id: r.cycle_id,
      condomino_id: r.condomino_id,
      formato: r.formato,
      semana: Number(r.semana || 1),
      titulo: r.titulo,
      sinopse: r.sinopse || "",
      gancho_inicial: r.gancho_inicial || null,
      status: r.status,
      updated_at: r.updated_at,
      roteiro_preview: r.roteiro_preview || "",
      has_roteiro: Boolean(r.has_roteiro),
      nome_comercial: r.nome_comercial || "Criador",
      nome_completo: r.nome_completo || "",
      competencia: r.competencia || "",
    }));

    const standaloneItems = standaloneDemandas.map((d) => {
      const upperTitle = String(d.titulo || "").toUpperCase();
      const isShort = upperTitle.includes("[SHORT]");
      return {
        id: `demanda:${d.id}`,
        source: "demanda_edicao" as const,
        pauta_id: null,
        demanda_edicao_id: d.id,
        demanda_edicao_status: d.demanda_edicao_status || "BRUTOS_DISPONIVEIS",
        demanda_drive_url: d.demanda_drive_url || null,
        demanda_concluido_em: d.demanda_concluido_em || null,
        video_editado_drive_url: d.video_editado_drive_url || null,
        ai_transcript_txt: d.ai_transcript_txt || null,
        ai_transcript_srt: d.ai_transcript_srt || null,
        ai_chapters_json: d.ai_chapters_json || null,
        cycle_id: null,
        condomino_id: d.condomino_id || "",
        formato: isShort ? "short_12_month" : "long_4_month",
        semana: 1,
        titulo: d.titulo,
        sinopse: d.instrucoes || "",
        gancho_inicial: null,
        status: "recorded",
        updated_at: d.updated_at,
        roteiro_preview: "",
        has_roteiro: false,
        nome_comercial: d.nome_comercial || "Canal Cosmo Alma TV",
        nome_completo: d.nome_completo || "",
        competencia: d.competencia || "",
      };
    });

    const rankItem = (item: any) => {
      if (item.demanda_edicao_status === "PRONTO_PUBLICACAO") return 0;
      if (
        item.demanda_edicao_status === "AJUSTES_REVISAO" ||
        item.demanda_edicao_status === "EM_EDICAO" ||
        item.demanda_edicao_status === "BRUTOS_DISPONIVEIS" ||
        item.status === "recorded"
      ) {
        return item.demanda_edicao_status === "PUBLICADO" ? 3 : 1;
      }
      if (item.status === "approved") return 2;
      return 3;
    };

    const items = [...pautaItems, ...standaloneItems].sort((a, b) => {
      const diff = rankItem(a) - rankItem(b);
      if (diff !== 0) return diff;
      return String(b.updated_at || "").localeCompare(String(a.updated_at || ""));
    });

    return NextResponse.json({
      items,
      counts: {
        total: items.length,
        prontoPublicacao: items.filter((i) => i.demanda_edicao_status === "PRONTO_PUBLICACAO").length,
        emEdicao: items.filter(
          (i) =>
            i.status === "recorded" &&
            i.demanda_edicao_status !== "PRONTO_PUBLICACAO" &&
            i.demanda_edicao_status !== "PUBLICADO"
        ).length,
        aprovadas: items.filter((i) => i.status === "approved" && !i.demanda_edicao_id).length,
      },
    });
  } catch (err: any) {
    console.error("[GET /api/admin/pautas-v2/ready-for-packaging]", err);
    return NextResponse.json(
      { detail: err.message || "Falha ao listar pautas prontas para embalagem." },
      { status: 500 }
    );
  }
}
