import { NextResponse } from "next/server";
import { deleteMonthlyFinancialSplit, runMonthlyFinancialSplit } from "@/lib/services/split";
import { requireAdmin } from "@/lib/auth";

export async function POST(request: Request) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const body = await request.json();
    const mesReferencia = body.mes_referencia;
    const receitaBrutaAdsense = body.receita_bruta_adsense;
    const receitaLiquidaLoja = body.receita_liquida_loja;
    const observacoes = body.observacoes;

    if (!mesReferencia || receitaBrutaAdsense === undefined || receitaBrutaAdsense === null) {
      return NextResponse.json(
        { detail: "Mês de referência e receita bruta do AdSense são requeridos." },
        { status: 400 }
      );
    }

    const result = await runMonthlyFinancialSplit(
      String(mesReferencia),
      Number(receitaBrutaAdsense),
      {
        receitaLiquidaLoja:
          receitaLiquidaLoja !== undefined && receitaLiquidaLoja !== null && receitaLiquidaLoja !== ""
            ? Number(receitaLiquidaLoja)
            : 0,
        observacoes: observacoes ? String(observacoes) : null,
      }
    );
    return NextResponse.json(result);
  } catch (err: any) {
    console.error("Closing execution error:", err);
    return NextResponse.json({ detail: err.message }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const { searchParams } = new URL(request.url);
    const idParam = searchParams.get("id");
    const id = Number(idParam);
    if (!idParam || !Number.isFinite(id) || id <= 0) {
      return NextResponse.json({ detail: "ID do fechamento inválido." }, { status: 400 });
    }

    const res = await deleteMonthlyFinancialSplit(id);
    if (!res.deleted) {
      return NextResponse.json({ detail: "Fechamento não encontrado." }, { status: 404 });
    }
    return NextResponse.json({ success: true, ...res });
  } catch (err: any) {
    console.error("Closing delete error:", err);
    return NextResponse.json({ detail: err.message }, { status: 500 });
  }
}
