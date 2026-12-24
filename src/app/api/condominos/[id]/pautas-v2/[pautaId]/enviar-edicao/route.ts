import { NextResponse } from "next/server";
import { getAuthenticatedUser, isUserAdmin } from "@/lib/auth";
import { execute, newId, queryOne, toMysqlDatetime } from "@/lib/db";

/**
 * Ponte 1-Clique para Pós-Produção:
 * Marca a pauta em `pautas_v2` como `recorded`, cria automaticamente a demanda em
 * `demandas_edicao` (`/gestao-editores`) com status `BRUTOS_DISPONIVEIS` e grava `demanda_edicao_id`.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string; pautaId: string }> }
) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ detail: "Sessão inválida ou expirada." }, { status: 401 });
  }

  try {
    const { id, pautaId } = await params;
    const condomino = await queryOne<any>(
      `SELECT id, nome_comercial, email, drive_folder_url FROM condominos WHERE id = ? LIMIT 1`,
      [id]
    );
    if (!condomino) {
      return NextResponse.json({ detail: "Condômino não encontrado." }, { status: 404 });
    }

    const isAdmin = isUserAdmin(user);
    const isOwner =
      user.condomino_id === condomino.id ||
      String(condomino.email || "").toLowerCase() === String(user.email || "").toLowerCase();
    if (!isAdmin && !isOwner) {
      return NextResponse.json({ detail: "Acesso proibido." }, { status: 403 });
    }

    const pauta = await queryOne<any>(
      `SELECT p.*, ec.competencia
       FROM pautas_v2 p
       JOIN editorial_cycles ec ON ec.id = p.cycle_id
       WHERE p.id = ? AND p.condomino_id = ?
       LIMIT 1`,
      [pautaId, id]
    );
    if (!pauta) {
      return NextResponse.json({ detail: "Pauta não encontrada." }, { status: 404 });
    }

    if (pauta.demanda_edicao_id) {
      return NextResponse.json({
        status: "already_sent",
        pautaId,
        demanda_edicao_id: pauta.demanda_edicao_id,
        message: "Esta pauta já foi enviada para a esteira de edição.",
      });
    }

    const body = await request.json().catch(() => ({}));
    const driveUrl = String(body?.drive_folder_url || condomino.drive_folder_url || "https://drive.google.com/").trim();
    const observacoesExtra = String(body?.instrucoes || "").trim();
    const selectedRawFileName = String(body?.source_drive_file_name || "").trim();
    const selectedRawFileId = String(body?.source_drive_file_id || "").trim();

    const now = new Date();
    const nowSql = toMysqlDatetime(now);
    const mesCompetencia =
      pauta.competencia ||
      `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

    const isShort = pauta.formato === "short_12_month";
    const prefixo = isShort ? "[SHORT] " : "[LONGO] ";
    const tituloDemanda = `${prefixo}${pauta.titulo}`.slice(0, 255);

    const instrucoesParts = [
      `Origem: Estúdio de Pautas V2 (Semana ${pauta.semana} — ${mesCompetencia})`,
      isShort && pauta.referenced_youtube_video_id
        ? `Short inédito com referência cruzada ao vídeo ID: ${pauta.referenced_youtube_video_id}`
        : null,
      selectedRawFileName
        ? `Vídeo bruto indicado pelo criador (pasta VIDEOS): ${selectedRawFileName}${selectedRawFileId ? ` [Drive ID: ${selectedRawFileId}]` : ""}`
        : null,
      observacoesExtra ? `Observações do criador: ${observacoesExtra}` : null,
    ].filter(Boolean);

    const demandaId = newId();

    await execute(
      `INSERT INTO demandas_edicao
       (id, condomino_id, editor_id, titulo, drive_folder_url, valor, instrucoes, status, mes_competencia, created_at)
       VALUES (?, ?, NULL, ?, ?, ?, ?, 'BRUTOS_DISPONIVEIS', ?, ?)`,
      [
        demandaId,
        id,
        tituloDemanda,
        driveUrl,
        isShort ? 30.0 : 80.0,
        instrucoesParts.join("\n"),
        mesCompetencia,
        nowSql,
      ]
    );

    await execute(
      `UPDATE pautas_v2
       SET status = 'recorded', demanda_edicao_id = ?, updated_at = ?
       WHERE id = ? AND condomino_id = ?`,
      [demandaId, nowSql, pautaId, id]
    );

    await execute(
      `INSERT INTO system_logs (id, tipo, mensagem, usuario_email, timestamp)
       VALUES (?, 'PAUTAS_V2', ?, ?, ?)`,
      [
        newId(),
        `[Ponte Edição & Otimizador] Pauta "${pauta.titulo}" de "${condomino.nome_comercial}" marcada como gravada, registrada na fila de /gestao-editores (Demanda ${demandaId}) e disponível no /otimizador-youtube.`,
        user.email,
        nowSql,
      ]
    ).catch(() => {});

    return NextResponse.json({
      status: "ok",
      pautaId,
      demanda_edicao_id: demandaId,
      message: "🎬 Pauta marcada como gravada, enviada para a Esteira de Edição e registrada no Otimizador YouTube!",
    });
  } catch (err: any) {
    console.error("[POST /api/condominos/[id]/pautas-v2/[pautaId]/enviar-edicao]", err);
    return NextResponse.json({ detail: err.message || "Falha ao enviar pauta para edição." }, { status: 500 });
  }
}
