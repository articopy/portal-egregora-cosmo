import { NextResponse } from "next/server";
import { execute, newId, query } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";

export async function GET(request: Request) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const rows = await query<any>(
      `SELECT id, tipo, mensagem, usuario_email, timestamp
       FROM system_logs
       ORDER BY timestamp DESC
       LIMIT 50`
    );
    return NextResponse.json(rows);
  } catch (err: any) {
    console.error("[Admin Logs GET] Erro:", err);
    return NextResponse.json({ detail: "Erro ao consultar logs." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const { user, error } = await requireAdmin(request);
  if (error || !user) return error!;

  try {
    const body = await request.json().catch(() => ({}));
    const tipo = typeof body.tipo === "string" ? body.tipo.slice(0, 50) : "INFO";
    const mensagem = typeof body.mensagem === "string" ? body.mensagem.trim() : "";

    if (!mensagem) {
      return NextResponse.json({ detail: "Mensagem de log obrigatória." }, { status: 400 });
    }

    const id = newId();
    await execute(
      `INSERT INTO system_logs (id, tipo, mensagem, usuario_email) VALUES (?, ?, ?, ?)`,
      [id, tipo, mensagem, user.email]
    );

    return NextResponse.json({ id, tipo, mensagem, usuario_email: user.email }, { status: 201 });
  } catch (err: any) {
    console.error("[Admin Logs POST] Erro:", err);
    return NextResponse.json({ detail: "Erro ao salvar log." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    await execute(`DELETE FROM system_logs`);
    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error("[Admin Logs DELETE] Erro:", err);
    return NextResponse.json({ detail: "Erro ao limpar logs." }, { status: 500 });
  }
}
