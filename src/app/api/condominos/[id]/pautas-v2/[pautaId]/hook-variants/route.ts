import { NextResponse } from "next/server";
import { getAuthenticatedUser, isUserAdmin } from "@/lib/auth";
import { execute, queryOne, toMysqlDatetime } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { sanitizeNoThumbnailOutput } from "@/lib/agents/gemini-orchestrator";
import { runHookVariantsLab } from "@/lib/agents/skills/hook-variants-lab";

async function authorizeCreatorOrAdmin(request: Request, condominoId: string) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return {
      user: null,
      error: NextResponse.json(
        { detail: "Sessão inválida ou expirada." },
        { status: 401 }
      ),
    };
  }
  const condomino = await queryOne<any>(
    `SELECT id, email FROM condominos WHERE id = ? LIMIT 1`,
    [condominoId]
  );
  if (!condomino) {
    return {
      user: null,
      error: NextResponse.json(
        { detail: "Condômino não encontrado." },
        { status: 404 }
      ),
    };
  }
  const isAdmin = isUserAdmin(user);
  const isOwner =
    user.condomino_id === condomino.id ||
    String(condomino.email || "").toLowerCase() ===
      String(user.email || "").toLowerCase();
  if (!isAdmin && !isOwner) {
    return {
      user: null,
      error: NextResponse.json({ detail: "Acesso proibido." }, { status: 403 }),
    };
  }
  return { user, error: null };
}

/**
 * POST /api/condominos/[id]/pautas-v2/[pautaId]/hook-variants
 * Gera 5 variações de gancho para o criador (100% sanitizado contra menções a thumbnail).
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string; pautaId: string }> }
) {
  const { id, pautaId } = await params;
  const { user, error } = await authorizeCreatorOrAdmin(request, id);
  if (error || !user) return error!;

  if (!rateLimit(`creator-hook-lab:${user.id}`, 12, 60_000)) {
    return NextResponse.json(
      { detail: "Muitas gerações de gancho seguidas. Aguarde um instante." },
      { status: 429 }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const currentHookOverride =
      typeof body?.currentHook === "string" ? body.currentHook : null;

    const result = await runHookVariantsLab({
      pautaId,
      condominoId: id,
      currentHookOverride,
    });

    return NextResponse.json(sanitizeNoThumbnailOutput({ status: "ok", ...result }));
  } catch (err: any) {
    console.error("[POST /api/condominos/[id]/pautas-v2/[pautaId]/hook-variants]", err);
    return NextResponse.json(
      { detail: err.message || "Falha ao gerar variações de gancho." },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/condominos/[id]/pautas-v2/[pautaId]/hook-variants
 * Aplica o gancho escolhido pelo criador na pauta (`pautas_v2.gancho_inicial`).
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string; pautaId: string }> }
) {
  const { id, pautaId } = await params;
  const { error } = await authorizeCreatorOrAdmin(request, id);
  if (error) return error;

  try {
    const body = await request.json().catch(() => ({}));
    const gancho = sanitizeNoThumbnailOutput(
      String(body?.gancho_inicial || "").trim()
    ).slice(0, 1000);

    if (gancho.length < 6) {
      return NextResponse.json(
        { detail: "Informe um gancho válido (mín. 6 caracteres)." },
        { status: 400 }
      );
    }

    await execute(
      `UPDATE pautas_v2 SET gancho_inicial = ?, updated_at = ? WHERE id = ? AND condomino_id = ?`,
      [gancho, toMysqlDatetime(new Date()), pautaId, id]
    );

    return NextResponse.json({ status: "ok", pautaId, gancho_inicial: gancho });
  } catch (err: any) {
    console.error("[PATCH /api/condominos/[id]/pautas-v2/[pautaId]/hook-variants]", err);
    return NextResponse.json(
      { detail: err.message || "Falha ao salvar gancho." },
      { status: 500 }
    );
  }
}
