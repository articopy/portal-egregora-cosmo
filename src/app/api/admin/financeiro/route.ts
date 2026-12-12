import { NextResponse } from "next/server";
import { execute, newId, query, queryOne, toMysqlDate } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";

export async function GET(request: Request) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const { searchParams } = new URL(request.url);
    const mes = searchParams.get("mes");
    const tipo = searchParams.get("tipo");
    const status = searchParams.get("status");

    const where: string[] = [];
    const params: any[] = [];

    if (mes) {
      where.push("(mes_referencia = ? OR status = 'PENDENTE_APROVACAO')");
      params.push(mes);
    }
    if (tipo) {
      where.push("tipo = ?");
      params.push(tipo);
    }
    if (status) {
      where.push("status = ?");
      params.push(status);
    }

    const sql = `SELECT * FROM transacoes_financeiras ${
      where.length ? `WHERE ${where.join(" AND ")}` : ""
    } ORDER BY data_transacao DESC, created_at DESC`;

    const transacoes = await query<any>(sql, params);
    return NextResponse.json(
      transacoes.map((t) => ({
        ...t,
        data_transacao: toMysqlDate(t.data_transacao),
      }))
    );
  } catch (err: any) {
    return NextResponse.json({ detail: err.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const body = await request.json();
    const { tipo, descricao, valor, categoria, status, data_transacao } = body;

    if (!tipo || !["ENTRADA", "SAIDA"].includes(tipo)) {
      return NextResponse.json({ detail: "Tipo inválido. Deve ser 'ENTRADA' ou 'SAIDA'." }, { status: 400 });
    }
    if (!descricao || String(descricao).trim() === "") {
      return NextResponse.json({ detail: "Descrição obrigatória." }, { status: 400 });
    }
    if (typeof valor !== "number" || valor <= 0) {
      return NextResponse.json({ detail: "Valor inválido. Deve ser maior que 0." }, { status: 400 });
    }
    if (!categoria || String(categoria).trim() === "") {
      return NextResponse.json({ detail: "Categoria obrigatória." }, { status: 400 });
    }

    const transacaoData = new Date(data_transacao || new Date());
    const year = transacaoData.getFullYear();
    const month = String(transacaoData.getMonth() + 1).padStart(2, "0");
    const mes_referencia = `${year}-${month}`;
    const dataStr = toMysqlDate(transacaoData) || new Date().toISOString().split("T")[0];

    const id = newId();
    await execute(
      `INSERT INTO transacoes_financeiras
         (id, tipo, descricao, valor, categoria, status, origem, mes_referencia, data_transacao)
       VALUES (?, ?, ?, ?, ?, ?, 'MANUAL', ?, ?)`,
      [id, tipo, descricao.trim(), valor, categoria.trim(), status || "PAGO", mes_referencia, dataStr]
    );

    const newTransacao = await queryOne<any>(
      `SELECT * FROM transacoes_financeiras WHERE id = ? LIMIT 1`,
      [id]
    );

    return NextResponse.json(
      { ...newTransacao, data_transacao: toMysqlDate(newTransacao?.data_transacao) },
      { status: 201 }
    );
  } catch (err: any) {
    return NextResponse.json({ detail: err.message }, { status: 500 });
  }
}
