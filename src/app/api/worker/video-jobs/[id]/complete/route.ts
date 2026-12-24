import { NextResponse } from "next/server";
import { requireVideoWorkerAuth } from "@/lib/worker-auth";
import { execute, newId, queryOne, toMysqlDatetime } from "@/lib/db";

/**
 * POST /api/worker/video-jobs/[id]/complete
 * Finaliza a execução do worker após upload bem-sucedido em `VIDEOS > EDITADOS IA > {slug}`.
 * Move o job para `AWAITING_REVIEW` e a demanda para `AJUSTES_REVISAO` para a Gestão assistir e aprovar.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error } = requireVideoWorkerAuth(request);
  if (error) return error;

  try {
    const { id } = await params;
    const job = await queryOne<any>(
      `SELECT id, demanda_edicao_id, pauta_v2_id, condomino_id, mode, format
       FROM video_edit_jobs WHERE id = ? LIMIT 1`,
      [id]
    );
    if (!job) {
      return NextResponse.json({ detail: "Job não encontrado." }, { status: 404 });
    }

    const body = await request.json().catch(() => ({}));
    const outputFolderId = body?.output_drive_folder_id ? String(body.output_drive_folder_id).trim() : null;
    const outputFolderUrl = body?.output_drive_folder_url ? String(body.output_drive_folder_url).trim() : null;
    const outputVideoFileId = body?.output_video_file_id ? String(body.output_video_file_id).trim() : null;
    const outputVideoUrl = body?.output_video_url
      ? String(body.output_video_url).trim()
      : outputVideoFileId
        ? `https://drive.google.com/file/d/${outputVideoFileId}/view`
        : null;
    const durationOrig =
      body?.duration_original_sec !== undefined ? Number(body.duration_original_sec) : null;
    const durationFinal =
      body?.duration_final_sec !== undefined ? Number(body.duration_final_sec) : null;
    const retakesRemoved =
      body?.retakes_removed_count !== undefined
        ? Math.max(0, Math.round(Number(body.retakes_removed_count)))
        : null;
    const transcriptTxt = body?.transcript_txt ? String(body.transcript_txt) : null;
    const transcriptSrt = body?.transcript_srt ? String(body.transcript_srt) : null;
    const chaptersJson = Array.isArray(body?.chapters) ? JSON.stringify(body.chapters) : null;
    const editPlanJson = body?.edit_plan ? JSON.stringify(body.edit_plan) : null;

    const nowSql = toMysqlDatetime(new Date());

    await execute(
      `UPDATE video_edit_jobs
       SET status = 'AWAITING_REVIEW',
           progress_pct = 100,
           progress_label = 'Vídeo editado em VIDEOS > EDITADOS IA — aguardando aprovação da Gestão',
           output_drive_folder_id = COALESCE(?, output_drive_folder_id),
           output_drive_folder_url = COALESCE(?, output_drive_folder_url),
           output_video_file_id = COALESCE(?, output_video_file_id),
           output_video_url = COALESCE(?, output_video_url),
           duration_original_sec = COALESCE(?, duration_original_sec),
           duration_final_sec = COALESCE(?, duration_final_sec),
           retakes_removed_count = COALESCE(?, retakes_removed_count),
           transcript_txt = COALESCE(?, transcript_txt),
           transcript_srt = COALESCE(?, transcript_srt),
           chapters_json = COALESCE(?, chapters_json),
           edit_plan_json = COALESCE(?, edit_plan_json),
           finished_at = ?,
           updated_at = ?
       WHERE id = ?`,
      [
        outputFolderId,
        outputFolderUrl,
        outputVideoFileId,
        outputVideoUrl,
        durationOrig,
        durationFinal,
        retakesRemoved,
        transcriptTxt,
        transcriptSrt,
        chaptersJson,
        editPlanJson,
        nowSql,
        nowSql,
        id,
      ]
    );

    await execute(
      `UPDATE demandas_edicao
       SET status = 'AJUSTES_REVISAO',
           check_transcricao = CASE WHEN ? IS NOT NULL THEN 1 ELSE check_transcricao END,
           video_editado_drive_file_id = COALESCE(?, video_editado_drive_file_id),
           video_editado_drive_url = COALESCE(?, video_editado_drive_url)
       WHERE id = ?`,
      [transcriptTxt || transcriptSrt, outputVideoFileId, outputVideoUrl, job.demanda_edicao_id]
    );

    // Registra telemetria da Skill 7 em agent_runs (se métricas vierem do worker)
    if (body?.telemetry) {
      const t = body.telemetry;
      await execute(
        `INSERT INTO agent_runs
           (id, agent_name, condomino_id, model, prompt_tokens, completion_tokens,
            estimated_cost_usd, latency_ms, status, input_summary, created_at)
         VALUES (?, 'skill-7-edicao-automatizada', ?, ?, ?, ?, ?, ?, 'success', ?, ?)`,
        [
          newId(),
          job.condomino_id,
          String(t.model || "gemini-2.5-flash").slice(0, 100),
          Math.max(0, Math.round(Number(t.prompt_tokens || 0))),
          Math.max(0, Math.round(Number(t.completion_tokens || 0))),
          Number(t.estimated_cost_usd || 0),
          Math.max(0, Math.round(Number(t.latency_ms || 0))),
          `Job ${id} (${job.mode} • ${job.format})`,
          nowSql,
        ]
      ).catch(() => {});
    }

    await execute(
      `INSERT INTO system_logs (id, tipo, mensagem, usuario_email, timestamp)
       VALUES (?, 'EDICAO_IA', ?, 'video-worker', ?)`,
      [
        newId(),
        `[Edição IA Concluída] Job ${id} salvo em VIDEOS > EDITADOS IA e aguardando aprovação da Gestão.`,
        nowSql,
      ]
    ).catch(() => {});

    return NextResponse.json({ status: "ok" });
  } catch (err: any) {
    console.error("[POST /api/worker/video-jobs/[id]/complete]", err);
    return NextResponse.json({ detail: err.message || "Falha ao concluir job." }, { status: 500 });
  }
}
