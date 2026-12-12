import { NextResponse } from "next/server";
import crypto from "crypto";
import { execute, newId, query, queryOne, toBool, toMysqlDatetime } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";

export async function GET(request: Request) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const rows = await query<any>(
      `SELECT c.*,
              cd.id AS cond_id,
              cd.nome_comercial AS cond_nome_comercial,
              cd.email AS cond_email,
              cd.status AS cond_status
       FROM convites_onboarding c
       LEFT JOIN condominos cd ON cd.id = c.condomino_id
       ORDER BY c.criado_em DESC`
    );

    const formatted = rows.map((r) => ({
      id: r.id,
      token: r.token,
      email: r.email,
      nome_destinatario: r.nome_destinatario,
      criado_por: r.criado_por,
      usado: toBool(r.usado),
      usado_em: r.usado_em,
      condomino_id: r.condomino_id,
      expira_em: r.expira_em,
      criado_em: r.criado_em,
      condomino: r.cond_id
        ? {
            id: r.cond_id,
            nome_comercial: r.cond_nome_comercial,
            email: r.cond_email,
            status: r.cond_status,
          }
        : null,
    }));

    return NextResponse.json(formatted);
  } catch (err: any) {
    return NextResponse.json({ detail: err.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const { user, error } = await requireAdmin(request);
  if (error || !user) return error!;

  try {
    const body = await request.json();
    const { email, nome_destinatario, dias_validade = 7 } = body;

    const token = crypto.randomBytes(24).toString("hex");
    const validadeDias = Math.max(1, Math.min(30, Number(dias_validade) || 7));
    const expiraEm = new Date();
    expiraEm.setDate(expiraEm.getDate() + validadeDias);

    const id = newId();
    await execute(
      `INSERT INTO convites_onboarding
         (id, token, email, nome_destinatario, criado_por, usado, expira_em)
       VALUES (?, ?, ?, ?, ?, 0, ?)`,
      [
        id,
        token,
        email ? String(email).trim().toLowerCase() : null,
        nome_destinatario ? String(nome_destinatario).trim() : null,
        user.email || "admin",
        toMysqlDatetime(expiraEm),
      ]
    );

    const novoConvite = await queryOne<any>(
      `SELECT * FROM convites_onboarding WHERE id = ? LIMIT 1`,
      [id]
    );

    return NextResponse.json(
      { ...novoConvite, usado: toBool(novoConvite?.usado) },
      { status: 201 }
    );
  } catch (err: any) {
    return NextResponse.json({ detail: err.message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ detail: "ID do convite não informado." }, { status: 400 });
    }

    await execute(`DELETE FROM convites_onboarding WHERE id = ?`, [id]);
    return NextResponse.json({ status: "success", message: "Convite removido com sucesso." });
  } catch (err: any) {
    return NextResponse.json({ detail: err.message }, { status: 500 });
  }
}
