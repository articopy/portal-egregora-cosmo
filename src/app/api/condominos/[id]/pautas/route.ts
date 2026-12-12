import { NextResponse } from "next/server";
import { execute, newId, parseJson, query, queryOne, toMysqlDate } from "@/lib/db";
import { getAuthenticatedUser, isUserAdmin } from "@/lib/auth";
import { generateFullScript, generateWeeklyPitch } from "@/lib/services/roteiros-ia";
import { rateLimit } from "@/lib/rate-limit";

function normalizePauta(p: any) {
  return {
    ...p,
    titulos_alternativos: parseJson(p.titulos_alternativos, []),
    data_geracao: toMysqlDate(p.data_geracao),
    expira_em: toMysqlDate(p.expira_em),
  };
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: "Acesso não autorizado." }, { status: 401 });
    }

    const { id } = await params;
    const condomino = await queryOne<any>(`SELECT * FROM condominos WHERE id = ? LIMIT 1`, [id]);

    if (!condomino) {
      return NextResponse.json({ error: "Condômino não encontrado." }, { status: 404 });
    }

    const isAdmin = isUserAdmin(user);
    const isOwnRecord = condomino.email?.toLowerCase() === user.email?.toLowerCase();
    if (!isAdmin && !isOwnRecord) {
      return NextResponse.json({ error: "Acesso proibido." }, { status: 403 });
    }

    const hoje = new Date().toISOString().split("T")[0];

    await execute(
      `UPDATE pautas_sugeridas SET status = 'expirada'
       WHERE condomino_id = ? AND status = 'pendente' AND expira_em < ?`,
      [id, hoje]
    );

    const pautasPendentes = await query<any>(
      `SELECT * FROM pautas_sugeridas
       WHERE condomino_id = ? AND status = 'pendente' AND expira_em >= ?
       ORDER BY created_at DESC`,
      [id, hoje]
    );

    const normalizedPautas = pautasPendentes.map(normalizePauta);
    const pautaAtual = normalizedPautas.length > 0 ? normalizedPautas[0] : null;
    const pautasRecentes = normalizedPautas.length > 1 ? normalizedPautas.slice(1) : [];

    const roteiros = await query<any>(
      `SELECT * FROM roteiros_criador WHERE condomino_id = ? ORDER BY created_at DESC`,
      [id]
    );

    const perfilEditorial = parseJson<any>(condomino.perfil_editorial, null);

    return NextResponse.json({
      condomino: {
        id: condomino.id,
        nome_comercial: condomino.nome_comercial,
        nome_completo: condomino.nome_completo,
        playlist_nome: perfilEditorial?.nome_programa || condomino.nome_comercial || "",
        youtube_id: condomino.youtube_id,
        perfil_editorial: perfilEditorial,
      },
      pautaAtual,
      pautasRecentes,
      roteiros,
    });
  } catch (error: any) {
    console.error("[Pautas API] Erro inesperado no GET:", error);
    return NextResponse.json({ error: "Erro interno do servidor." }, { status: 500 });
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: "Acesso não autorizado." }, { status: 401 });
    }

    if (!rateLimit(`pautas-ia:${user.id}`, 12, 60_000)) {
      return NextResponse.json(
        { error: "Limite de gerações por minuto atingido. Aguarde um instante." },
        { status: 429 }
      );
    }

    const { id } = await params;
    const condomino = await queryOne<any>(`SELECT * FROM condominos WHERE id = ? LIMIT 1`, [id]);

    if (!condomino) {
      return NextResponse.json({ error: "Condômino não encontrado." }, { status: 404 });
    }

    const isAdmin = isUserAdmin(user);
    const isOwnRecord = condomino.email?.toLowerCase() === user.email?.toLowerCase();
    if (!isAdmin && !isOwnRecord) {
      return NextResponse.json({ error: "Acesso proibido." }, { status: 403 });
    }

    const perfilEditorial = parseJson<any>(condomino.perfil_editorial, null);
    const body = await request.json().catch(() => ({}));
    const { acao, pautaId } = body || {};

    if (acao === "dispensar") {
      if (!pautaId) {
        return NextResponse.json({ error: "ID da pauta é obrigatório." }, { status: 400 });
      }
      await execute(
        `UPDATE pautas_sugeridas SET status = 'rejeitada' WHERE id = ? AND condomino_id = ?`,
        [pautaId, id]
      );
      return NextResponse.json({ success: true, message: "Pauta dispensada com sucesso." });
    }

    if (acao === "gerar_roteiro") {
      if (!pautaId) {
        return NextResponse.json({ error: "ID da pauta é obrigatório." }, { status: 400 });
      }

      const pauta = await queryOne<any>(
        `SELECT * FROM pautas_sugeridas WHERE id = ? AND condomino_id = ? LIMIT 1`,
        [pautaId, id]
      );

      if (!pauta) {
        return NextResponse.json({ error: "Pauta não encontrada." }, { status: 404 });
      }

      const fullScript = await generateFullScript({
        pitch: {
          titulo_principal: pauta.titulo_principal,
          titulos_alternativos: parseJson(pauta.titulos_alternativos, []),
          sinopse: pauta.sinopse,
          justificativa_viral: pauta.justificativa_viral,
          gancho_30s: pauta.gancho_30s || "",
          nicho_programa: pauta.nicho_programa,
        },
        condominoNome: condomino.nome_comercial,
        perfilEditorial,
      });

      const roteiroId = newId();
      await execute(
        `INSERT INTO roteiros_criador
           (id, condomino_id, pauta_origem_id, titulo, conteudo_blocos_markdown, texto_teleprompter, shorts_spin_off, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'rascunho')`,
        [
          roteiroId,
          id,
          pautaId,
          fullScript.titulo,
          fullScript.conteudo_blocos_markdown,
          fullScript.texto_teleprompter,
          fullScript.shorts_spin_off,
        ]
      );

      await execute(`UPDATE pautas_sugeridas SET status = 'aceita' WHERE id = ?`, [pautaId]);

      const novoRoteiro = await queryOne<any>(
        `SELECT * FROM roteiros_criador WHERE id = ? LIMIT 1`,
        [roteiroId]
      );

      return NextResponse.json({ success: true, roteiro: novoRoteiro });
    }

    const pautasAnteriores = await query<{ titulo_principal: string }>(
      `SELECT titulo_principal FROM pautas_sugeridas WHERE condomino_id = ? ORDER BY created_at DESC LIMIT 5`,
      [id]
    );
    const recentTitles = pautasAnteriores.map((p) => p.titulo_principal);

    const pitch = await generateWeeklyPitch({
      condominoNome: condomino.nome_comercial,
      playlistNome: condomino.nome_comercial,
      recentTitles,
      perfilEditorial,
    });

    const hoje = new Date();
    const expiraEm = new Date(hoje);
    expiraEm.setDate(expiraEm.getDate() + 30);

    const newPautaId = newId();
    await execute(
      `INSERT INTO pautas_sugeridas
         (id, condomino_id, nicho_programa, titulo_principal, titulos_alternativos, sinopse, justificativa_viral, gancho_30s, status, data_geracao, expira_em)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pendente', ?, ?)`,
      [
        newPautaId,
        id,
        pitch.nicho_programa,
        pitch.titulo_principal,
        JSON.stringify(pitch.titulos_alternativos || []),
        pitch.sinopse,
        pitch.justificativa_viral,
        pitch.gancho_30s || null,
        hoje.toISOString().split("T")[0],
        expiraEm.toISOString().split("T")[0],
      ]
    );

    const novaPauta = await queryOne<any>(`SELECT * FROM pautas_sugeridas WHERE id = ? LIMIT 1`, [
      newPautaId,
    ]);

    return NextResponse.json({
      success: true,
      pauta: normalizePauta(novaPauta),
    });
  } catch (error: any) {
    console.error("[Pautas API] Erro inesperado no POST:", error);
    return NextResponse.json(
      { error: error?.message || "Erro interno ao processar requisição." },
      { status: 500 }
    );
  }
}
