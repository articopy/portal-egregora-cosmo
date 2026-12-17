import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { execute, newId, queryOne, toMysqlDatetime } from "@/lib/db";
import { generateSafeEmbedding } from "@/lib/agents/dedup";

const ALLOWED_STATUSES = new Set([
  "ai_draft",
  "creator_review",
  "production_review",
  "approved",
  "recorded",
  "archived",
]);

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ pautaId: string }> }
) {
  const { user, error } = await requireAdmin(request);
  if (error || !user) return error!;

  try {
    const { pautaId } = await params;
    const existing = await queryOne<any>(`SELECT * FROM pautas_v2 WHERE id = ? LIMIT 1`, [pautaId]);
    if (!existing) {
      return NextResponse.json({ detail: "Pauta não encontrada." }, { status: 404 });
    }

    const body = await request.json().catch(() => ({}));
    const fields: string[] = [];
    const values: any[] = [];

    if (typeof body.titulo === "string" && body.titulo.trim()) {
      fields.push("titulo = ?");
      values.push(body.titulo.trim().slice(0, 500));
    }
    if (typeof body.sinopse === "string") {
      fields.push("sinopse = ?");
      values.push(body.sinopse.trim());
    }
    if (typeof body.gancho_inicial === "string") {
      fields.push("gancho_inicial = ?");
      values.push(body.gancho_inicial.trim());
    }
    if (typeof body.justificativa_viral === "string") {
      fields.push("justificativa_viral = ?");
      values.push(body.justificativa_viral.trim());
    }
    if (body.semana !== undefined) {
      const sem = Math.max(1, Math.min(4, Number(body.semana) || 1));
      fields.push("semana = ?");
      values.push(sem);
    }
    if (body.referenced_youtube_video_id !== undefined) {
      fields.push("referenced_youtube_video_id = ?");
      values.push(body.referenced_youtube_video_id ? String(body.referenced_youtube_video_id).trim() : null);
    }
    if (typeof body.status === "string" && ALLOWED_STATUSES.has(body.status)) {
      fields.push("status = ?");
      values.push(body.status);
    }
    if (typeof body.roteiro_markdown === "string") {
      fields.push("roteiro_markdown = ?");
      values.push(body.roteiro_markdown);
    }
    if (typeof body.teleprompter_text === "string") {
      fields.push("teleprompter_text = ?");
      values.push(body.teleprompter_text);
    }

    // Permite mover a pauta para outra competência (mês YYYY-MM) garantindo o ciclo destino
    let movedToCompetencia: string | null = null;
    if (typeof body.competencia === "string" && /^\d{4}-\d{2}$/.test(body.competencia.trim())) {
      const targetComp = body.competencia.trim();
      const currentCycle = await queryOne<any>(
        `SELECT id, competencia FROM editorial_cycles WHERE id = ? LIMIT 1`,
        [existing.cycle_id]
      );
      if (!currentCycle || currentCycle.competencia !== targetComp) {
        let targetCycle = await queryOne<any>(
          `SELECT id FROM editorial_cycles WHERE condomino_id = ? AND competencia = ? LIMIT 1`,
          [existing.condomino_id, targetComp]
        );
        let targetCycleId: string;
        if (targetCycle) {
          targetCycleId = targetCycle.id;
        } else {
          targetCycleId = newId();
          const nextStatus =
            typeof body.status === "string" && ALLOWED_STATUSES.has(body.status)
              ? body.status
              : existing.status;
          const initialCycleStatus =
            nextStatus === "approved" || nextStatus === "recorded"
              ? "published_to_creator"
              : "in_review";
          const nowCycleSql = toMysqlDatetime(new Date());
          await execute(
            `INSERT INTO editorial_cycles (id, condomino_id, competencia, status, created_by, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [targetCycleId, existing.condomino_id, targetComp, initialCycleStatus, user.email, nowCycleSql, nowCycleSql]
          );
        }
        fields.push("cycle_id = ?");
        values.push(targetCycleId);
        movedToCompetencia = targetComp;
      }
    }

    if (fields.length === 0) {
      return NextResponse.json({ detail: "Nenhum campo válido informado para atualização." }, { status: 400 });
    }

    // Se título ou sinopse mudaram, atualiza embedding_json de forma silenciosa
    if (body.titulo || body.sinopse) {
      const nextTitle = typeof body.titulo === "string" ? body.titulo.trim() : existing.titulo;
      const nextSinopse = typeof body.sinopse === "string" ? body.sinopse.trim() : existing.sinopse;
      const vec = await generateSafeEmbedding(`${nextTitle}\n${nextSinopse}`);
      if (vec) {
        fields.push("embedding_json = ?");
        values.push(JSON.stringify(vec));
      }
    }

    fields.push("updated_at = ?");
    values.push(toMysqlDatetime(new Date()));
    values.push(pautaId);

    await execute(`UPDATE pautas_v2 SET ${fields.join(", ")} WHERE id = ?`, values);

    const updated = await queryOne<any>(`SELECT * FROM pautas_v2 WHERE id = ? LIMIT 1`, [pautaId]);
    return NextResponse.json({ status: "ok", pauta: updated, movedToCompetencia });
  } catch (err: any) {
    console.error("[PATCH /api/admin/pautas-v2/[pautaId]]", err);
    return NextResponse.json({ detail: err.message || "Falha ao atualizar pauta." }, { status: 500 });
  }
}
