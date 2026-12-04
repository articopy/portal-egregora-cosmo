import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { getAuthenticatedUser, isUserAdmin } from '@/lib/auth';
import { generateWeeklyPitch } from '@/lib/services/roteiros-ia';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: 'Acesso não autorizado.' }, { status: 401 });
    }

    const { id } = await params;

    // Buscar o condômino
    const { data: condomino, error: condError } = await supabase
      .from('condominos')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (condError || !condomino) {
      return NextResponse.json({ error: 'Condômino não encontrado.' }, { status: 404 });
    }

    // Autorização: Admin ou o próprio condômino
    const isAdmin = isUserAdmin(user);
    const isOwnRecord = condomino.email?.toLowerCase() === user.email?.toLowerCase();
    if (!isAdmin && !isOwnRecord) {
      return NextResponse.json({ error: 'Acesso proibido.' }, { status: 403 });
    }

    const hoje = new Date().toISOString().split('T')[0];

    // Atualizar pautas expiradas automaticamente
    await supabase
      .from('pautas_sugeridas')
      .update({ status: 'expirada' })
      .eq('condomino_id', id)
      .eq('status', 'pendente')
      .lt('expira_em', hoje);

    // 1. Buscar a pauta pendente mais recente (Pauta Atual da Semana)
    const { data: pautasPendentes } = await supabase
      .from('pautas_sugeridas')
      .select('*')
      .eq('condomino_id', id)
      .eq('status', 'pendente')
      .gte('expira_em', hoje)
      .order('created_at', { ascending: false });

    const pautaAtual = pautasPendentes && pautasPendentes.length > 0 ? pautasPendentes[0] : null;
    const pautasRecentes = pautasPendentes && pautasPendentes.length > 1 ? pautasPendentes.slice(1) : [];

    // 2. Buscar roteiros desenvolvidos (acervo permanente)
    const { data: roteiros, error: rotError } = await supabase
      .from('roteiros_criador')
      .select('*')
      .eq('condomino_id', id)
      .order('created_at', { ascending: false });

    if (rotError) {
      console.error('[Pautas API] Erro ao listar roteiros:', rotError);
    }

    return NextResponse.json({
      condomino: {
        id: condomino.id,
        nome_comercial: condomino.nome_comercial,
        nome_completo: condomino.nome_completo,
        playlist_nome: condomino.perfil_editorial?.nome_programa || condomino.nome_comercial || '',
        youtube_id: condomino.youtube_id,
        perfil_editorial: condomino.perfil_editorial || null
      },
      pautaAtual,
      pautasRecentes: pautasRecentes || [],
      roteiros: roteiros || []
    });
  } catch (error: any) {
    console.error('[Pautas API] Erro inesperado no GET:', error);
    return NextResponse.json({ error: 'Erro interno do servidor.' }, { status: 500 });
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: 'Acesso não autorizado.' }, { status: 401 });
    }

    const { id } = await params;

    const { data: condomino, error: condError } = await supabase
      .from('condominos')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (condError || !condomino) {
      return NextResponse.json({ error: 'Condômino não encontrado.' }, { status: 404 });
    }

    const isAdmin = isUserAdmin(user);
    const isOwnRecord = condomino.email?.toLowerCase() === user.email?.toLowerCase();
    if (!isAdmin && !isOwnRecord) {
      return NextResponse.json({ error: 'Acesso proibido.' }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const { acao, pautaId } = body || {};

    // 1. AÇÃO: DISPENSAR PAUTA
    if (acao === 'dispensar') {
      if (!pautaId) {
        return NextResponse.json({ error: 'ID da pauta é obrigatório.' }, { status: 400 });
      }

      const { error: updateError } = await supabase
        .from('pautas_sugeridas')
        .update({ status: 'rejeitada' })
        .eq('id', pautaId)
        .eq('condomino_id', id);

      if (updateError) {
        console.error('[Pautas API] Erro ao dispensar pauta:', updateError);
        return NextResponse.json({ error: 'Falha ao dispensar a pauta.' }, { status: 500 });
      }

      return NextResponse.json({ success: true, message: 'Pauta dispensada com sucesso.' });
    }

    // 2. AÇÃO: GERAR ROTEIRO COMPLETO (ETAPA 2)
    if (acao === 'gerar_roteiro') {
      if (!pautaId) {
        return NextResponse.json({ error: 'ID da pauta é obrigatório.' }, { status: 400 });
      }

      const { data: pauta, error: pautaError } = await supabase
        .from('pautas_sugeridas')
        .select('*')
        .eq('id', pautaId)
        .eq('condomino_id', id)
        .maybeSingle();

      if (pautaError || !pauta) {
        console.error('[Pautas API] Pauta não encontrada:', { pautaId, id, pautaError });
        return NextResponse.json({ error: 'Pauta não encontrada.' }, { status: 404 });
      }

      const { generateFullScript } = await import('@/lib/services/roteiros-ia');
      const pitchObj = {
        titulo_principal: pauta.titulo_principal,
        titulos_alternativos: pauta.titulos_alternativos || [],
        sinopse: pauta.sinopse,
        justificativa_viral: pauta.justificativa_viral,
        gancho_30s: pauta.gancho_30s || '',
        nicho_programa: pauta.nicho_programa
      };

      const fullScript = await generateFullScript({
        pitch: pitchObj,
        condominoNome: condomino.nome_comercial,
        perfilEditorial: condomino.perfil_editorial
      });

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
        console.error('[Pautas API] Erro ao salvar roteiro:', scriptInsertError);
        return NextResponse.json({ error: 'Falha ao salvar roteiro gerado.' }, { status: 500 });
      }

      await supabase
        .from('pautas_sugeridas')
        .update({ status: 'aceita' })
        .eq('id', pautaId);

      return NextResponse.json({
        success: true,
        roteiro: novoRoteiro
      });
    }

    // 3. AÇÃO PADRÃO: GERAR PITCH SEMANAL
    // Buscar títulos recentes de pautas para evitar repetição
    const { data: pautasAnteriores } = await supabase
      .from('pautas_sugeridas')
      .select('titulo_principal')
      .eq('condomino_id', id)
      .order('created_at', { ascending: false })
      .limit(5);

    const recentTitles = (pautasAnteriores || []).map(p => p.titulo_principal);

    // Chamar serviço de IA para gerar o pitch semanal calibrado com perfil_editorial
    const pitch = await generateWeeklyPitch({
      condominoNome: condomino.nome_comercial,
      playlistNome: condomino.nome_comercial,
      recentTitles,
      perfilEditorial: condomino.perfil_editorial
    });

    // Salvar na tabela pautas_sugeridas com validade de 30 dias
    const expiraEm = new Date();
    expiraEm.setDate(expiraEm.getDate() + 30);
    const expiraEmStr = expiraEm.toISOString().split('T')[0];

    const { data: novaPauta, error: insertError } = await supabase
      .from('pautas_sugeridas')
      .insert({
        condomino_id: id,
        nicho_programa: pitch.nicho_programa,
        titulo_principal: pitch.titulo_principal,
        titulos_alternativos: pitch.titulos_alternativos,
        sinopse: pitch.sinopse,
        justificativa_viral: pitch.justificativa_viral,
        gancho_30s: pitch.gancho_30s,
        status: 'pendente',
        expira_em: expiraEmStr
      })
      .select()
      .single();

    if (insertError) {
      console.error('[Pautas API] Erro ao inserir nova pauta:', insertError);
      return NextResponse.json({ error: `Falha ao salvar a nova pauta: ${insertError.message}` }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      pauta: novaPauta
    });
  } catch (error: any) {
    console.error('[Pautas API] Erro inesperado no POST:', error);
    return NextResponse.json({ error: error?.message || 'Erro interno ao processar requisição.' }, { status: 500 });
  }
}
