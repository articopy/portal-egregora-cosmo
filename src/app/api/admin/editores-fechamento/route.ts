import { NextResponse } from "next/server";
import { execute, newId, query, queryOne, toBool, toMysqlDate, toMysqlDatetime } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import {
  sendEditorMonthlyClosingNotification,
  sendSociosEditorPaymentNotification,
} from "@/lib/services/email";

export async function GET(req: Request) {
  const { error: authError } = await requireAdmin(req);
  if (authError) return authError;

  try {
    const { searchParams } = new URL(req.url);
    const editorId = searchParams.get("editor_id");
    const mesCompetencia = searchParams.get("mes_competencia");

    if (!mesCompetencia) {
      return NextResponse.json(
        { error: "Parâmetro mes_competencia (ex: 2026-09) é obrigatório." },
        { status: 400 }
      );
    }

    if (editorId) {
      const editor = await queryOne<any>(`SELECT * FROM editores WHERE id = ? LIMIT 1`, [editorId]);
      if (!editor) {
        return NextResponse.json({ error: "Editor não encontrado." }, { status: 404 });
      }

      const demandas = await query<any>(
        `SELECT d.id, d.titulo, d.valor, d.status, d.concluido_em, d.created_at,
                d.check_transcricao, d.check_aprovado_criador,
                c.nome_comercial AS canal_nome
         FROM demandas_edicao d
         LEFT JOIN condominos c ON c.id = d.condomino_id
         WHERE d.editor_id = ? AND d.mes_competencia = ?`,
        [editorId, mesCompetencia]
      );

      const concluidas = demandas.filter(
        (d) =>
          d.status === "PRONTO_PUBLICACAO" ||
          d.status === "PUBLICADO" ||
          (toBool(d.check_transcricao) && toBool(d.check_aprovado_criador))
      );

      const isIsento = toBool(editor.isento_contrato);
      const qtdVideos = concluidas.length;
      const valorTotal = isIsento
        ? 0
        : concluidas.reduce(
            (acc, curr) => acc + (curr.valor !== null && curr.valor !== undefined ? Number(curr.valor) : 80),
            0
          );

      const fechamento = await queryOne<any>(
        `SELECT * FROM fechamentos_editores WHERE editor_id = ? AND mes_competencia = ? LIMIT 1`,
        [editorId, mesCompetencia]
      );

      return NextResponse.json({
        editor: {
          ...editor,
          valor_padrao: isIsento ? 0 : Number(editor.valor_padrao ?? 80),
          isento_contrato: isIsento,
        },
        mes_competencia: mesCompetencia,
        qtd_videos: qtdVideos,
        valor_total: valorTotal,
        videos: concluidas.map((c) => ({
          id: c.id,
          titulo: c.titulo,
          canal: c.canal_nome || "Canal Parceiro",
          valor: isIsento ? 0 : c.valor !== null && c.valor !== undefined ? Number(c.valor) : 80,
          concluido_em: c.concluido_em || c.created_at,
        })),
        fechamento: fechamento || {
          status_pagamento: isIsento ? "ISENTO" : "PENDENTE",
          pago_em: null,
          comprovante_url: null,
          observacoes: null,
          extrato_enviado_em: null,
          transacao_id: null,
        },
      });
    }

    const editores = await query<any>(`SELECT * FROM editores ORDER BY nome ASC`);
    const todasDemandas = await query<any>(
      `SELECT id, editor_id, valor, status, check_transcricao, check_aprovado_criador
       FROM demandas_edicao
       WHERE mes_competencia = ?`,
      [mesCompetencia]
    );
    const todosFechamentos = await query<any>(
      `SELECT * FROM fechamentos_editores WHERE mes_competencia = ?`,
      [mesCompetencia]
    );

    const resumo = editores.map((ed) => {
      const demEd = todasDemandas.filter(
        (d) =>
          d.editor_id === ed.id &&
          (d.status === "PRONTO_PUBLICACAO" ||
            d.status === "PUBLICADO" ||
            (toBool(d.check_transcricao) && toBool(d.check_aprovado_criador)))
      );
      const isIsento = toBool(ed.isento_contrato);
      const qtd = demEd.length;
      const total = isIsento
        ? 0
        : demEd.reduce(
            (acc, curr) => acc + (curr.valor !== null && curr.valor !== undefined ? Number(curr.valor) : 80),
            0
          );
      const fech = todosFechamentos.find((f) => f.editor_id === ed.id);

      return {
        editor: {
          ...ed,
          valor_padrao: isIsento ? 0 : Number(ed.valor_padrao ?? 80),
          isento_contrato: isIsento,
        },
        mes_competencia: mesCompetencia,
        qtd_videos: qtd,
        valor_total: total,
        status_pagamento: isIsento ? "ISENTO" : fech?.status_pagamento || "PENDENTE",
        pago_em: fech?.pago_em || null,
        extrato_enviado_em: fech?.extrato_enviado_em || null,
      };
    });

    return NextResponse.json(resumo);
  } catch (err: any) {
    console.error("[API Fechamento] Exceção:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const { error: authError } = await requireAdmin(req);
  if (authError) return authError;

  try {
    const body = await req.json();
    const {
      action,
      editor_id,
      mes_competencia,
      status_pagamento,
      pago_em,
      comprovante_url,
      observacoes,
    } = body;

    if (!editor_id || !mes_competencia) {
      return NextResponse.json(
        { error: "editor_id e mes_competencia são obrigatórios." },
        { status: 400 }
      );
    }

    const editor = await queryOne<any>(`SELECT * FROM editores WHERE id = ? LIMIT 1`, [editor_id]);
    if (!editor) {
      return NextResponse.json({ error: "Editor não encontrado." }, { status: 404 });
    }

    const demandas = await query<any>(
      `SELECT d.id, d.titulo, d.valor, d.status, d.check_transcricao, d.check_aprovado_criador,
              c.nome_comercial AS canal_nome
       FROM demandas_edicao d
       LEFT JOIN condominos c ON c.id = d.condomino_id
       WHERE d.editor_id = ? AND d.mes_competencia = ?`,
      [editor_id, mes_competencia]
    );

    const concluidas = demandas.filter(
      (d) =>
        d.status === "PRONTO_PUBLICACAO" ||
        d.status === "PUBLICADO" ||
        (toBool(d.check_transcricao) && toBool(d.check_aprovado_criador))
    );

    const qtdVideos = concluidas.length;
    const valorTotal = concluidas.reduce((acc, curr) => acc + (Number(curr.valor) || 80), 0);

    if (action === "disparar_extrato_email") {
      const videosFormatados = concluidas.map((c) => ({
        titulo: c.titulo,
        canal: c.canal_nome || "Canal Parceiro",
        valor: Number(c.valor) || 80,
      }));

      await sendEditorMonthlyClosingNotification({
        editorName: editor.nome,
        editorEmail: editor.email,
        chavePix: editor.chave_pix || undefined,
        mesCompetencia: mes_competencia,
        qtdVideos,
        valorTotal,
        videos: videosFormatados,
      });

      const nowStr = toMysqlDatetime(new Date());
      await execute(
        `INSERT INTO fechamentos_editores (id, editor_id, mes_competencia, qtd_videos, valor_total, extrato_enviado_em)
         VALUES (?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           qtd_videos = VALUES(qtd_videos),
           valor_total = VALUES(valor_total),
           extrato_enviado_em = VALUES(extrato_enviado_em)`,
        [newId(), editor_id, mes_competencia, qtdVideos, valorTotal, nowStr]
      );

      const upsertData = await queryOne<any>(
        `SELECT * FROM fechamentos_editores WHERE editor_id = ? AND mes_competencia = ? LIMIT 1`,
        [editor_id, mes_competencia]
      );

      return NextResponse.json({
        success: true,
        message: `Extrato enviado com sucesso para ${editor.email}`,
        fechamento: upsertData,
      });
    }

    const statusAlvo = status_pagamento || "PAGO";
    const dataPagamento = pago_em || (statusAlvo === "PAGO" ? new Date().toISOString() : null);

    const existingFechamento = await queryOne<any>(
      `SELECT id, transacao_id, status_pagamento
       FROM fechamentos_editores
       WHERE editor_id = ? AND mes_competencia = ?
       LIMIT 1`,
      [editor_id, mes_competencia]
    );

    let transacaoId: string | null = existingFechamento?.transacao_id || null;

    if (statusAlvo === "PAGO" && valorTotal > 0) {
      const dataTransacao = toMysqlDate(dataPagamento || new Date()) || new Date().toISOString().split("T")[0];
      const descTransacao = `Pagamento Edição de Vídeos - ${editor.nome} (${mes_competencia})`;

      if (transacaoId) {
        await execute(
          `UPDATE transacoes_financeiras
           SET tipo = 'SAIDA', descricao = ?, valor = ?, categoria = 'Design/Edição',
               status = 'PAGO', data_transacao = ?, mes_referencia = ?
           WHERE id = ?`,
          [descTransacao, valorTotal, dataTransacao, mes_competencia, transacaoId]
        );
      } else {
        const transExistente = await queryOne<any>(
          `SELECT id FROM transacoes_financeiras
           WHERE tipo = 'SAIDA' AND mes_referencia = ? AND LOWER(descricao) LIKE ?
           LIMIT 1`,
          [mes_competencia, `%pagamento edição de vídeos - ${String(editor.nome).toLowerCase()}%`]
        );

        if (transExistente) {
          transacaoId = transExistente.id;
          await execute(
            `UPDATE transacoes_financeiras
             SET descricao = ?, valor = ?, categoria = 'Design/Edição', status = 'PAGO', data_transacao = ?
             WHERE id = ?`,
            [descTransacao, valorTotal, dataTransacao, transacaoId]
          );
        } else {
          transacaoId = newId();
          await execute(
            `INSERT INTO transacoes_financeiras
               (id, tipo, descricao, valor, categoria, status, origem, data_transacao, mes_referencia)
             VALUES (?, 'SAIDA', ?, ?, 'Design/Edição', 'PAGO', 'MANUAL', ?, ?)`,
            [transacaoId, descTransacao, valorTotal, dataTransacao, mes_competencia]
          );
        }
      }
    } else if (statusAlvo === "PENDENTE" && transacaoId) {
      await execute(`DELETE FROM transacoes_financeiras WHERE id = ?`, [transacaoId]);
      transacaoId = null;
    }

    await execute(
      `INSERT INTO fechamentos_editores
         (id, editor_id, mes_competencia, qtd_videos, valor_total, status_pagamento, pago_em, comprovante_url, observacoes, transacao_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         qtd_videos = VALUES(qtd_videos),
         valor_total = VALUES(valor_total),
         status_pagamento = VALUES(status_pagamento),
         pago_em = VALUES(pago_em),
         comprovante_url = VALUES(comprovante_url),
         observacoes = VALUES(observacoes),
         transacao_id = VALUES(transacao_id)`,
      [
        newId(),
        editor_id,
        mes_competencia,
        qtdVideos,
        valorTotal,
        statusAlvo,
        toMysqlDatetime(dataPagamento),
        comprovante_url || null,
        observacoes || null,
        transacaoId,
      ]
    );

    const fechamento = await queryOne<any>(
      `SELECT * FROM fechamentos_editores WHERE editor_id = ? AND mes_competencia = ? LIMIT 1`,
      [editor_id, mes_competencia]
    );

    if (statusAlvo === "PAGO") {
      try {
        const videosFormatados = concluidas.map((c) => ({
          titulo: c.titulo,
          canal: c.canal_nome || "Canal Parceiro",
          valor: Number(c.valor) || 80,
        }));

        await sendSociosEditorPaymentNotification({
          editorName: editor.nome,
          chavePix: editor.chave_pix || undefined,
          mesCompetencia: mes_competencia,
          qtdVideos,
          valorTotal,
          comprovanteUrl: comprovante_url || undefined,
          observacoes: observacoes || undefined,
          dataPagamento,
          videos: videosFormatados,
        });
      } catch (notifyErr) {
        console.error("[API Fechamento] Erro ao notificar sócios:", notifyErr);
      }
    }

    return NextResponse.json({ success: true, fechamento });
  } catch (err: any) {
    console.error("[API Fechamento] Exceção:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
