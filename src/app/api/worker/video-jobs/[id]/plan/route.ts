import { NextResponse } from "next/server";
import { requireVideoWorkerAuth } from "@/lib/worker-auth";
import { execute, queryOne, toBool, toMysqlDatetime } from "@/lib/db";

/**
 * POST /api/worker/video-jobs/[id]/plan
 * Recebe do worker a transcrição (.txt + .srt), os capítulos e o `edit_plan.json`
 * gerados pela Skill 7. Se `require_plan_approval=1`, pausa em `AWAITING_PLAN_APPROVAL`.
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
      `SELECT id, require_plan_approval FROM video_edit_jobs WHERE id = ? LIMIT 1`,
      [id]
    );
    if (!job) {
      return NextResponse.json({ detail: "Job não encontrado." }, { status: 404 });
    }

    const body = await request.json().catch(() => ({}));
    const editPlanJson = body?.edit_plan ? JSON.stringify(body.edit_plan) : null;
    const transcriptTxt = body?.transcript_txt ? String(body.transcript_txt) : null;
    const transcriptSrt = body?.transcript_srt ? String(body.transcript_srt) : null;
    const chaptersJson = Array.isArray(body?.chapters) ? JSON.stringify(body.chapters) : null;
    const durationOrig = body?.duration_original_sec !== undefined ? Number(body.duration_original_sec) : null;
    const durationEst = body?.duration_final_sec !== undefined ? Number(body.duration_final_sec) : null;
    const retakesRemoved = Math.max(0, Math.round(Number(body?.retakes_removed_count || 0)));

    const pauseForApproval = toBool(job.require_plan_approval) && body?.pause_for_approval !== false;
    const nextStatus = pauseForApproval ? "AWAITING_PLAN_APPROVAL" : "RENDERING";
    const nextPct = pauseForApproval ? 50 : 60;
    const nextLabel = pauseForApproval
      ? "Aguardando aprovação dos cortes pela Gestão"
      : "Plano editorial pronto! Iniciando renderização FFmpeg...";

    await execute(
      `UPDATE video_edit_jobs
       SET edit_plan_json = ?, transcript_txt = ?, transcript_srt = ?, chapters_json = ?,
           duration_original_sec = ?, duration_final_sec = ?, retakes_removed_count = ?,
           status = ?, progress_pct = ?, progress_label = ?, updated_at = ?
       WHERE id = ?`,
      [
        editPlanJson,
        transcriptTxt,
        transcriptSrt,
        chaptersJson,
        durationOrig,
        durationEst,
        retakesRemoved,
        nextStatus,
        nextPct,
        nextLabel,
        toMysqlDatetime(new Date()),
        id,
      ]
    );

    return NextResponse.json({
      status: "ok",
      pause_for_approval: pauseForApproval,
    });
  } catch (err: any) {
    console.error("[POST /api/worker/video-jobs/[id]/plan]", err);
    return NextResponse.json({ detail: err.message || "Falha ao salvar plano de edição." }, { status: 500 });
  }
}
