import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getAsaasBalance } from "@/lib/services/asaas";
import { query } from "@/lib/db";

export async function GET(request: Request) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const asaasBalanceData = await getAsaasBalance();

    const allPagas = await query<{ tipo: string; valor: number }>(
      `SELECT tipo, valor FROM transacoes_financeiras WHERE status = 'PAGO'`
    );

    let totalEntradasAcumulado = 0;
    let totalSaidasAcumulado = 0;

    for (const t of allPagas) {
      if (t.tipo === "ENTRADA") totalEntradasAcumulado += Number(t.valor) || 0;
      else if (t.tipo === "SAIDA") totalSaidasAcumulado += Number(t.valor) || 0;
    }

    const saldoSistemaAcumulado = totalEntradasAcumulado - totalSaidasAcumulado;
    const saldoAsaasReal = asaasBalanceData.balance;
    const diferencaConciliacao = Number((saldoAsaasReal - saldoSistemaAcumulado).toFixed(2));

    return NextResponse.json({
      success: true,
      saldoAsaasReal,
      saldoAsaasBloqueado: asaasBalanceData.blockedAmount || 0,
      saldoAsaasTotal: asaasBalanceData.totalAmount || saldoAsaasReal,
      saldoSistemaAcumulado,
      totalEntradasAcumulado,
      totalSaidasAcumulado,
      diferencaConciliacao,
      isConciliado: Math.abs(diferencaConciliacao) < 0.01,
      isMock: asaasBalanceData.isMock,
    });
  } catch (err: any) {
    console.error("Erro na rota asaas-balance:", err);
    return NextResponse.json({ detail: err.message || "Erro ao consultar saldo Asaas." }, { status: 500 });
  }
}
