import { NextResponse } from 'next/server';
import { getAuthenticatedUser, isUserAdmin } from '@/lib/auth';
import { getServerGeminiApiKeys } from '@/lib/agents/gemini-orchestrator';

export async function GET(request: Request) {
  // Valida se o usuário é administrador
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Acesso não autorizado. Sessão inválida ou expirada.' }, { status: 401 });
  }

  const isAdmin = isUserAdmin(user);
  if (!isAdmin) {
    return NextResponse.json({ error: 'Acesso proibido. Apenas administradores.' }, { status: 403 });
  }

  const serverKeys = getServerGeminiApiKeys();
  return NextResponse.json({
    hasGeminiKey: serverKeys.length > 0,
    serverKeyCount: serverKeys.length,
  });
}
