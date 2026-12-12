import { NextResponse } from "next/server";
import { execute, newId, query, queryOne } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";

export async function GET(req: Request) {
  const { error } = await requireAdmin(req);
  if (error) return error;

  try {
    const data = await query<any>(`SELECT * FROM editores ORDER BY nome ASC`);
    return NextResponse.json(data);
  } catch (err: any) {
    console.error("[API Editores] Exceção:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const { error } = await requireAdmin(req);
  if (error) return error;

  try {
    const body = await req.json();
    const { nome, email, telefone, chave_pix, valor_padrao, status, observacoes } = body;

    if (!nome || !email) {
      return NextResponse.json({ error: "Nome e e-mail são obrigatórios." }, { status: 400 });
    }

    const id = newId();
    await execute(
      `INSERT INTO editores (id, nome, email, telefone, chave_pix, valor_padrao, status, observacoes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        nome,
        email,
        telefone || null,
        chave_pix || null,
        valor_padrao !== undefined ? Number(valor_padrao) : 80,
        status || "ativo",
        observacoes || null,
      ]
    );

    const created = await queryOne<any>(`SELECT * FROM editores WHERE id = ? LIMIT 1`, [id]);
    return NextResponse.json(created, { status: 201 });
  } catch (err: any) {
    console.error("[API Editores] Exceção:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  const { error } = await requireAdmin(req);
  if (error) return error;

  try {
    const body = await req.json();
    const { id, nome, email, telefone, chave_pix, valor_padrao, status, observacoes } = body;

    if (!id) {
      return NextResponse.json({ error: "ID do editor é obrigatório." }, { status: 400 });
    }

    await execute(
      `UPDATE editores
       SET nome = ?, email = ?, telefone = ?, chave_pix = ?, valor_padrao = ?, status = ?, observacoes = ?
       WHERE id = ?`,
      [
        nome,
        email,
        telefone || null,
        chave_pix || null,
        valor_padrao !== undefined ? Number(valor_padrao) : 80,
        status || "ativo",
        observacoes || null,
        id,
      ]
    );

    const updated = await queryOne<any>(`SELECT * FROM editores WHERE id = ? LIMIT 1`, [id]);
    if (!updated) {
      return NextResponse.json({ error: "Editor não encontrado." }, { status: 404 });
    }

    return NextResponse.json(updated);
  } catch (err: any) {
    console.error("[API Editores] Exceção:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
