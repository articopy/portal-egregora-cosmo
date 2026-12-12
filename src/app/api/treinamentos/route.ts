import { NextResponse } from "next/server";
import { execute, newId, parseJson, query, queryOne, toBool } from "@/lib/db";
import { isUserAdmin, requireAdmin, requireUser } from "@/lib/auth";

export async function GET(request: Request) {
  const { user, error } = await requireUser(request);
  if (error || !user) return error!;

  try {
    const admin = isUserAdmin(user);

    const modulosRaw = await query<any>(
      `SELECT * FROM treinamento_modulos ORDER BY ordem ASC, created_at ASC`
    );
    const modulos = modulosRaw.map((m) => ({
      ...m,
      obrigatorio: toBool(m.obrigatorio),
      ativo: toBool(m.ativo),
    }));

    const aulasRaw = await query<any>(
      `SELECT * FROM treinamento_aulas ORDER BY ordem ASC, created_at ASC`
    );
    const aulas = aulasRaw.map((a) => ({
      ...a,
      materiais_anexos: parseJson(a.materiais_anexos, []),
    }));

    let condominos: any[] = [];
    let currentCondominoId: string | null = user.condomino_id;

    if (admin) {
      condominos = await query<any>(
        `SELECT id, nome_completo, nome_comercial, email, status FROM condominos ORDER BY nome_comercial ASC`
      );
    } else {
      const own = await queryOne<any>(
        `SELECT id, nome_completo, nome_comercial, email, status FROM condominos WHERE LOWER(email) = LOWER(?) LIMIT 1`,
        [user.email]
      );
      if (own) {
        condominos = [own];
        currentCondominoId = own.id;
      }
    }

    const progressoRaw = admin
      ? await query<any>(`SELECT * FROM treinamento_progresso`)
      : currentCondominoId
      ? await query<any>(`SELECT * FROM treinamento_progresso WHERE condomino_id = ?`, [
          currentCondominoId,
        ])
      : [];

    const progresso = progressoRaw.map((p) => ({
      ...p,
      concluido: toBool(p.concluido),
    }));

    const comentarios = await query<any>(
      `SELECT * FROM treinamento_comentarios ORDER BY created_at ASC`
    );

    return NextResponse.json({
      modulos,
      aulas,
      progresso,
      comentarios,
      condominos,
      currentCondominoId,
    });
  } catch (err: any) {
    console.error("[API Treinamentos GET] Erro:", err);
    return NextResponse.json({ error: err.message || "Erro ao carregar treinamentos." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const body = await request.json();
    const { entity, data } = body || {};

    if (entity === "modulo") {
      const id = newId();
      await execute(
        `INSERT INTO treinamento_modulos (id, titulo, descricao, icone, ordem, obrigatorio, ativo)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          data.titulo,
          data.descricao || null,
          data.icone || "🎬",
          Number(data.ordem || 0),
          data.obrigatorio ? 1 : 0,
          data.ativo !== false ? 1 : 0,
        ]
      );
      const created = await queryOne<any>(`SELECT * FROM treinamento_modulos WHERE id = ? LIMIT 1`, [id]);
      return NextResponse.json(
        {
          ...created,
          obrigatorio: toBool(created?.obrigatorio),
          ativo: toBool(created?.ativo),
        },
        { status: 201 }
      );
    }

    if (entity === "aula") {
      const id = newId();
      await execute(
        `INSERT INTO treinamento_aulas
           (id, modulo_id, titulo, descricao, video_provider, video_url, thumbnail_url, duracao_minutos, ordem, materiais_anexos)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          data.modulo_id,
          data.titulo,
          data.descricao || null,
          data.video_provider || "youtube",
          data.video_url,
          data.thumbnail_url || null,
          Number(data.duracao_minutos || 0),
          Number(data.ordem || 0),
          JSON.stringify(Array.isArray(data.materiais_anexos) ? data.materiais_anexos : []),
        ]
      );
      const created = await queryOne<any>(`SELECT * FROM treinamento_aulas WHERE id = ? LIMIT 1`, [id]);
      return NextResponse.json(
        {
          ...created,
          materiais_anexos: parseJson(created?.materiais_anexos, []),
        },
        { status: 201 }
      );
    }

    return NextResponse.json({ error: "Entidade inválida. Use 'modulo' ou 'aula'." }, { status: 400 });
  } catch (err: any) {
    console.error("[API Treinamentos POST] Erro:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const body = await request.json();
    const { entity, id, data } = body || {};

    if (!id) {
      return NextResponse.json({ error: "ID obrigatório." }, { status: 400 });
    }

    if (entity === "modulo") {
      await execute(
        `UPDATE treinamento_modulos
         SET titulo = ?, descricao = ?, icone = ?, ordem = ?, obrigatorio = ?, ativo = ?
         WHERE id = ?`,
        [
          data.titulo,
          data.descricao || null,
          data.icone || "🎬",
          Number(data.ordem || 0),
          data.obrigatorio ? 1 : 0,
          data.ativo !== false ? 1 : 0,
          id,
        ]
      );
      const updated = await queryOne<any>(`SELECT * FROM treinamento_modulos WHERE id = ? LIMIT 1`, [id]);
      return NextResponse.json({
        ...updated,
        obrigatorio: toBool(updated?.obrigatorio),
        ativo: toBool(updated?.ativo),
      });
    }

    if (entity === "aula") {
      await execute(
        `UPDATE treinamento_aulas
         SET modulo_id = ?, titulo = ?, descricao = ?, video_provider = ?, video_url = ?,
             thumbnail_url = ?, duracao_minutos = ?, ordem = ?, materiais_anexos = ?
         WHERE id = ?`,
        [
          data.modulo_id,
          data.titulo,
          data.descricao || null,
          data.video_provider || "youtube",
          data.video_url,
          data.thumbnail_url || null,
          Number(data.duracao_minutos || 0),
          Number(data.ordem || 0),
          JSON.stringify(Array.isArray(data.materiais_anexos) ? data.materiais_anexos : []),
          id,
        ]
      );
      const updated = await queryOne<any>(`SELECT * FROM treinamento_aulas WHERE id = ? LIMIT 1`, [id]);
      return NextResponse.json({
        ...updated,
        materiais_anexos: parseJson(updated?.materiais_anexos, []),
      });
    }

    return NextResponse.json({ error: "Entidade inválida." }, { status: 400 });
  } catch (err: any) {
    console.error("[API Treinamentos PUT] Erro:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const { searchParams } = new URL(request.url);
    const entity = searchParams.get("entity");
    const id = searchParams.get("id");

    if (!entity || !id) {
      return NextResponse.json({ error: "Parâmetros entity e id são obrigatórios." }, { status: 400 });
    }

    if (entity === "modulo") {
      await execute(`DELETE FROM treinamento_modulos WHERE id = ?`, [id]);
      return NextResponse.json({ success: true });
    }
    if (entity === "aula") {
      await execute(`DELETE FROM treinamento_aulas WHERE id = ?`, [id]);
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "Entidade inválida." }, { status: 400 });
  } catch (err: any) {
    console.error("[API Treinamentos DELETE] Erro:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
