import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { 
  sendEditorMonthlyClosingNotification,
  sendSociosEditorPaymentNotification 
} from "@/lib/services/email";

export async function GET(req: Request) {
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

    // Se editorId for fornecido, traz o detalhamento desse editor
    if (editorId) {
      // 1. Dados do editor
      const { data: editor, error: editorErr } = await supabase
        .from("editores")
        .select("*")
        .eq("id", editorId)
        .single();

      if (editorErr || !editor) {
        return NextResponse.json({ error: "Editor não encontrado." }, { status: 404 });
      }

      // 2. Buscar demandas homologadas do editor no mês
      const { data: demandas, error: demErr } = await supabase
        .from("demandas_edicao")
        .select(`
          id,
          titulo,
          valor,
          status,
          concluido_em,
          created_at,
          check_transcricao,
          check_aprovado_criador,
          condomino:condominos(id, nome_comercial)
        `)
        .eq("editor_id", editorId)
        .eq("mes_competencia", mesCompetencia);

      if (demErr) {
        return NextResponse.json({ error: demErr.message }, { status: 500 });
      }

      // Filtra demandas que cumpriram os checks ou status pronto/publicado
      const concluidas = (demandas || []).filter(
        (d: any) =>
          d.status === "PRONTO_PUBLICACAO" ||
          d.status === "PUBLICADO" ||
          (d.check_transcricao && d.check_aprovado_criador)
      );

      const qtdVideos = concluidas.length;
      const valorTotal = concluidas.reduce(
        (acc: number, curr: any) => acc + (Number(curr.valor) || 80),
        0
      );

      // 3. Buscar fechamento registrado (se houver)
      const { data: fechamento } = await supabase
        .from("fechamentos_editores")
        .select("*")
        .eq("editor_id", editorId)
        .eq("mes_competencia", mesCompetencia)
        .maybeSingle();

      return NextResponse.json({
        editor,
        mes_competencia: mesCompetencia,
        qtd_videos: qtdVideos,
        valor_total: valorTotal,
        videos: concluidas.map((c: any) => ({
          id: c.id,
          titulo: c.titulo,
          canal: c.condomino?.nome_comercial || "Canal Parceiro",
          valor: Number(c.valor) || 80,
          concluido_em: c.concluido_em || c.created_at,
        })),
        fechamento: fechamento || {
          status_pagamento: "PENDENTE",
          pago_em: null,
          comprovante_url: null,
          observacoes: null,
          extrato_enviado_em: null,
          transacao_id: null,
        },
      });
    }

    // Caso não passe editorId, lista o consolidado de todos os editores ativos no mês
    const { data: editores } = await supabase
      .from("editores")
      .select("*")
      .order("nome", { ascending: true });

    const { data: todasDemandas } = await supabase
      .from("demandas_edicao")
      .select("id, editor_id, valor, status, check_transcricao, check_aprovado_criador")
      .eq("mes_competencia", mesCompetencia);

    const { data: todosFechamentos } = await supabase
      .from("fechamentos_editores")
      .select("*")
      .eq("mes_competencia", mesCompetencia);

    const resumo = (editores || []).map((ed: any) => {
      const demEd = (todasDemandas || []).filter(
        (d: any) =>
          d.editor_id === ed.id &&
          (d.status === "PRONTO_PUBLICACAO" ||
            d.status === "PUBLICADO" ||
            (d.check_transcricao && d.check_aprovado_criador))
      );
      const qtd = demEd.length;
      const total = demEd.reduce(
        (acc: number, curr: any) => acc + (Number(curr.valor) || 80),
        0
      );
      const fech = (todosFechamentos || []).find((f: any) => f.editor_id === ed.id);

      return {
        editor: ed,
        mes_competencia: mesCompetencia,
        qtd_videos: qtd,
        valor_total: total,
        status_pagamento: fech?.status_pagamento || "PENDENTE",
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

    // 1. Buscar dados do editor
    const { data: editor, error: edErr } = await supabase
      .from("editores")
      .select("*")
      .eq("id", editor_id)
      .single();

    if (edErr || !editor) {
      return NextResponse.json({ error: "Editor não encontrado." }, { status: 404 });
    }

    // 2. Apurar demandas do mês
    const { data: demandas } = await supabase
      .from("demandas_edicao")
      .select(`
        id,
        titulo,
        valor,
        status,
        check_transcricao,
        check_aprovado_criador,
        condomino:condominos(nome_comercial)
      `)
      .eq("editor_id", editor_id)
      .eq("mes_competencia", mes_competencia);

    const concluidas = (demandas || []).filter(
      (d: any) =>
        d.status === "PRONTO_PUBLICACAO" ||
        d.status === "PUBLICADO" ||
        (d.check_transcricao && d.check_aprovado_criador)
    );

    const qtdVideos = concluidas.length;
    const valorTotal = concluidas.reduce(
      (acc: number, curr: any) => acc + (Number(curr.valor) || 80),
      0
    );

    // Ação: Disparar Extrato Mensal por E-mail
    if (action === "disparar_extrato_email") {
      const videosFormatados = concluidas.map((c: any) => ({
        titulo: c.titulo,
        canal: c.condomino?.nome_comercial || "Canal Parceiro",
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

      // Atualiza timestamp do envio no fechamento
      const { data: upsertData, error: upsertErr } = await supabase
        .from("fechamentos_editores")
        .upsert(
          {
            editor_id,
            mes_competencia,
            qtd_videos: qtdVideos,
            valor_total: valorTotal,
            extrato_enviado_em: new Date().toISOString(),
          },
          { onConflict: "editor_id,mes_competencia" }
        )
        .select()
        .single();

      if (upsertErr) {
        console.error("[API Fechamento] Erro ao salvar fechamento após e-mail:", upsertErr);
      }

      return NextResponse.json({
        success: true,
        message: `Extrato enviado com sucesso para ${editor.email}`,
        fechamento: upsertData,
      });
    }

    // Ação: Liquidar ou Atualizar Status de Pagamento
    const statusAlvo = status_pagamento || "PAGO";
    const dataPagamento = pago_em || (statusAlvo === "PAGO" ? new Date().toISOString() : null);

    // Buscar fechamento existente para verificar transacao_id vinculada
    const { data: existingFechamento } = await supabase
      .from("fechamentos_editores")
      .select("id, transacao_id, status_pagamento")
      .eq("editor_id", editor_id)
      .eq("mes_competencia", mes_competencia)
      .maybeSingle();

    let transacaoId: string | null = existingFechamento?.transacao_id || null;

    if (statusAlvo === "PAGO" && valorTotal > 0) {
      const dataTransacao = dataPagamento
        ? new Date(dataPagamento).toISOString().split("T")[0]
        : new Date().toISOString().split("T")[0];
      const descTransacao = `Pagamento Edição de Vídeos - ${editor.nome} (${mes_competencia})`;

      if (transacaoId) {
        // Atualiza transação existente no financeiro
        const { error: updErr } = await supabase
          .from("transacoes_financeiras")
          .update({
            tipo: "SAIDA",
            descricao: descTransacao,
            valor: valorTotal,
            categoria: "Design/Edição",
            status: "PAGO",
            data_transacao: dataTransacao,
            mes_referencia: mes_competencia,
          })
          .eq("id", transacaoId);

        if (updErr) {
          console.error("[API Fechamento] Erro ao atualizar transação financeira existente:", updErr);
        }
      } else {
        // Verifica se já existe uma transação idêntica para evitar duplicidade
        const { data: transExistente } = await supabase
          .from("transacoes_financeiras")
          .select("id")
          .eq("tipo", "SAIDA")
          .eq("mes_referencia", mes_competencia)
          .ilike("descricao", `%Pagamento Edição de Vídeos - ${editor.nome}%`)
          .maybeSingle();

        if (transExistente) {
          transacaoId = transExistente.id;
          await supabase
            .from("transacoes_financeiras")
            .update({
              descricao: descTransacao,
              valor: valorTotal,
              categoria: "Design/Edição",
              status: "PAGO",
              data_transacao: dataTransacao,
            })
            .eq("id", transacaoId);
        } else {
          // Cria nova transação no Financeiro
          const { data: novaTransacao, error: transErr } = await supabase
            .from("transacoes_financeiras")
            .insert({
              tipo: "SAIDA",
              descricao: descTransacao,
              valor: valorTotal,
              categoria: "Design/Edição",
              status: "PAGO",
              data_transacao: dataTransacao,
              mes_referencia: mes_competencia,
            })
            .select("id")
            .single();

          if (transErr) {
            console.error("[API Fechamento] Erro ao criar transação financeira:", transErr);
          } else if (novaTransacao) {
            transacaoId = novaTransacao.id;
          }
        }
      }
    } else if (statusAlvo === "PENDENTE" && transacaoId) {
      // Se revertido para PENDENTE, remove a despesa do financeiro geral
      await supabase
        .from("transacoes_financeiras")
        .delete()
        .eq("id", transacaoId);
      transacaoId = null;
    }

    const { data: fechamento, error: saveErr } = await supabase
      .from("fechamentos_editores")
      .upsert(
        {
          editor_id,
          mes_competencia,
          qtd_videos: qtdVideos,
          valor_total: valorTotal,
          status_pagamento: statusAlvo,
          pago_em: dataPagamento,
          comprovante_url: comprovante_url || null,
          observacoes: observacoes || null,
          transacao_id: transacaoId,
        },
        { onConflict: "editor_id,mes_competencia" }
      )
      .select()
      .single();

    if (saveErr) {
      console.error("[API Fechamento] Erro ao salvar status de pagamento:", saveErr);
      return NextResponse.json({ error: saveErr.message }, { status: 500 });
    }

    // Disparo automático de e-mail informativo aos Sócios (tabela 'socios')
    if (statusAlvo === "PAGO") {
      try {
        const videosFormatados = concluidas.map((c: any) => ({
          titulo: c.titulo,
          canal: c.condomino?.nome_comercial || "Canal Parceiro",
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
        console.error("[API Fechamento] Erro ao enviar e-mail de notificação para os sócios:", notifyErr);
      }
    }

    return NextResponse.json({
      success: true,
      fechamento,
    });
  } catch (err: any) {
    console.error("[API Fechamento] Exceção:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
