import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { sendEditorNewDemandNotification } from "@/lib/services/email";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const editorId = searchParams.get("editor_id");
    const condominoId = searchParams.get("condomino_id");
    const mesCompetencia = searchParams.get("mes_competencia");
    const status = searchParams.get("status");

    let query = supabase
      .from("demandas_edicao")
      .select(`
        *,
        condomino:condominos(id, nome_comercial, nome_completo, email),
        editor:editores(id, nome, email, telefone, chave_pix, valor_padrao)
      `)
      .order("created_at", { ascending: false });

    if (editorId) {
      query = query.eq("editor_id", editorId);
    }
    if (condominoId) {
      query = query.eq("condomino_id", condominoId);
    }
    if (mesCompetencia) {
      query = query.eq("mes_competencia", mesCompetencia);
    }
    if (status) {
      query = query.eq("status", status);
    }

    const { data, error } = await query;

    if (error) {
      console.error("[API Demandas] Erro ao buscar demandas:", error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json(data || []);
  } catch (err: any) {
    console.error("[API Demandas] Exceção:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      condomino_id,
      editor_id,
      titulo,
      drive_folder_url,
      prazo_estimado,
      valor,
      instrucoes,
      status,
      mes_competencia,
      disparar_email = false,
    } = body;

    if (!titulo || !drive_folder_url) {
      return NextResponse.json(
        { error: "Título da pauta e link do Google Drive são obrigatórios." },
        { status: 400 }
      );
    }

    const today = new Date();
    const defaultCompetencia =
      mes_competencia ||
      `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;

    const { data: demanda, error } = await supabase
      .from("demandas_edicao")
      .insert([
        {
          condomino_id: condomino_id || null,
          editor_id: editor_id || null,
          titulo,
          drive_folder_url,
          prazo_estimado: prazo_estimado || null,
          valor: valor !== undefined ? Number(valor) : 80,
          instrucoes: instrucoes || null,
          status: status || "BRUTOS_DISPONIVEIS",
          mes_competencia: defaultCompetencia,
          check_transcricao: false,
          check_aprovado_criador: false,
        },
      ])
      .select(`
        *,
        condomino:condominos(id, nome_comercial, nome_completo, email),
        editor:editores(id, nome, email, telefone, chave_pix)
      `)
      .single();

    if (error) {
      console.error("[API Demandas] Erro ao criar demanda:", error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    // Se solicitado para salvar como a pasta padrão do criador no Drive
    if (body.salvar_como_drive_padrao && condomino_id && drive_folder_url) {
      try {
        await supabase
          .from("condominos")
          .update({ drive_folder_url })
          .eq("id", condomino_id);
      } catch (driveErr) {
        console.warn("[API Demandas] Falha ao atualizar drive_folder_url do condômino:", driveErr);
      }
    }

    // Se solicitado o disparo imediato de e-mail e houver editor com e-mail
    if (disparar_email && demanda.editor?.email) {
      try {
        let prazoFormatado = "A combinar";
        if (demanda.prazo_estimado) {
          const parts = demanda.prazo_estimado.split("-");
          if (parts.length === 3) {
            prazoFormatado = `${parts[2]}/${parts[1]}/${parts[0]}`;
          }
        }

        await sendEditorNewDemandNotification({
          editorName: demanda.editor.nome,
          editorEmail: demanda.editor.email,
          canalNome: demanda.condomino?.nome_comercial || "Canal Parceiro",
          tituloPauta: demanda.titulo,
          driveUrl: demanda.drive_folder_url,
          prazoFormatado,
          valorUnitario: Number(demanda.valor || 80),
          instrucoes: demanda.instrucoes || undefined,
        });

        await supabase
          .from("demandas_edicao")
          .update({
            notificacao_email_enviada: true,
            notificacao_email_enviada_em: new Date().toISOString(),
          })
          .eq("id", demanda.id);

        demanda.notificacao_email_enviada = true;
        demanda.notificacao_email_enviada_em = new Date().toISOString();
      } catch (emailErr) {
        console.error("[API Demandas] Erro ao enviar e-mail da demanda:", emailErr);
      }
    }

    return NextResponse.json(demanda, { status: 201 });
  } catch (err: any) {
    console.error("[API Demandas] Exceção:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const body = await req.json();
    const {
      id,
      condomino_id,
      editor_id,
      titulo,
      drive_folder_url,
      prazo_estimado,
      valor,
      instrucoes,
      status,
      check_transcricao,
      check_aprovado_criador,
      concluido_em,
      mes_competencia,
      disparar_email = false,
    } = body;

    if (!id) {
      return NextResponse.json({ error: "ID da demanda é obrigatório." }, { status: 400 });
    }

    const updates: any = {};
    if (condomino_id !== undefined) updates.condomino_id = condomino_id;
    if (editor_id !== undefined) updates.editor_id = editor_id;
    if (titulo !== undefined) updates.titulo = titulo;
    if (drive_folder_url !== undefined) updates.drive_folder_url = drive_folder_url;
    if (prazo_estimado !== undefined) updates.prazo_estimado = prazo_estimado;
    if (valor !== undefined) updates.valor = Number(valor);
    if (instrucoes !== undefined) updates.instrucoes = instrucoes;
    if (status !== undefined) updates.status = status;
    if (check_transcricao !== undefined) updates.check_transcricao = Boolean(check_transcricao);
    if (check_aprovado_criador !== undefined)
      updates.check_aprovado_criador = Boolean(check_aprovado_criador);
    if (mes_competencia !== undefined) updates.mes_competencia = mes_competencia;

    // Se ambos os checks forem verdadeiros, marca data de conclusão se não houver
    if (updates.check_transcricao && updates.check_aprovado_criador) {
      if (!concluido_em) {
        updates.concluido_em = new Date().toISOString();
      }
      if (!status || status === "EM_EDICAO" || status === "BRUTOS_DISPONIVEIS" || status === "AJUSTES_REVISAO") {
        updates.status = "PRONTO_PUBLICACAO";
      }
    } else if (concluido_em !== undefined) {
      updates.concluido_em = concluido_em;
    }

    const { data: demanda, error } = await supabase
      .from("demandas_edicao")
      .update(updates)
      .eq("id", id)
      .select(`
        *,
        condomino:condominos(id, nome_comercial, nome_completo, email),
        editor:editores(id, nome, email, telefone, chave_pix)
      `)
      .single();

    if (error) {
      console.error("[API Demandas] Erro ao atualizar demanda:", error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    // Se solicitado reenvio de e-mail
    if (disparar_email && demanda.editor?.email) {
      try {
        let prazoFormatado = "A combinar";
        if (demanda.prazo_estimado) {
          const parts = demanda.prazo_estimado.split("-");
          if (parts.length === 3) {
            prazoFormatado = `${parts[2]}/${parts[1]}/${parts[0]}`;
          }
        }

        await sendEditorNewDemandNotification({
          editorName: demanda.editor.nome,
          editorEmail: demanda.editor.email,
          canalNome: demanda.condomino?.nome_comercial || "Canal Parceiro",
          tituloPauta: demanda.titulo,
          driveUrl: demanda.drive_folder_url,
          prazoFormatado,
          valorUnitario: Number(demanda.valor || 80),
          instrucoes: demanda.instrucoes || undefined,
        });

        await supabase
          .from("demandas_edicao")
          .update({
            notificacao_email_enviada: true,
            notificacao_email_enviada_em: new Date().toISOString(),
          })
          .eq("id", demanda.id);

        demanda.notificacao_email_enviada = true;
        demanda.notificacao_email_enviada_em = new Date().toISOString();
      } catch (emailErr) {
        console.error("[API Demandas] Erro ao enviar e-mail da demanda:", emailErr);
      }
    }

    return NextResponse.json(demanda);
  } catch (err: any) {
    console.error("[API Demandas] Exceção:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "ID da demanda é obrigatório." }, { status: 400 });
    }

    const { error } = await supabase.from("demandas_edicao").delete().eq("id", id);

    if (error) {
      console.error("[API Demandas] Erro ao deletar demanda:", error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error("[API Demandas] Exceção:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
