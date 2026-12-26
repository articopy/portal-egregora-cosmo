import { NextResponse } from "next/server";
import { query, queryOne } from "@/lib/db";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * GET /api/fechamentos
 * Retorna o histórico consolidado de fechamentos financeiros (rateio 70/30 AdSense + Loja)
 * e a contagem atual de condôminos elegíveis para exibição no Dashboard Admin e no Painel do Criador.
 */
export async function GET(request: Request) {
  const { error } = await requireUser(request);
  if (error) return error;

  try {
    const [fechamentos, eligibleRow] = await Promise.all([
      query<any>(
        `SELECT id, mes_referencia, receita_bruta_adsense, receita_liquida_loja,
                retencao_adm_30, fundo_partilha_70, valor_por_condomino,
                qtd_condominos_ativos, observacoes, data_fechamento
         FROM fechamentos_financeiros
         ORDER BY mes_referencia DESC, data_fechamento DESC`
      ),
      queryOne<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM condominos WHERE status = 'ATIVO_ADIMPLENTE'`
      ),
    ]);

    return NextResponse.json({
      fechamentos: fechamentos.map((f) => ({
        ...f,
        receita_bruta_adsense: Number(f.receita_bruta_adsense || 0),
        receita_liquida_loja: Number(f.receita_liquida_loja || 0),
        retencao_adm_30: Number(f.retencao_adm_30 || 0),
        fundo_partilha_70: Number(f.fundo_partilha_70 || 0),
        valor_por_condomino: Number(f.valor_por_condomino || 0),
        qtd_condominos_ativos: Number(f.qtd_condominos_ativos || 0),
      })),
      current_eligible_count: Number(eligibleRow?.cnt || 0),
      monetization: {
        watch_hours_goal: 4000,
        ypp_tier2_approved: true,
      },
    });
  } catch (err: any) {
    console.error("[GET /api/fechamentos]", err);
    return NextResponse.json({ detail: err.message }, { status: 500 });
  }
}
