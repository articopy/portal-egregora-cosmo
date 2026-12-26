import { NextResponse } from "next/server";
import { execute, newId, query, queryOne, toBool, toMysqlDate, toMysqlDatetime } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { sendEditorNewDemandNotification } from "@/lib/services/email";

function formatDemandaRow(r: any) {
  return {
    id: r.id,
    condomino_id: r.condomino_id,
    editor_id: r.editor_id,
    titulo: r.titulo,
    drive_folder_url: r.drive_folder_url,
    prazo_estimado: r.prazo_estimado ? toMysqlDate(r.prazo_estimado) : null,
    valor: Number(r.valor ?? 80),
    instrucoes: r.instrucoes,
    status: r.status,
    check_transcricao: toBool(r.check_transcricao),
    check_aprovado_criador: toBool(r.check_aprovado_criador),
    concluido_em: r.concluido_em,
    mes_competencia: r.mes_competencia,
    notificacao_email_enviada: toBool(r.notificacao_email_enviada),
    notificacao_email_enviada_em: r.notificacao_email_enviada_em,
    rota_edicao: r.rota_edicao || "EXTERNA",
    active_edit_job_id: r.active_edit_job_id || null,
    video_editado_drive_file_id: r.video_editado_drive_file_id || null,
    video_editado_drive_url: r.video_editado_drive_url || null,
    active_edit_job: r.j_id
      ? {
          id: r.j_id,
          mode: r.j_mode,
          format: r.j_format,
          status: r.j_status,
          progress_pct: Number(r.j_progress_pct || 0),
          progress_label: r.j_progress_label || null,
          source_drive_file_name: r.j_source_drive_file_name || null,
          output_drive_folder_url: r.j_output_drive_folder_url || null,
          output_video_file_id: r.j_output_video_file_id || null,
          output_video_url: r.j_output_video_url || null,
          preview_embed_url: r.j_output_video_file_id
            ? `https://drive.google.com/file/d/${r.j_output_video_file_id}/preview`
            : null,
          duration_original_sec:
            r.j_duration_original_sec !== null && r.j_duration_original_sec !== undefined
              ? Number(r.j_duration_original_sec)
              : null,
          duration_final_sec:
            r.j_duration_final_sec !== null && r.j_duration_final_sec !== undefined
              ? Number(r.j_duration_final_sec)
              : null,
          retakes_removed_count: Number(r.j_retakes_removed_count || 0),
          error_message: r.j_error_message || null,
          require_plan_approval: toBool(r.j_require_plan_approval),
        }
      : null,
    pauta_v2_id: r.pauta_v2_id || null,
    created_at: r.created_at,
    condomino: r.c_id
      ? {
          id: r.c_id,
          nome_comercial: r.c_nome_comercial,
          nome_completo: r.c_nome_completo,
          email: r.c_email,
          drive_folder_url: r.c_drive_folder_url || null,
        }
      : null,
    editor: r.e_id
      ? {
          id: r.e_id,
          nome: r.e_nome,
          email: r.e_email,
          telefone: r.e_telefone,
          chave_pix: r.e_chave_pix,
          valor_padrao: toBool(r.e_isento_contrato) ? 0 : Number(r.e_valor_padrao ?? 80),
          isento_contrato: toBool(r.e_isento_contrato),
        }
      : null,
  };
}

const SELECT_DEMANDA_JOIN = `
  SELECT d.*,
         p.id AS pauta_v2_id,
         c.id AS c_id, c.nome_comercial AS c_nome_comercial, c.nome_completo AS c_nome_completo, c.email AS c_email, c.drive_folder_url AS c_drive_folder_url,
         e.id AS e_id, e.nome AS e_nome, e.email AS e_email, e.telefone AS e_telefone, e.chave_pix AS e_chave_pix, e.valor_padrao AS e_valor_padrao, e.isento_contrato AS e_isento_contrato,
         j.id AS j_id, j.mode AS j_mode, j.format AS j_format, j.status AS j_status,
         j.progress_pct AS j_progress_pct, j.progress_label AS j_progress_label,
         j.source_drive_file_name AS j_source_drive_file_name,
         j.output_drive_folder_url AS j_output_drive_folder_url,
         j.output_video_file_id AS j_output_video_file_id,
         j.output_video_url AS j_output_video_url,
         j.duration_original_sec AS j_duration_original_sec,
         j.duration_final_sec AS j_duration_final_sec,
         j.retakes_removed_count AS j_retakes_removed_count,
         j.error_message AS j_error_message,
         j.require_plan_approval AS j_require_plan_approval
  FROM demandas_edicao d
  LEFT JOIN pautas_v2 p ON p.demanda_edicao_id = d.id
  LEFT JOIN condominos c ON c.id = d.condomino_id
  LEFT JOIN editores e ON e.id = d.editor_id
  LEFT JOIN video_edit_jobs j ON j.id = d.active_edit_job_id
`;

export async function GET(req: Request) {
  const { error: authError } = await requireAdmin(req);
  if (authError) return authError;

  try {
    const { searchParams } = new URL(req.url);
    const editorId = searchParams.get("editor_id");
    const condominoId = searchParams.get("condomino_id");
    const mesCompetencia = searchParams.get("mes_competencia");
    const status = searchParams.get("status");

    const where: string[] = [];
    const params: any[] = [];
    if (editorId) {
      where.push("d.editor_id = ?");
      params.push(editorId);
    }
    if (condominoId) {
      where.push("d.condomino_id = ?");
      params.push(condominoId);
    }
    if (mesCompetencia) {
      where.push("d.mes_competencia = ?");
      params.push(mesCompetencia);
    }
    if (status) {
      where.push("d.status = ?");
      params.push(status);
    }

    const sql = `${SELECT_DEMANDA_JOIN} ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY d.created_at DESC`;
    const rows = await query<any>(sql, params);
    return NextResponse.json(rows.map(formatDemandaRow));
  } catch (err: any) {
    console.error("[API Demandas] Exceção:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const { error: authError } = await requireAdmin(req);
  if (authError) return authError;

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

    let effectiveValor = valor !== undefined ? Number(valor) : 80;
    if (editor_id) {
      const edRow = await queryOne<any>(
        `SELECT isento_contrato, valor_padrao FROM editores WHERE id = ? LIMIT 1`,
        [editor_id]
      );
      if (edRow && toBool(edRow.isento_contrato)) {
        effectiveValor = 0;
      }
    }

    const id = newId();
    await execute(
      `INSERT INTO demandas_edicao
         (id, condomino_id, editor_id, titulo, drive_folder_url, prazo_estimado, valor, instrucoes, status, mes_competencia, check_transcricao, check_aprovado_criador)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0)`,
      [
        id,
        condomino_id || null,
        editor_id || null,
        titulo,
        drive_folder_url,
        toMysqlDate(prazo_estimado),
        effectiveValor,
        instrucoes || null,
        status || "BRUTOS_DISPONIVEIS",
        defaultCompetencia,
      ]
    );

    if (body.salvar_como_drive_padrao && condomino_id && drive_folder_url) {
      try {
        await execute(`UPDATE condominos SET drive_folder_url = ? WHERE id = ?`, [
          drive_folder_url,
          condomino_id,
        ]);
      } catch (driveErr) {
        console.warn("[API Demandas] Falha ao atualizar drive_folder_url:", driveErr);
      }
    }

    const row = await queryOne<any>(`${SELECT_DEMANDA_JOIN} WHERE d.id = ? LIMIT 1`, [id]);
    const demanda = formatDemandaRow(row);

    if (disparar_email && demanda.editor?.email) {
      try {
        let prazoFormatado = "A combinar";
        if (demanda.prazo_estimado) {
          const parts = demanda.prazo_estimado.split("-");
          if (parts.length === 3) prazoFormatado = `${parts[2]}/${parts[1]}/${parts[0]}`;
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

        const nowIso = new Date();
        await execute(
          `UPDATE demandas_edicao SET notificacao_email_enviada = 1, notificacao_email_enviada_em = ? WHERE id = ?`,
          [toMysqlDatetime(nowIso), demanda.id]
        );
        demanda.notificacao_email_enviada = true;
        demanda.notificacao_email_enviada_em = nowIso.toISOString();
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
  const { error: authError, user } = await requireAdmin(req);
  if (authError) return authError;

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

    const sets: string[] = [];
    const params: any[] = [];
    const setField = (col: string, val: any) => {
      sets.push(`\`${col}\` = ?`);
      params.push(val);
    };

    if (condomino_id !== undefined) setField("condomino_id", condomino_id || null);
    if (editor_id !== undefined) {
      setField("editor_id", editor_id || null);
      if (editor_id && valor === undefined) {
        const edRow = await queryOne<any>(
          `SELECT isento_contrato, valor_padrao FROM editores WHERE id = ? LIMIT 1`,
          [editor_id]
        );
        if (edRow && toBool(edRow.isento_contrato)) {
          setField("valor", 0);
        }
      }
    }
    if (titulo !== undefined) setField("titulo", titulo);
    if (drive_folder_url !== undefined) setField("drive_folder_url", drive_folder_url);
    if (prazo_estimado !== undefined) setField("prazo_estimado", toMysqlDate(prazo_estimado));
    if (valor !== undefined) setField("valor", Number(valor));
    if (instrucoes !== undefined) setField("instrucoes", instrucoes);
    if (mes_competencia !== undefined) setField("mes_competencia", mes_competencia);

    let effectiveStatus = status;
    let effectiveConcluidoEm = concluido_em;
    const chkTransc = check_transcricao !== undefined ? Boolean(check_transcricao) : undefined;
    const chkAprov = check_aprovado_criador !== undefined ? Boolean(check_aprovado_criador) : undefined;

    if (chkTransc !== undefined) setField("check_transcricao", chkTransc ? 1 : 0);
    if (chkAprov !== undefined) setField("check_aprovado_criador", chkAprov ? 1 : 0);

    if (chkTransc && chkAprov) {
      if (!effectiveConcluidoEm) effectiveConcluidoEm = new Date().toISOString();
      if (!effectiveStatus || ["EM_EDICAO", "BRUTOS_DISPONIVEIS", "AJUSTES_REVISAO"].includes(effectiveStatus)) {
        effectiveStatus = "PRONTO_PUBLICACAO";
      }
    }

    if (effectiveStatus !== undefined) setField("status", effectiveStatus);
    if (effectiveConcluidoEm !== undefined) setField("concluido_em", toMysqlDatetime(effectiveConcluidoEm));

    if (sets.length > 0) {
      params.push(id);
      await execute(`UPDATE demandas_edicao SET ${sets.join(", ")} WHERE id = ?`, params);
    }

    const row = await queryOne<any>(`${SELECT_DEMANDA_JOIN} WHERE d.id = ? LIMIT 1`, [id]);
    if (!row) {
      return NextResponse.json({ error: "Demanda não encontrada." }, { status: 404 });
    }
    const demanda = formatDemandaRow(row);

    // Sincronizar status com pautas_v2, encerrar jobs IA pendentes e registrar disponibilidade no Otimizador YouTube quando finalizada na edição
    if (effectiveStatus === "PRONTO_PUBLICACAO" || effectiveStatus === "PUBLICADO" || chkAprov === true) {
      try {
        const nowSql = toMysqlDatetime(new Date());
        // Marca jobs IA em revisão como APPROVED para que não voltem a notificar o admin
        await execute(
          `UPDATE video_edit_jobs
           SET status = 'APPROVED',
               progress_pct = 100,
               progress_label = 'Aprovado pela Gestão',
               approved_by = COALESCE(approved_by, ?),
               approved_at = COALESCE(approved_at, ?),
               updated_at = ?
           WHERE demanda_edicao_id = ?
             AND status IN ('AWAITING_REVIEW', 'AWAITING_PLAN_APPROVAL')`,
          [user?.email || "admin", nowSql, nowSql, id]
        );
      } catch (jobSyncErr) {
        console.warn("[API Demandas] Falha ao sincronizar aprovação em video_edit_jobs:", jobSyncErr);
      }
    }

    if (effectiveStatus === "PRONTO_PUBLICACAO" || effectiveStatus === "PUBLICADO") {
      try {
        const nowSql = toMysqlDatetime(new Date());
        if (demanda.pauta_v2_id) {
          await execute(
            `UPDATE pautas_v2 SET status = 'recorded', updated_at = ? WHERE id = ? AND status <> 'recorded'`,
            [nowSql, demanda.pauta_v2_id]
          );
        }
        if (effectiveStatus === "PRONTO_PUBLICACAO") {
          await execute(
            `INSERT INTO system_logs (id, tipo, mensagem, usuario_email, timestamp)
             VALUES (?, 'OTIMIZADOR_YOUTUBE', ?, ?, ?)`,
            [
              newId(),
              `[Edição Finalizada → Otimizador] Vídeo "${demanda.titulo}" (${demanda.condomino?.nome_comercial || "Canal"}) marcado como PRONTO_PUBLICACAO e registrado na fila do /otimizador-youtube.`,
              user?.email || "admin",
              nowSql,
            ]
          );
        }
      } catch (syncErr) {
        console.warn("[API Demandas] Falha ao sincronizar com pautas_v2/logs:", syncErr);
      }
    }

    if (disparar_email && demanda.editor?.email) {
      try {
        let prazoFormatado = "A combinar";
        if (demanda.prazo_estimado) {
          const parts = demanda.prazo_estimado.split("-");
          if (parts.length === 3) prazoFormatado = `${parts[2]}/${parts[1]}/${parts[0]}`;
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

        const nowIso = new Date();
        await execute(
          `UPDATE demandas_edicao SET notificacao_email_enviada = 1, notificacao_email_enviada_em = ? WHERE id = ?`,
          [toMysqlDatetime(nowIso), demanda.id]
        );
        demanda.notificacao_email_enviada = true;
        demanda.notificacao_email_enviada_em = nowIso.toISOString();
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
  const { error: authError } = await requireAdmin(req);
  if (authError) return authError;

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "ID da demanda é obrigatório." }, { status: 400 });
    }

    await execute(`DELETE FROM demandas_edicao WHERE id = ?`, [id]);
    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error("[API Demandas] Exceção:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
