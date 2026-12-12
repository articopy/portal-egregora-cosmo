import { NextResponse } from "next/server";
import { execute, newId, queryOne, toBool, toMysqlDatetime } from "@/lib/db";
import { isUserAdmin, requireUser } from "@/lib/auth";

export async function POST(request: Request) {
  const { user, error } = await requireUser(request);
  if (error || !user) return error!;

  try {
    const body = await request.json();
    const { aula_id, concluido, condomino_id: requestedCondominoId } = body || {};

    if (!aula_id) {
      return NextResponse.json({ error: "aula_id é obrigatório." }, { status: 400 });
    }

    let condominoId = user.condomino_id;
    if (isUserAdmin(user) && requestedCondominoId) {
      condominoId = requestedCondominoId;
    } else if (!condominoId) {
      const own = await queryOne<any>(
        `SELECT id FROM condominos WHERE LOWER(email) = LOWER(?) LIMIT 1`,
        [user.email]
      );
      condominoId = own?.id || null;
    }

    if (!condominoId) {
      return NextResponse.json({ error: "Condômino não associado à conta." }, { status: 400 });
    }

    const isDone = Boolean(concluido);
    const concluidoEm = isDone ? toMysqlDatetime(new Date()) : null;

    await execute(
      `INSERT INTO treinamento_progresso (id, condomino_id, aula_id, concluido, concluido_em)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         concluido = VALUES(concluido),
         concluido_em = VALUES(concluido_em)`,
      [newId(), condominoId, aula_id, isDone ? 1 : 0, concluidoEm]
    );

    const saved = await queryOne<any>(
      `SELECT * FROM treinamento_progresso WHERE condomino_id = ? AND aula_id = ? LIMIT 1`,
      [condominoId, aula_id]
    );

    return NextResponse.json({
      success: true,
      progresso: saved ? { ...saved, concluido: toBool(saved.concluido) } : null,
    });
  } catch (err: any) {
    console.error("[API Progresso Treinamento] Erro:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
