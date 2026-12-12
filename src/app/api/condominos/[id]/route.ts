import { NextResponse } from "next/server";
import { execute, parseJson, queryOne, toBool } from "@/lib/db";
import { getAuthenticatedUser, isUserAdmin, requireAdmin } from "@/lib/auth";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json(
        { detail: "Acesso não autorizado. Sessão inválida ou expirada." },
        { status: 401 }
      );
    }

    const { id } = await params;
    const condomino = await queryOne<any>(`SELECT * FROM condominos WHERE id = ? LIMIT 1`, [id]);

    if (!condomino) {
      return NextResponse.json({ detail: "Condômino não encontrado." }, { status: 404 });
    }

    const isAdmin = isUserAdmin(user);
    const isOwnRecord = condomino.email?.toLowerCase() === user.email?.toLowerCase();

    if (!isAdmin && !isOwnRecord) {
      return NextResponse.json(
        { detail: "Acesso proibido. Você não tem permissão para visualizar este perfil." },
        { status: 403 }
      );
    }

    return NextResponse.json({
      ...condomino,
      boas_vindas_enviada: toBool(condomino.boas_vindas_enviada),
      perfil_editorial: parseJson(condomino.perfil_editorial, null),
    });
  } catch (err: any) {
    return NextResponse.json({ detail: err.message }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const { id } = await params;
    await execute(`DELETE FROM condominos WHERE id = ?`, [id]);
    return NextResponse.json({ success: true, message: "Condômino removido com sucesso." });
  } catch (err: any) {
    return NextResponse.json({ detail: err.message }, { status: 500 });
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const { id } = await params;
    const body = await request.json();

    const sets: string[] = [];
    const values: any[] = [];
    if (body.youtube_id !== undefined) {
      sets.push("youtube_id = ?");
      values.push(body.youtube_id);
    }
    if (body.status !== undefined) {
      sets.push("status = ?");
      values.push(body.status);
    }

    if (sets.length === 0) {
      return NextResponse.json({ detail: "Nenhum campo informado para atualização." }, { status: 400 });
    }

    values.push(id);
    await execute(`UPDATE condominos SET ${sets.join(", ")} WHERE id = ?`, values);

    const updated = await queryOne<any>(`SELECT * FROM condominos WHERE id = ? LIMIT 1`, [id]);
    if (!updated) {
      return NextResponse.json({ detail: "Condômino não encontrado." }, { status: 404 });
    }

    return NextResponse.json({
      ...updated,
      boas_vindas_enviada: toBool(updated.boas_vindas_enviada),
      perfil_editorial: parseJson(updated.perfil_editorial, null),
    });
  } catch (err: any) {
    return NextResponse.json({ detail: err.message }, { status: 500 });
  }
}
