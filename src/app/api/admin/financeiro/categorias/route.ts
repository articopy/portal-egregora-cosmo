import { NextResponse } from "next/server";
import { execute, newId, query, queryOne } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";

export async function GET(request: Request) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const categorias = await query<any>(`SELECT * FROM categorias_financeiras ORDER BY nome ASC`);
    return NextResponse.json(categorias);
  } catch (err: any) {
    return NextResponse.json({ detail: err.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const body = await request.json();
    const { nome, tipo } = body;

    if (!nome || String(nome).trim() === "") {
      return NextResponse.json({ detail: "Nome da categoria obrigatório." }, { status: 400 });
    }
    if (!tipo || !["ENTRADA", "SAIDA"].includes(tipo)) {
      return NextResponse.json({ detail: "Tipo inválido. Deve ser 'ENTRADA' ou 'SAIDA'." }, { status: 400 });
    }

    const id = newId();
    try {
      await execute(
        `INSERT INTO categorias_financeiras (id, nome, tipo) VALUES (?, ?, ?)`,
        [id, String(nome).trim(), tipo]
      );
    } catch (dbErr: any) {
      if (dbErr?.code === "ER_DUP_ENTRY") {
        return NextResponse.json({ detail: "Já existe uma categoria cadastrada com este nome." }, { status: 400 });
      }
      throw dbErr;
    }

    const newCategoria = await queryOne<any>(
      `SELECT * FROM categorias_financeiras WHERE id = ? LIMIT 1`,
      [id]
    );
    return NextResponse.json(newCategoria, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ detail: err.message }, { status: 500 });
  }
}
