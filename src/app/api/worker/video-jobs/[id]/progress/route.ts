import { NextResponse } from "next/server";
import { requireVideoWorkerAuth } from "@/lib/worker-auth";
import { execute, toMysqlDatetime } from "@/lib/db";

const ALLOWED_PROGRESS_STATUSES = new Set([
  "DOWNLOADING",
  "TRANSCRIBING",
  "PLANNING",
  "RENDERING",
  "UPLOADING",
]);

/**
 * PATCH /api/worker/video-jobs/[id]/progress
 * Atualiza o progresso em tempo real do job no MySQL.
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error } = requireVideoWorkerAuth(request);
  if (error) return error;

  try {
    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const status = String(body?.status || "").trim().toUpperCase();
    const pct = Math.max(0, Math.min(99, Math.round(Number(body?.progress_pct ?? 0))));
    const label = String(body?.progress_label || "").trim().slice(0, 160);

    if (!ALLOWED_PROGRESS_STATUSES.has(status)) {
      return NextResponse.json({ detail: "Status de progresso inválido." }, { status: 400 });
    }

    await execute(
      `UPDATE video_edit_jobs
       SET status = ?, progress_pct = ?, progress_label = ?, updated_at = ?
       WHERE id = ?`,
      [status, pct, label || status, toMysqlDatetime(new Date()), id]
    );

    return NextResponse.json({ status: "ok" });
  } catch (err: any) {
    console.error("[PATCH /api/worker/video-jobs/[id]/progress]", err);
    return NextResponse.json({ detail: err.message || "Falha ao atualizar progresso." }, { status: 500 });
  }
}
