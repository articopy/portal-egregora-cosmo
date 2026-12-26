import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { execute, newId, queryOne, toMysqlDatetime } from "@/lib/db";
import { formatVideoJobRow } from "@/lib/video-assets";

/**
 * POST /api/admin/video-jobs/[id]/review
 * Ação humana final da Gestão após assistir ao vídeo editado:
 * - `approve`: aprova o vídeo, marca `demandas_edicao` como `PRONTO_PUBLICACAO` (+ `check_transcricao = 1`) e libera embalagem SEO/GEO.
 * - `transfer_human`: rejeita o resultado automático e transfere a demanda para rota `EXTERNA` (Editor Humano).
 * - `reject`: marca job como rejeitado mantendo a demanda em revisão para reprocessamento com outro ritmo/artefatos.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error, user } = await requireAdmin(request);
  if (error) return error;

  try {
    const { id } = await params;
    const job = await queryOne<any>(`SELECT * FROM video_edit_jobs WHERE id = ? LIMIT 1`, [id]);
    if (!job) {
      return NextResponse.json({ detail: "Job de edição não encontrado." }, { status: 404 });
    }

    const body = await request.json().catch(() => ({}));
    const action = String(body?.action || "").trim();
    const note = String(body?.note || "").trim();
    const nowSql = toMysqlDatetime(new Date());

    if (action === "approve") {
      await execute(
        `UPDATE video_edit_jobs
         SET status = 'APPROVED', progress_pct = 100, progress_label = 'Aprovado pela Gestão',
             approved_by = ?, approved_at = ?, updated_at = ?
         WHERE id = ?`,
        [user?.email || "admin", nowSql, nowSql, id]
      );

      // Fecha quaisquer jobs antigos pendentes da mesma demanda para nunca reaparecerem como notificação
      await execute(
        `UPDATE video_edit_jobs
         SET status = 'SUPERSEDED', progress_label = 'Substituído por edição aprovada', updated_at = ?
         WHERE demanda_edicao_id = ? AND id <> ?
           AND status IN ('AWAITING_REVIEW', 'AWAITING_PLAN_APPROVAL')`,
        [nowSql, job.demanda_edicao_id, id]
      ).catch(() => {});

      await execute(
        `UPDATE demandas_edicao
         SET status = 'PRONTO_PUBLICACAO',
             check_transcricao = 1,
             concluido_em = COALESCE(concluido_em, ?),
             video_editado_drive_file_id = COALESCE(?, video_editado_drive_file_id),
             video_editado_drive_url = COALESCE(?, video_editado_drive_url)
         WHERE id = ?`,
        [nowSql, job.output_video_file_id || null, job.output_video_url || null, job.demanda_edicao_id]
      );

      if (job.pauta_v2_id) {
        await execute(
          `UPDATE pautas_v2 SET status = 'recorded', updated_at = ? WHERE id = ?`,
          [nowSql, job.pauta_v2_id]
        ).catch(() => {});
      }

      await execute(
        `INSERT INTO system_logs (id, tipo, mensagem, usuario_email, timestamp)
         VALUES (?, 'EDICAO_IA', ?, ?, ?)`,
        [
          newId(),
          `[Edição IA Aprovada] Job ${id} aprovado pela Gestão. Demanda ${job.demanda_edicao_id} movida para PRONTO_PUBLICACAO com transcrição .SRT disponível no /otimizador-youtube.`,
          user?.email || "admin",
          nowSql,
        ]
      ).catch(() => {});
    } else if (action === "transfer_human") {
      await execute(
        `UPDATE video_edit_jobs
         SET status = 'REJECTED', progress_label = 'Transferido para Editor Humano',
             error_message = ?, updated_at = ?
         WHERE id = ?`,
        [note || "Transferido pela Gestão para edição externa/humana.", nowSql, id]
      );

      await execute(
        `UPDATE video_edit_jobs
         SET status = 'SUPERSEDED', progress_label = 'Demanda transferida para Editor Humano', updated_at = ?
         WHERE demanda_edicao_id = ? AND id <> ?
           AND status IN ('AWAITING_REVIEW', 'AWAITING_PLAN_APPROVAL')`,
        [nowSql, job.demanda_edicao_id, id]
      ).catch(() => {});

      await execute(
        `UPDATE demandas_edicao
         SET rota_edicao = 'EXTERNA', status = 'BRUTOS_DISPONIVEIS'
         WHERE id = ?`,
        [job.demanda_edicao_id]
      );
    } else if (action === "reject") {
      await execute(
        `UPDATE video_edit_jobs
         SET status = 'REJECTED', progress_label = 'Ajuste solicitado pela Gestão',
             error_message = ?, updated_at = ?
         WHERE id = ?`,
        [note || "Ajuste solicitado pela Gestão.", nowSql, id]
      );

      await execute(
        `UPDATE demandas_edicao SET status = 'AJUSTES_REVISAO' WHERE id = ?`,
        [job.demanda_edicao_id]
      );
    } else {
      return NextResponse.json(
        { detail: "Ação inválida. Use 'approve', 'transfer_human' ou 'reject'." },
        { status: 400 }
      );
    }

    const refreshed = await queryOne<any>(`SELECT * FROM video_edit_jobs WHERE id = ? LIMIT 1`, [id]);
    return NextResponse.json({
      status: "ok",
      action,
      job: formatVideoJobRow(refreshed),
    });
  } catch (err: any) {
    console.error("[POST /api/admin/video-jobs/[id]/review]", err);
    return NextResponse.json({ detail: err.message || "Falha ao registrar revisão." }, { status: 500 });
  }
}
