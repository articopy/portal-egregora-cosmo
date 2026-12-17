import { NextResponse } from "next/server";
import { execute, newId, query, queryOne, toMysqlDatetime } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";

export async function GET(req: Request) {
  const { error } = await requireAdmin(req);
  if (error) return error;

  try {
    const data = await query<any>(
      `SELECT e.*,
              COUNT(DISTINCT d.id) AS demandas_total,
              SUM(CASE WHEN d.status IN ('BRUTOS_DISPONIVEIS', 'EM_EDICAO', 'AJUSTES_REVISAO') THEN 1 ELSE 0 END) AS demandas_abertas,
              SUM(CASE WHEN d.status IN ('PRONTO_PUBLICACAO', 'PUBLICADO') THEN 1 ELSE 0 END) AS demandas_concluidas,
              (SELECT COUNT(*) FROM fechamentos_editores f WHERE f.editor_id = e.id AND f.status_pagamento = 'PAGO') AS fechamentos_pagos
       FROM editores e
       LEFT JOIN demandas_edicao d ON d.editor_id = e.id
       GROUP BY e.id
       ORDER BY (e.status = 'ativo') DESC, e.nome ASC`
    );

    return NextResponse.json(
      data.map((row) => ({
        ...row,
        valor_padrao: Boolean(row.isento_contrato) ? 0 : Number(row.valor_padrao ?? 80),
        isento_contrato: Boolean(row.isento_contrato),
        demandas_total: Number(row.demandas_total ?? 0),
        demandas_abertas: Number(row.demandas_abertas ?? 0),
        demandas_concluidas: Number(row.demandas_concluidas ?? 0),
        fechamentos_pagos: Number(row.fechamentos_pagos ?? 0),
      }))
    );
  } catch (err: any) {
    console.error("[API Editores] Exceção:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const { error, user } = await requireAdmin(req);
  if (error) return error;

  try {
    const body = await req.json();
    const { nome, email, telefone, chave_pix, valor_padrao, status, isento_contrato, observacoes } = body;

    const cleanNome = String(nome || "").trim();
    const cleanEmail = String(email || "").trim().toLowerCase();

    if (!cleanNome || !cleanEmail) {
      return NextResponse.json({ error: "Nome e e-mail são obrigatórios." }, { status: 400 });
    }

    const existing = await queryOne<any>(
      `SELECT id, nome FROM editores WHERE LOWER(email) = ? LIMIT 1`,
      [cleanEmail]
    );
    if (existing) {
      return NextResponse.json(
        { error: `Já existe um editor cadastrado com este e-mail (${existing.nome}).` },
        { status: 409 }
      );
    }

    const id = newId();
    const isIsento = Boolean(isento_contrato);
    const valorNum = isIsento
      ? 0
      : valor_padrao !== undefined && valor_padrao !== ""
      ? Number(valor_padrao)
      : 80;
    const effectiveStatus = status === "inativo" ? "inativo" : "ativo";

    await execute(
      `INSERT INTO editores (id, nome, email, telefone, chave_pix, valor_padrao, status, isento_contrato, observacoes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        cleanNome,
        cleanEmail,
        telefone ? String(telefone).trim() : null,
        chave_pix ? String(chave_pix).trim() : null,
        Number.isFinite(valorNum) ? valorNum : 80,
        effectiveStatus,
        isIsento ? 1 : 0,
        observacoes ? String(observacoes).trim() : null,
      ]
    );

    await execute(
      `INSERT INTO system_logs (id, tipo, mensagem, usuario_email, timestamp)
       VALUES (?, 'EDITORES', ?, ?, ?)`,
      [
        newId(),
        `[CRUD Editores] Novo editor cadastrado: "${cleanNome}" (${cleanEmail})${isIsento ? " [Não Remunerado / Isento de Contrato]" : ""}.`,
        user?.email || "admin",
        toMysqlDatetime(new Date()),
      ]
    ).catch(() => {});

    const created = await queryOne<any>(`SELECT * FROM editores WHERE id = ? LIMIT 1`, [id]);
    return NextResponse.json(
      {
        ...created,
        valor_padrao: isIsento ? 0 : Number(created?.valor_padrao ?? 80),
        isento_contrato: Boolean(created?.isento_contrato),
        demandas_total: 0,
        demandas_abertas: 0,
        demandas_concluidas: 0,
        fechamentos_pagos: 0,
      },
      { status: 201 }
    );
  } catch (err: any) {
    console.error("[API Editores] Exceção:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  const { error, user } = await requireAdmin(req);
  if (error) return error;

  try {
    const body = await req.json();
    const { id, nome, email, telefone, chave_pix, valor_padrao, status, isento_contrato, observacoes } = body;

    if (!id) {
      return NextResponse.json({ error: "ID do editor é obrigatório." }, { status: 400 });
    }

    const current = await queryOne<any>(`SELECT * FROM editores WHERE id = ? LIMIT 1`, [id]);
    if (!current) {
      return NextResponse.json({ error: "Editor não encontrado." }, { status: 404 });
    }

    const cleanNome = nome !== undefined ? String(nome).trim() : current.nome;
    const cleanEmail = email !== undefined ? String(email).trim().toLowerCase() : current.email;
    const cleanTel = telefone !== undefined ? (String(telefone).trim() || null) : current.telefone;
    const cleanPix = chave_pix !== undefined ? (String(chave_pix).trim() || null) : current.chave_pix;
    const isIsento =
      isento_contrato !== undefined ? Boolean(isento_contrato) : Boolean(current.isento_contrato);
    const valorNum = isIsento
      ? 0
      : valor_padrao !== undefined && valor_padrao !== ""
      ? Number(valor_padrao)
      : Number(current.valor_padrao ?? 80);
    const effectiveStatus =
      status !== undefined ? (status === "inativo" ? "inativo" : "ativo") : current.status;
    const cleanObs = observacoes !== undefined ? (String(observacoes).trim() || null) : current.observacoes;

    if (!cleanNome || !cleanEmail) {
      return NextResponse.json({ error: "Nome e e-mail são obrigatórios." }, { status: 400 });
    }

    const duplicate = await queryOne<any>(
      `SELECT id, nome FROM editores WHERE LOWER(email) = ? AND id <> ? LIMIT 1`,
      [cleanEmail, id]
    );
    if (duplicate) {
      return NextResponse.json(
        { error: `Outro editor já utiliza este e-mail (${duplicate.nome}).` },
        { status: 409 }
      );
    }

    await execute(
      `UPDATE editores
       SET nome = ?, email = ?, telefone = ?, chave_pix = ?, valor_padrao = ?, status = ?, isento_contrato = ?, observacoes = ?
       WHERE id = ?`,
      [
        cleanNome,
        cleanEmail,
        cleanTel,
        cleanPix,
        Number.isFinite(valorNum) ? valorNum : 80,
        effectiveStatus,
        isIsento ? 1 : 0,
        cleanObs,
        id,
      ]
    );

    await execute(
      `INSERT INTO system_logs (id, tipo, mensagem, usuario_email, timestamp)
       VALUES (?, 'EDITORES', ?, ?, ?)`,
      [
        newId(),
        `[CRUD Editores] Editor atualizado: "${cleanNome}" (status: ${effectiveStatus}${isIsento ? ", isento de contrato" : ""}).`,
        user?.email || "admin",
        toMysqlDatetime(new Date()),
      ]
    ).catch(() => {});

    const updated = await queryOne<any>(`SELECT * FROM editores WHERE id = ? LIMIT 1`, [id]);
    return NextResponse.json({
      ...updated,
      valor_padrao: Boolean(updated?.isento_contrato) ? 0 : Number(updated?.valor_padrao ?? 80),
      isento_contrato: Boolean(updated?.isento_contrato),
    });
  } catch (err: any) {
    console.error("[API Editores] Exceção:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const { error, user } = await requireAdmin(req);
  if (error) return error;

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id")?.trim();
    const force = searchParams.get("force") === "true";

    if (!id) {
      return NextResponse.json({ error: "ID do editor é obrigatório." }, { status: 400 });
    }

    const existing = await queryOne<any>(`SELECT id, nome, email FROM editores WHERE id = ? LIMIT 1`, [id]);
    if (!existing) {
      return NextResponse.json({ error: "Editor não encontrado." }, { status: 404 });
    }

    const paidStats = await queryOne<any>(
      `SELECT COUNT(*) AS total FROM fechamentos_editores WHERE editor_id = ? AND status_pagamento = 'PAGO'`,
      [id]
    );
    const paidCount = Number(paidStats?.total ?? 0);

    if (paidCount > 0 && !force) {
      return NextResponse.json(
        {
          error: `Este editor possui ${paidCount} fechamento(s) financeiro(s) já pago(s). Recomendamos alterar o status para "Inativo" para manter o histórico, ou confirmar a exclusão definitiva.`,
          code: "HAS_PAID_FECHAMENTOS",
          paidCount,
        },
        { status: 409 }
      );
    }

    // demandas_edicao tem ON DELETE SET NULL (mantém o histórico de vídeos/pautas)
    await execute(`DELETE FROM editores WHERE id = ?`, [id]);

    await execute(
      `INSERT INTO system_logs (id, tipo, mensagem, usuario_email, timestamp)
       VALUES (?, 'EDITORES', ?, ?, ?)`,
      [
        newId(),
        `[CRUD Editores] Editor excluído: "${existing.nome}" (${existing.email})${force ? " [force]" : ""}.`,
        user?.email || "admin",
        toMysqlDatetime(new Date()),
      ]
    ).catch(() => {});

    return NextResponse.json({ success: true, deletedId: id, deletedName: existing.nome });
  } catch (err: any) {
    console.error("[API Editores] Exceção DELETE:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
