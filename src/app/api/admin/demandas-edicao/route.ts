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
    created_at: r.created_at,
    condomino: r.c_id
      ? {
          id: r.c_id,
          nome_comercial: r.c_nome_comercial,
          nome_completo: r.c_nome_completo,
          email: r.c_email,
        }
      : null,
    editor: r.e_id
      ? {
          id: r.e_id,
          nome: r.e_nome,
          email: r.e_email,
          telefone: r.e_telefone,
          chave_pix: r.e_chave_pix,
          valor_padrao: Number(r.e_valor_padrao ?? 80),
        }
      : null,
  };
}

const SELECT_DEMANDA_JOIN = `
  SELECT d.*,
         c.id AS c_id, c.nome_comercial AS c_nome_comercial, c.nome_completo AS c_nome_completo, c.email AS c_email,
         e.id AS e_id, e.nome AS e_nome, e.email AS e_email, e.telefone AS e_telefone, e.chave_pix AS e_chave_pix, e.valor_padrao AS e_valor_padrao
  FROM demandas_edicao d
  LEFT JOIN condominos c ON c.id = d.condomino_id
  LEFT JOIN editores e ON e.id = d.editor_id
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
        valor !== undefined ? Number(valor) : 80,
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
  const { error: authError } = await requireAdmin(req);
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
    if (editor_id !== undefined) setField("editor_id", editor_id || null);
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
