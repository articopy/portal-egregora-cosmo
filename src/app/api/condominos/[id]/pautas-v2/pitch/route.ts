import { NextResponse } from "next/server";
import { getAuthenticatedUser, isUserAdmin } from "@/lib/auth";
import { queryOne } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { runSkill2CopilotPitch } from "@/lib/agents/skills/skill2-curadoria-triagem";

function defaultCompetencia(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ detail: "Sessão inválida ou expirada." }, { status: 401 });
  }

  if (!rateLimit(`creator-pitch-v2:${user.id}`, 10, 60_000)) {
    return NextResponse.json({ detail: "Muitas submissões em sequência. Aguarde um instante." }, { status: 429 });
  }

  try {
    const { id } = await params;
    const condomino = await queryOne<any>(
      `SELECT id, email FROM condominos WHERE id = ? LIMIT 1`,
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

    const body = await request.json().catch(() => ({}));
    const formato = body?.formato === "short_12_month" ? "short_12_month" : "long_4_month";
    const tituloProposto = String(body?.titulo || body?.tituloProposto || "").trim();
    const ideiaOuSinopse = String(body?.ideia || body?.sinopse || body?.ideiaOuSinopse || "").trim();
    const competencia = String(body?.competencia || defaultCompetencia()).trim();
    const semana = Math.max(1, Math.min(4, Number(body?.semana || 1)));
    const referencedYoutubeVideoId = body?.referenced_youtube_video_id
      ? String(body.referenced_youtube_video_id).trim()
      : null;
    const pautaIdToUpdate = body?.pautaId ? String(body.pautaId).trim() : null;

    if (tituloProposto.length < 3 || ideiaOuSinopse.length < 5) {
      return NextResponse.json(
        { detail: "Informe um título (mín. 3 caracteres) e uma breve ideia/sinopse (mín. 5 caracteres)." },
        { status: 400 }
      );
    }

    const result = await runSkill2CopilotPitch({
      condominoId: id,
      competencia,
      formato,
      semana,
      tituloProposto,
      ideiaOuSinopse,
      referencedYoutubeVideoId,
      pautaIdToUpdate,
      actorEmail: user.email,
    });

    return NextResponse.json({
      ok: true,
      ...result,
      message: result.viaRapida
        ? "✨ Via Rápida aprovada! Sua ideia respeita seu DNA e é inédita — já está liberada para roteiro e gravação."
        : "🔍 Sua ideia foi enviada para validação rápida da Produção (similaridade >= 75% ou atenção de linha editorial).",
    });
  } catch (err: any) {
    console.error("[POST /api/condominos/[id]/pautas-v2/pitch]", err);
    return NextResponse.json({ detail: err.message || "Falha ao processar ideia no Copiloto IA." }, { status: 500 });
  }
}
