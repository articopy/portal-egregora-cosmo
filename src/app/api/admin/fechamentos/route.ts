import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const fechamentos = await query<any>(
      `SELECT * FROM fechamentos_financeiros ORDER BY mes_referencia DESC, data_fechamento DESC`
    );
    return NextResponse.json(
      fechamentos.map((f) => ({
        ...f,
        receita_bruta_adsense: Number(f.receita_bruta_adsense || 0),
        receita_liquida_loja: Number(f.receita_liquida_loja || 0),
        retencao_adm_30: Number(f.retencao_adm_30 || 0),
        fundo_partilha_70: Number(f.fundo_partilha_70 || 0),
        valor_por_condomino: Number(f.valor_por_condomino || 0),
        qtd_condominos_ativos: Number(f.qtd_condominos_ativos || 0),
      }))
    );
  } catch (err: any) {
    return NextResponse.json({ detail: err.message }, { status: 500 });
  }
}
