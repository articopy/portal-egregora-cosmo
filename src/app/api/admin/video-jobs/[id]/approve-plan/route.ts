import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { execute, queryOne, toMysqlDatetime } from "@/lib/db";
import { dispatchVideoEditJob } from "@/lib/services/cloud-run-jobs";
import { formatVideoJobRow } from "@/lib/video-assets";

/**
 * POST /api/admin/video-jobs/[id]/approve-plan
 * Aprova o `edit_plan.json` (quando o modo de checkpoint pré-render estiver ativo)
 * e dispara a fase `render_only` no worker.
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

    if (job.status !== "AWAITING_PLAN_APPROVAL") {
      return NextResponse.json(
        { detail: `Job não está aguardando aprovação de plano (status atual: ${job.status}).` },
        { status: 400 }
      );
    }

    const body = await request.json().catch(() => ({}));
    let updatedPlanStr = job.edit_plan_json;
    if (body?.edit_plan && typeof body.edit_plan === "object") {
      // Sanitiza visual_insertions se fornecidas pelo Storyboard
      const planObj = { ...body.edit_plan };
      if (Array.isArray(planObj.visual_insertions)) {
        planObj.visual_insertions = planObj.visual_insertions
          .slice(0, 40)
          .map((item: any, idx: number) => ({
            ...item,
            id: String(item?.id || `ins_${idx + 1}`).slice(0, 80),
            enabled: item?.enabled !== false,
            start_sec: Math.max(0, Number(item?.start_sec || 0)),
            duration_sec: Math.max(1.5, Math.min(15, Number(item?.duration_sec || 4.5))),
          }));
      }
      updatedPlanStr = JSON.stringify(planObj);
    }
    const nowSql = toMysqlDatetime(new Date());

    await execute(
      `UPDATE video_edit_jobs
       SET edit_plan_json = ?, status = 'QUEUED', progress_pct = 55,
           progress_label = 'Plano e inserções aprovados! Enviando para renderização FFmpeg...',
           approved_by = ?, updated_at = ?
       WHERE id = ?`,
      [updatedPlanStr, user?.email || "admin", nowSql, id]
    );

    const dispatch = await dispatchVideoEditJob({ jobId: id, phase: "render_only" });
    if (dispatch.executionId) {
      await execute(`UPDATE video_edit_jobs SET worker_execution_id = ? WHERE id = ?`, [
        dispatch.executionId,
        id,
      ]);
    }

    const refreshed = await queryOne<any>(`SELECT * FROM video_edit_jobs WHERE id = ? LIMIT 1`, [id]);
    return NextResponse.json({
      status: "ok",
      job: formatVideoJobRow(refreshed),
      dispatch,
    });
  } catch (err: any) {
    console.error("[POST /api/admin/video-jobs/[id]/approve-plan]", err);
    return NextResponse.json(
      { detail: err.message || "Falha ao aprovar plano de edição." },
      { status: 500 }
    );
  }
}
