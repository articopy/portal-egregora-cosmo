import { execute, newId, query, queryOne } from "../db";

export async function runMonthlyFinancialSplit(
  mesReferencia: string,
  receitaBrutaAdsense: number
): Promise<any> {
  const retencaoAdm30 = receitaBrutaAdsense * 0.3;
  const fundoPartilha70 = receitaBrutaAdsense * 0.7;

  const eligibleCondominos = await query<any>(
    `SELECT * FROM condominos WHERE status = ?`,
    ["ATIVO_ADIMPLENTE"]
  );

  const countEligible = eligibleCondominos.length;
  const valorPorCondomino = countEligible > 0 ? fundoPartilha70 / countEligible : 0.0;

  const insertRes = await execute(
    `INSERT INTO fechamentos_financeiros
       (mes_referencia, receita_bruta_adsense, retencao_adm_30, fundo_partilha_70, valor_por_condomino, qtd_condominos_ativos)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      mesReferencia,
      receitaBrutaAdsense,
      retencaoAdm30,
      fundoPartilha70,
      valorPorCondomino,
      countEligible,
    ]
  );

  const fechamento = await queryOne<any>(
    `SELECT * FROM fechamentos_financeiros WHERE id = ?`,
    [insertRes.insertId]
  );

  if (!fechamento) {
    throw new Error("Failed to save fechamento financeiro.");
  }

  if (retencaoAdm30 > 0) {
    try {
      await execute(
        `INSERT INTO transacoes_financeiras
           (id, tipo, descricao, valor, categoria, status, origem, mes_referencia, data_transacao)
         VALUES (?, 'ENTRADA', ?, ?, 'Retenção 30% Adsense', 'PAGO', 'MANUAL', ?, ?)`,
        [
          newId(),
          `Retenção 30% Adsense - Ref: ${mesReferencia}`,
          retencaoAdm30,
          mesReferencia,
          new Date().toISOString().split("T")[0],
        ]
      );
    } catch (txErr) {
      console.error("Failed to insert Adsense retention transaction:", txErr);
    }
  }

  return {
    id: fechamento.id,
    mes_referencia: fechamento.mes_referencia,
    receita_bruta_adsense: fechamento.receita_bruta_adsense,
    retencao_adm_30: fechamento.retencao_adm_30,
    fundo_partilha_70: fechamento.fundo_partilha_70,
    valor_por_condomino: fechamento.valor_por_condomino,
    qtd_condominos_ativos: fechamento.qtd_condominos_ativos,
    data_fechamento: fechamento.data_fechamento,
    eligible_list: eligibleCondominos.map((c) => c.nome_comercial),
  };
}
