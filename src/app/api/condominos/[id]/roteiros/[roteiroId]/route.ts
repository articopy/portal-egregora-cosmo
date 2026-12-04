import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { getAuthenticatedUser, isUserAdmin } from '@/lib/auth';

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string; roteiroId: string }> }
) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: 'Acesso não autorizado.' }, { status: 401 });
    }

    const { id, roteiroId } = await params;
    const { titulo, conteudo_blocos_markdown, texto_teleprompter, shorts_spin_off } = await request.json();

    const { data: condomino, error: condError } = await supabase
      .from('condominos')
      .select('email')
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

    const updatePayload: any = {
      updated_at: new Date().toISOString()
    };
    if (titulo !== undefined) updatePayload.titulo = titulo;
    if (conteudo_blocos_markdown !== undefined) updatePayload.conteudo_blocos_markdown = conteudo_blocos_markdown;
    if (texto_teleprompter !== undefined) updatePayload.texto_teleprompter = texto_teleprompter;
    if (shorts_spin_off !== undefined) updatePayload.shorts_spin_off = shorts_spin_off;

    const { data: updated, error: updateError } = await supabase
      .from('roteiros_criador')
      .update(updatePayload)
      .eq('id', roteiroId)
      .eq('condomino_id', id)
      .select()
      .single();

    if (updateError) {
      console.error('[Roteiros API] Erro ao atualizar roteiro:', updateError);
      return NextResponse.json({ error: 'Falha ao atualizar roteiro.' }, { status: 500 });
    }

    return NextResponse.json({ success: true, roteiro: updated });
  } catch (error: any) {
    console.error('[Roteiros API] Erro inesperado:', error);
    return NextResponse.json({ error: 'Erro interno ao atualizar roteiro.' }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string; roteiroId: string }> }
) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: 'Acesso não autorizado.' }, { status: 401 });
    }

    const { id, roteiroId } = await params;

    const { data: condomino } = await supabase
      .from('condominos')
      .select('email')
      .eq('id', id)
      .maybeSingle();

    if (!condomino) {
      return NextResponse.json({ error: 'Condômino não encontrado.' }, { status: 404 });
    }

    const isAdmin = isUserAdmin(user);
    const isOwnRecord = condomino.email?.toLowerCase() === user.email?.toLowerCase();
    if (!isAdmin && !isOwnRecord) {
      return NextResponse.json({ error: 'Acesso proibido.' }, { status: 403 });
    }

    const { error: delError } = await supabase
      .from('roteiros_criador')
      .delete()
      .eq('id', roteiroId)
      .eq('condomino_id', id);

    if (delError) {
      console.error('[Roteiros API] Erro ao deletar roteiro:', delError);
      return NextResponse.json({ error: 'Falha ao deletar roteiro.' }, { status: 500 });
    }

    return NextResponse.json({ success: true, message: 'Roteiro removido com sucesso.' });
  } catch (error: any) {
    console.error('[Roteiros API] Erro inesperado no DELETE:', error);
    return NextResponse.json({ error: 'Erro interno ao remover roteiro.' }, { status: 500 });
  }
}
