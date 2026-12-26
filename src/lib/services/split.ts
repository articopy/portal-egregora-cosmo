import { execute, newId, query, queryOne, toMysqlDatetime } from "../db";

export interface MonthlySplitOptions {
  receitaLiquidaLoja?: number;
  observacoes?: string | null;
}

export async function runMonthlyFinancialSplit(
  mesReferencia: string,
  receitaBrutaAdsense: number,
  options?: MonthlySplitOptions
): Promise<any> {
  const mes = String(mesReferencia || "").trim();
  if (!/^\d{4}-\d{2}$/.test(mes)) {
    throw new Error("Mês de referência inválido. Use o formato AAAA-MM (ex: 2026-12).");
  }

  const adsenseBruto = Number(receitaBrutaAdsense);
  if (!Number.isFinite(adsenseBruto) || adsenseBruto < 0) {
    throw new Error("Receita bruta AdSense deve ser um número igual ou maior que zero.");
  }

  const receitaLiquidaLoja = Number(options?.receitaLiquidaLoja ?? 0);
  const lojaLiquida = Number.isFinite(receitaLiquidaLoja) && receitaLiquidaLoja > 0 ? receitaLiquidaLoja : 0;
  const observacoes = options?.observacoes ? String(options.observacoes).trim().slice(0, 1000) : null;

  const retencaoAdm30 = Number((adsenseBruto * 0.3).toFixed(2));
  const fundoPartilha70 = Number((adsenseBruto * 0.7).toFixed(2));

  const eligibleCondominos = await query<any>(
    `SELECT * FROM condominos WHERE status = ?`,
    ["ATIVO_ADIMPLENTE"]
  );

  const countEligible = eligibleCondominos.length;
  const valorPorCondomino =
    countEligible > 0 ? Number((fundoPartilha70 / countEligible).toFixed(2)) : 0.0;

  // Upsert por mes_referencia: atualiza se o mês já tiver fechamento (evitando duplicidade no gráfico)
  const existingRows = await query<any>(
    `SELECT id FROM fechamentos_financeiros WHERE mes_referencia = ? ORDER BY id DESC`,
    [mes]
  );

  let savedId: number;
  const nowSql = toMysqlDatetime(new Date());

  if (existingRows.length > 0) {
    savedId = Number(existingRows[0].id);
    await execute(
      `UPDATE fechamentos_financeiros
       SET receita_bruta_adsense = ?,
           receita_liquida_loja = ?,
           retencao_adm_30 = ?,
           fundo_partilha_70 = ?,
           valor_por_condomino = ?,
           qtd_condominos_ativos = ?,
           observacoes = ?,
           data_fechamento = ?
       WHERE id = ?`,
      [
        adsenseBruto,
        lojaLiquida,
        retencaoAdm30,
        fundoPartilha70,
        valorPorCondomino,
        countEligible,
        observacoes,
        nowSql,
        savedId,
      ]
    );

    // Remove eventuais registros duplicados legados para o mesmo mes_referencia
    if (existingRows.length > 1) {
      const duplicateIds = existingRows.slice(1).map((r) => Number(r.id));
      await execute(
        `DELETE FROM fechamentos_financeiros WHERE id IN (${duplicateIds.map(() => "?").join(",")})`,
        duplicateIds
      );
    }
  } else {
    const insertRes = await execute(
      `INSERT INTO fechamentos_financeiros
         (mes_referencia, receita_bruta_adsense, receita_liquida_loja, retencao_adm_30, fundo_partilha_70, valor_por_condomino, qtd_condominos_ativos, observacoes, data_fechamento)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        mes,
        adsenseBruto,
        lojaLiquida,
        retencaoAdm30,
        fundoPartilha70,
        valorPorCondomino,
        countEligible,
        observacoes,
        nowSql,
      ]
    );
    savedId = Number(insertRes.insertId);
  }

  const fechamento = await queryOne<any>(
    `SELECT * FROM fechamentos_financeiros WHERE id = ?`,
    [savedId]
  );

  if (!fechamento) {
    throw new Error("Falha ao salvar fechamento financeiro.");
  }

  // Sincroniza lançamento correspondente de Retenção 30% Adsense sem duplicar
  try {
    const existingTx = await queryOne<any>(
      `SELECT id FROM transacoes_financeiras
       WHERE categoria = 'Retenção 30% Adsense' AND mes_referencia = ?
       ORDER BY created_at DESC LIMIT 1`,
      [mes]
    );

    if (retencaoAdm30 > 0) {
      const desc = `Retenção 30% Adsense - Ref: ${mes}`;
      if (existingTx) {
        await execute(
          `UPDATE transacoes_financeiras SET valor = ?, descricao = ? WHERE id = ?`,
          [retencaoAdm30, desc, existingTx.id]
        );
      } else {
        await execute(
          `INSERT INTO transacoes_financeiras
             (id, tipo, descricao, valor, categoria, status, origem, mes_referencia, data_transacao)
           VALUES (?, 'ENTRADA', ?, ?, 'Retenção 30% Adsense', 'PAGO', 'MANUAL', ?, ?)`,
          [
            newId(),
            desc,
            retencaoAdm30,
            mes,
            new Date().toISOString().split("T")[0],
          ]
        );
      }
    } else if (existingTx) {
      await execute(`DELETE FROM transacoes_financeiras WHERE id = ?`, [existingTx.id]);
    }
  } catch (txErr) {
    console.error("Failed to sync Adsense retention transaction:", txErr);
  }

  return {
    id: fechamento.id,
    mes_referencia: fechamento.mes_referencia,
    receita_bruta_adsense: Number(fechamento.receita_bruta_adsense || 0),
    receita_liquida_loja: Number(fechamento.receita_liquida_loja || 0),
    retencao_adm_30: Number(fechamento.retencao_adm_30 || 0),
    fundo_partilha_70: Number(fechamento.fundo_partilha_70 || 0),
    valor_por_condomino: Number(fechamento.valor_por_condomino || 0),
    qtd_condominos_ativos: Number(fechamento.qtd_condominos_ativos || 0),
    observacoes: fechamento.observacoes || null,
    data_fechamento: fechamento.data_fechamento,
    updated_existing: existingRows.length > 0,
    eligible_list: eligibleCondominos.map((c) => c.nome_comercial),
  };
}

export async function deleteMonthlyFinancialSplit(id: number): Promise<{ deleted: boolean; mes_referencia?: string }> {
  const row = await queryOne<any>(`SELECT * FROM fechamentos_financeiros WHERE id = ? LIMIT 1`, [id]);
  if (!row) {
    return { deleted: false };
  }

  await execute(`DELETE FROM fechamentos_financeiros WHERE id = ?`, [id]);

  // Remove a transação automática de retenção 30% se não restar outro fechamento para o mesmo mês
  try {
    const remaining = await queryOne<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM fechamentos_financeiros WHERE mes_referencia = ?`,
      [row.mes_referencia]
    );
    if (Number(remaining?.cnt || 0) === 0) {
      await execute(
        `DELETE FROM transacoes_financeiras
         WHERE categoria = 'Retenção 30% Adsense' AND mes_referencia = ? AND origem = 'MANUAL'`,
        [row.mes_referencia]
      );
    }
  } catch (err) {
    console.error("Failed to remove linked Adsense retention transaction:", err);
  }

  return { deleted: true, mes_referencia: row.mes_referencia };
}
