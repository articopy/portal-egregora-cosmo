import { NextResponse } from "next/server";
import { getAuthenticatedUser, isUserAdmin } from "@/lib/auth";
import { execute, queryOne, toMysqlDatetime } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { sanitizeNoThumbnailOutput } from "@/lib/agents/gemini-orchestrator";
import { runSkill3GenerateScript } from "@/lib/agents/skills/skill3-roteiro-crossref";

async function authorizeCreatorOrAdmin(request: Request, condominoId: string) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return { user: null, error: NextResponse.json({ detail: "Sessão inválida ou expirada." }, { status: 401 }) };
  }
  const condomino = await queryOne<any>(`SELECT id, email FROM condominos WHERE id = ? LIMIT 1`, [condominoId]);
  if (!condomino) {
    return { user: null, error: NextResponse.json({ detail: "Condômino não encontrado." }, { status: 404 }) };
  }
  const isAdmin = isUserAdmin(user);
  const isOwner =
    user.condomino_id === condomino.id ||
    String(condomino.email || "").toLowerCase() === String(user.email || "").toLowerCase();
  if (!isAdmin && !isOwner) {
    return { user: null, error: NextResponse.json({ detail: "Acesso proibido." }, { status: 403 }) };
  }
  return { user, error: null };
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string; pautaId: string }> }
) {
  const { id, pautaId } = await params;
  const { user, error } = await authorizeCreatorOrAdmin(request, id);
  if (error || !user) return error!;

  if (!rateLimit(`creator-script-v2:${user.id}`, 8, 60_000)) {
    return NextResponse.json({ detail: "Muitas gerações de roteiro seguidas. Aguarde um instante." }, { status: 429 });
  }

  try {
    const result = await runSkill3GenerateScript({ condominoId: id, pautaId });
    return NextResponse.json({
      status: "ok",
      pautaId: result.pautaId,
      model: result.model,
      runId: result.runId,
      roteiro: sanitizeNoThumbnailOutput(result.output),
    });
  } catch (err: any) {
    console.error("[POST /api/condominos/[id]/pautas-v2/[pautaId]/roteiro]", err);
    return NextResponse.json({ detail: err.message || "Falha ao gerar roteiro com Skill 3." }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string; pautaId: string }> }
) {
  const { id, pautaId } = await params;
  const { error } = await authorizeCreatorOrAdmin(request, id);
  if (error) return error;

  try {
    const body = await request.json().catch(() => ({}));
    const roteiroMarkdown = typeof body?.roteiro_markdown === "string" ? body.roteiro_markdown : null;
    const teleprompterText = typeof body?.teleprompter_text === "string" ? body.teleprompter_text : null;

    if (roteiroMarkdown === null && teleprompterText === null) {
      return NextResponse.json({ detail: "Envie roteiro_markdown ou teleprompter_text para salvar." }, { status: 400 });
    }

    const updates: string[] = [];
    const values: any[] = [];
    if (roteiroMarkdown !== null) {
      updates.push("roteiro_markdown = ?");
      values.push(sanitizeNoThumbnailOutput(roteiroMarkdown));
    }
    if (teleprompterText !== null) {
      updates.push("teleprompter_text = ?");
      values.push(sanitizeNoThumbnailOutput(teleprompterText));
    }
    updates.push("updated_at = ?");
    values.push(toMysqlDatetime(new Date()));
    values.push(pautaId, id);

    await execute(`UPDATE pautas_v2 SET ${updates.join(", ")} WHERE id = ? AND condomino_id = ?`, values);

    return NextResponse.json({ status: "ok", pautaId });
  } catch (err: any) {
    console.error("[PATCH /api/condominos/[id]/pautas-v2/[pautaId]/roteiro]", err);
    return NextResponse.json({ detail: err.message || "Falha ao salvar edição do roteiro." }, { status: 500 });
  }
}
