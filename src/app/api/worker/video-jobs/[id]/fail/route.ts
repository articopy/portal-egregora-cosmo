import { NextResponse } from "next/server";
import { requireVideoWorkerAuth } from "@/lib/worker-auth";
import { execute, newId, queryOne, toMysqlDatetime } from "@/lib/db";

/**
 * POST /api/worker/video-jobs/[id]/fail
 * Registra falha sanitizada no worker e devolve a demanda para revisão/reprocessamento.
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
      `SELECT id, demanda_edicao_id, condomino_id FROM video_edit_jobs WHERE id = ? LIMIT 1`,
      [id]
    );
    if (!job) {
      return NextResponse.json({ detail: "Job não encontrado." }, { status: 404 });
    }

    const body = await request.json().catch(() => ({}));
    const errMsg = String(body?.error_message || "Erro desconhecido no motor de vídeo.").slice(0, 1500);
    const nowSql = toMysqlDatetime(new Date());

    await execute(
      `UPDATE video_edit_jobs
       SET status = 'FAILED', progress_label = 'Erro no processamento', error_message = ?,
           finished_at = ?, updated_at = ?
       WHERE id = ?`,
      [errMsg, nowSql, nowSql, id]
    );

    await execute(
      `UPDATE demandas_edicao SET status = 'BRUTOS_DISPONIVEIS' WHERE id = ? AND status = 'EM_EDICAO'`,
      [job.demanda_edicao_id]
    );

    await execute(
      `INSERT INTO system_logs (id, tipo, mensagem, usuario_email, timestamp)
       VALUES (?, 'EDICAO_IA_ERRO', ?, 'video-worker', ?)`,
      [newId(), `[Edição IA Falhou] Job ${id}: ${errMsg.slice(0, 400)}`, nowSql]
    ).catch(() => {});

    return NextResponse.json({ status: "ok" });
  } catch (err: any) {
    console.error("[POST /api/worker/video-jobs/[id]/fail]", err);
    return NextResponse.json({ detail: err.message || "Falha ao registrar erro." }, { status: 500 });
  }
}
