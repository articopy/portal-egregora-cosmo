import { NextResponse } from "next/server";
import { execute, query, queryOne } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";

export async function GET(request: Request) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const data = await query<any>(
      `SELECT id, nome_comercial, nome_completo, email, drive_folder_url
       FROM condominos
       ORDER BY nome_comercial ASC`
    );
    return NextResponse.json(data);
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const body = await request.json();
    const { condomino_id, drive_folder_url } = body;

    if (!condomino_id) {
      return NextResponse.json({ error: "condomino_id é obrigatório." }, { status: 400 });
    }

    await execute(
      `UPDATE condominos SET drive_folder_url = ? WHERE id = ?`,
      [drive_folder_url || null, condomino_id]
    );

    const updated = await queryOne<any>(
      `SELECT id, nome_comercial, drive_folder_url FROM condominos WHERE id = ? LIMIT 1`,
      [condomino_id]
    );

    if (!updated) {
      return NextResponse.json({ error: "Condômino não encontrado." }, { status: 404 });
    }

    return NextResponse.json(updated);
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
