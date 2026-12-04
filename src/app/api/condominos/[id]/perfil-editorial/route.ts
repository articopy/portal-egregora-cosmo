import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { getAuthenticatedUser, isUserAdmin } from '@/lib/auth';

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

    const { data: condomino, error: condError } = await supabase
      .from('condominos')
      .select('id, nome_comercial, email, perfil_editorial, youtube_id')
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

    const defaultNomePrograma = condomino.perfil_editorial?.nome_programa || condomino.nome_comercial || '';

    return NextResponse.json({
      success: true,
      perfil_editorial: {
        nome_programa: defaultNomePrograma,
        nicho: condomino.perfil_editorial?.nicho || '',
        tom_de_voz: condomino.perfil_editorial?.tom_de_voz || '',
        pilares: condomino.perfil_editorial?.pilares || [],
        publico_alvo: condomino.perfil_editorial?.publico_alvo || '',
        linhas_vermelhas: condomino.perfil_editorial?.linhas_vermelhas || '',
        logo_url: condomino.perfil_editorial?.logo_url || ''
      }
    });
  } catch (error: any) {
    console.error('[Perfil Editorial API] Erro no GET:', error);
    return NextResponse.json({ error: 'Erro interno do servidor.' }, { status: 500 });
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: 'Acesso não autorizado.' }, { status: 401 });
    }

    const { id } = await params;
    const body = await request.json();

    const { data: condomino, error: condError } = await supabase
      .from('condominos')
      .select('id, email, perfil_editorial')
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

    const perfil = {
      nome_programa: (body.nome_programa || condomino.perfil_editorial?.nome_programa || '').trim(),
      nicho: (body.nicho || condomino.perfil_editorial?.nicho || '').trim(),
      tom_de_voz: (body.tom_de_voz || condomino.perfil_editorial?.tom_de_voz || '').trim(),
      pilares: Array.isArray(body.pilares) ? body.pilares.map((p: any) => String(p).trim()).filter(Boolean) : (condomino.perfil_editorial?.pilares || []),
      publico_alvo: (body.publico_alvo || condomino.perfil_editorial?.publico_alvo || '').trim(),
      linhas_vermelhas: (body.linhas_vermelhas || condomino.perfil_editorial?.linhas_vermelhas || '').trim(),
      logo_url: body.logo_url !== undefined ? body.logo_url : (condomino.perfil_editorial?.logo_url || '')
    };

    const { data: updated, error: updateError } = await supabase
      .from('condominos')
      .update({ perfil_editorial: perfil })
      .eq('id', id)
      .select('id, perfil_editorial')
      .single();

    if (updateError) {
      console.error('[Perfil Editorial API] Erro ao atualizar:', updateError);
      return NextResponse.json({ error: 'Falha ao salvar o DNA Editorial.' }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      perfil_editorial: updated.perfil_editorial
    });
  } catch (error: any) {
    console.error('[Perfil Editorial API] Erro no PUT:', error);
    return NextResponse.json({ error: 'Erro interno ao salvar DNA Editorial.' }, { status: 500 });
  }
}
