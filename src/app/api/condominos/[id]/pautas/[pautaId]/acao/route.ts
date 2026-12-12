import { NextResponse } from "next/server";
import { execute, newId, parseJson, queryOne } from "@/lib/db";
import { getAuthenticatedUser, isUserAdmin } from "@/lib/auth";
import { generateFullScript, PitchData } from "@/lib/services/roteiros-ia";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string; pautaId: string }> }
) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: "Acesso não autorizado." }, { status: 401 });
    }

    const { id, pautaId } = await params;
    const { acao } = await request.json();

    if (!acao || !["dispensar", "gerar_roteiro"].includes(acao)) {
      return NextResponse.json(
        { error: 'Ação inválida. Use "dispensar" ou "gerar_roteiro".' },
        { status: 400 }
      );
    }

    const condomino = await queryOne<any>(`SELECT * FROM condominos WHERE id = ? LIMIT 1`, [id]);
    if (!condomino) {
      return NextResponse.json({ error: "Condômino não encontrado." }, { status: 404 });
    }

    const isAdmin = isUserAdmin(user);
    const isOwnRecord = condomino.email?.toLowerCase() === user.email?.toLowerCase();
    if (!isAdmin && !isOwnRecord) {
      return NextResponse.json({ error: "Acesso proibido." }, { status: 403 });
    }

    const pauta = await queryOne<any>(
      `SELECT * FROM pautas_sugeridas WHERE id = ? AND condomino_id = ? LIMIT 1`,
      [pautaId, id]
    );
    if (!pauta) {
      return NextResponse.json({ error: "Pauta não encontrada." }, { status: 404 });
    }

    if (acao === "dispensar") {
      await execute(`UPDATE pautas_sugeridas SET status = 'rejeitada' WHERE id = ?`, [pautaId]);
      return NextResponse.json({ success: true, message: "Pauta dispensada com sucesso." });
    }

    if (acao === "gerar_roteiro") {
      const pitchObj: PitchData = {
        titulo_principal: pauta.titulo_principal,
        titulos_alternativos: parseJson(pauta.titulos_alternativos, []),
        sinopse: pauta.sinopse,
        justificativa_viral: pauta.justificativa_viral,
        gancho_30s: pauta.gancho_30s || "",
        nicho_programa: pauta.nicho_programa,
      };

      const fullScript = await generateFullScript({
        pitch: pitchObj,
        condominoNome: condomino.nome_comercial,
        perfilEditorial: parseJson(condomino.perfil_editorial, null),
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

    return NextResponse.json({ error: "Operação não suportada." }, { status: 400 });
  } catch (error: any) {
    console.error("[Pautas Ação API] Erro inesperado:", error);
    return NextResponse.json({ error: "Erro interno ao processar ação da pauta." }, { status: 500 });
  }
}
