import { NextResponse } from "next/server";
import { execute, queryOne } from "@/lib/db";
import { getAuthenticatedUser, isUserAdmin } from "@/lib/auth";

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string; roteiroId: string }> }
) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: "Acesso não autorizado." }, { status: 401 });
    }

    const { id, roteiroId } = await params;
    const { titulo, conteudo_blocos_markdown, texto_teleprompter, shorts_spin_off } = await request.json();

    const condomino = await queryOne<any>(`SELECT email FROM condominos WHERE id = ? LIMIT 1`, [id]);
    if (!condomino) {
      return NextResponse.json({ error: "Condômino não encontrado." }, { status: 404 });
    }

    const isAdmin = isUserAdmin(user);
    const isOwnRecord = condomino.email?.toLowerCase() === user.email?.toLowerCase();
    if (!isAdmin && !isOwnRecord) {
      return NextResponse.json({ error: "Acesso proibido." }, { status: 403 });
    }

    const sets: string[] = [];
    const values: any[] = [];
    if (titulo !== undefined) {
      sets.push("titulo = ?");
      values.push(titulo);
    }
    if (conteudo_blocos_markdown !== undefined) {
      sets.push("conteudo_blocos_markdown = ?");
      values.push(conteudo_blocos_markdown);
    }
    if (texto_teleprompter !== undefined) {
      sets.push("texto_teleprompter = ?");
      values.push(texto_teleprompter);
    }
    if (shorts_spin_off !== undefined) {
      sets.push("shorts_spin_off = ?");
      values.push(shorts_spin_off);
    }

    if (sets.length > 0) {
      values.push(roteiroId, id);
      await execute(
        `UPDATE roteiros_criador SET ${sets.join(", ")} WHERE id = ? AND condomino_id = ?`,
        values
      );
    }

    const updated = await queryOne<any>(
      `SELECT * FROM roteiros_criador WHERE id = ? AND condomino_id = ? LIMIT 1`,
      [roteiroId, id]
    );

    return NextResponse.json({ success: true, roteiro: updated });
  } catch (error: any) {
    console.error("[Roteiros API] Erro inesperado:", error);
    return NextResponse.json({ error: "Erro interno ao atualizar roteiro." }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string; roteiroId: string }> }
) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: "Acesso não autorizado." }, { status: 401 });
    }

    const { id, roteiroId } = await params;
    const condomino = await queryOne<any>(`SELECT email FROM condominos WHERE id = ? LIMIT 1`, [id]);
    if (!condomino) {
      return NextResponse.json({ error: "Condômino não encontrado." }, { status: 404 });
    }

    const isAdmin = isUserAdmin(user);
    const isOwnRecord = condomino.email?.toLowerCase() === user.email?.toLowerCase();
    if (!isAdmin && !isOwnRecord) {
      return NextResponse.json({ error: "Acesso proibido." }, { status: 403 });
    }

    await execute(`DELETE FROM roteiros_criador WHERE id = ? AND condomino_id = ?`, [roteiroId, id]);
    return NextResponse.json({ success: true, message: "Roteiro removido com sucesso." });
  } catch (error: any) {
    console.error("[Roteiros API] Erro inesperado no DELETE:", error);
    return NextResponse.json({ error: "Erro interno ao remover roteiro." }, { status: 500 });
  }
}
