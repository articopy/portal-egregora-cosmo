import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { getAuthenticatedUser, isUserAdmin } from '@/lib/auth';
import { generateFullScript, PitchData } from '@/lib/services/roteiros-ia';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string; pautaId: string }> }
) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: 'Acesso não autorizado.' }, { status: 401 });
    }

    const { id, pautaId } = await params;
    const { acao } = await request.json(); // "dispensar" | "gerar_roteiro"

    if (!acao || !['dispensar', 'gerar_roteiro'].includes(acao)) {
      return NextResponse.json({ error: 'Ação inválida. Use "dispensar" ou "gerar_roteiro".' }, { status: 400 });
    }

    // Buscar o condômino
    const { data: condomino, error: condError } = await supabase
      .from('condominos')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (condError || !condomino) {
      return NextResponse.json({ error: 'Condômino não encontrado.' }, { status: 404 });
    }

    // Autorização
    const isAdmin = isUserAdmin(user);
    const isOwnRecord = condomino.email?.toLowerCase() === user.email?.toLowerCase();
    if (!isAdmin && !isOwnRecord) {
      return NextResponse.json({ error: 'Acesso proibido.' }, { status: 403 });
    }

    // Buscar a pauta sugerida
    const { data: pauta, error: pautaError } = await supabase
      .from('pautas_sugeridas')
      .select('*')
      .eq('id', pautaId)
      .eq('condomino_id', id)
      .maybeSingle();

    if (pautaError || !pauta) {
      return NextResponse.json({ error: 'Pauta não encontrada.' }, { status: 404 });
    }

    // AÇÃO: DISPENSAR PAUTA
    if (acao === 'dispensar') {
      const { error: updateError } = await supabase
        .from('pautas_sugeridas')
        .update({ status: 'rejeitada' })
        .eq('id', pautaId);

      if (updateError) {
        console.error('[Pautas Ação API] Erro ao dispensar pauta:', updateError);
        return NextResponse.json({ error: 'Falha ao dispensar a pauta.' }, { status: 500 });
      }

      return NextResponse.json({
        success: true,
        message: 'Pauta dispensada com sucesso.'
      });
    }

    // AÇÃO: GERAR ROTEIRO COMPLETO (ETAPA 2)
    if (acao === 'gerar_roteiro') {
      const pitchObj: PitchData = {
        titulo_principal: pauta.titulo_principal,
        titulos_alternativos: pauta.titulos_alternativos || [],
        sinopse: pauta.sinopse,
        justificativa_viral: pauta.justificativa_viral,
        gancho_30s: pauta.gancho_30s || '',
        nicho_programa: pauta.nicho_programa
      };

      // Disparar a IA para desenvolver os 4 blocos e o teleprompter
      const fullScript = await generateFullScript({
        pitch: pitchObj,
        condominoNome: condomino.nome_comercial
      });

      // Salvar em roteiros_criador
      const { data: novoRoteiro, error: scriptInsertError } = await supabase
        .from('roteiros_criador')
        .insert({
          condomino_id: id,
          pauta_origem_id: pautaId,
          titulo: fullScript.titulo,
          conteudo_blocos_markdown: fullScript.conteudo_blocos_markdown,
          texto_teleprompter: fullScript.texto_teleprompter,
          shorts_spin_off: fullScript.shorts_spin_off,
          status: 'rascunho'
        })
        .select()
        .single();

      if (scriptInsertError) {
        console.error('[Pautas Ação API] Erro ao salvar roteiro:', scriptInsertError);
        return NextResponse.json({ error: 'Falha ao salvar roteiro desenvolvido.' }, { status: 500 });
      }

      // Atualizar status da pauta para "aceita"
      await supabase
        .from('pautas_sugeridas')
        .update({ status: 'aceita' })
        .eq('id', pautaId);

      return NextResponse.json({
        success: true,
        roteiro: novoRoteiro
      });
    }

    return NextResponse.json({ error: 'Operação não suportada.' }, { status: 400 });
  } catch (error: any) {
    console.error('[Pautas Ação API] Erro inesperado:', error);
    return NextResponse.json({ error: 'Erro interno ao processar ação da pauta.' }, { status: 500 });
  }
}
