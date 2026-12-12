import { NextResponse } from "next/server";
import { execute, queryOne, toMysqlDate } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const { id } = await params;
    await execute(`DELETE FROM transacoes_financeiras WHERE id = ?`, [id]);
    return NextResponse.json({ success: true, message: "Transação excluída com sucesso." });
  } catch (err: any) {
    return NextResponse.json({ detail: err.message }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const { id } = await params;
    const body = await request.json();
    const { status, descricao, valor, categoria, data_transacao } = body;

    const sets: string[] = [];
    const values: any[] = [];
    if (status) {
      sets.push("status = ?");
      values.push(status);
    }
    if (descricao) {
      sets.push("descricao = ?");
      values.push(descricao);
    }
    if (typeof valor === "number" && valor > 0) {
      sets.push("valor = ?");
      values.push(valor);
    }
    if (categoria) {
      sets.push("categoria = ?");
      values.push(categoria);
    }
    if (data_transacao) {
      const dataStr = toMysqlDate(data_transacao);
      const transacaoData = new Date(data_transacao);
      const year = transacaoData.getFullYear();
      const month = String(transacaoData.getMonth() + 1).padStart(2, "0");
      sets.push("data_transacao = ?", "mes_referencia = ?");
      values.push(dataStr, `${year}-${month}`);
    }

    if (sets.length > 0) {
      values.push(id);
      await execute(`UPDATE transacoes_financeiras SET ${sets.join(", ")} WHERE id = ?`, values);
    }

    const updated = await queryOne<any>(
      `SELECT * FROM transacoes_financeiras WHERE id = ? LIMIT 1`,
      [id]
    );
    if (!updated) {
      return NextResponse.json({ detail: "Transação não encontrada." }, { status: 404 });
    }

    return NextResponse.json({
      ...updated,
      data_transacao: toMysqlDate(updated.data_transacao),
    });
  } catch (err: any) {
    return NextResponse.json({ detail: err.message }, { status: 500 });
  }
}
